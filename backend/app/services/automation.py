"""Automation: runs the agents, keeps their proposals, applies the ones a person approves."""
import json
import logging
from datetime import timedelta

from sqlalchemy import func, select, text
from sqlalchemy.orm import Session, joinedload

from app.agents.workers import AGENTS, EXECUTORS, Context, Finding
from app.core.db import SessionLocal, utcnow
from app.core.enums import ProposalStatus
from app.core.errors import Conflict, NotFound, RuleViolation
from app.core.i18n import current_lang
from app.models import AgentProposal, AgentRun, AgentSetting, User

log = logging.getLogger("beautyops")
LOCK = 730_146  # one run at a time, whatever the number of API processes
QUIET_DAYS = 7  # a refused or approved proposal is not repeated during this time
ORDER = {"critical": 0, "high": 1, "medium": 2}
P = ProposalStatus


def _json(value):
    """The value as PostgreSQL gives it back, so a stored payload and a fresh one can be compared."""
    return json.loads(json.dumps(value, default=str))


class AutomationService:
    def __init__(self, db: Session):
        self.db = db

    # ---- settings ----
    def settings(self) -> dict[str, AgentSetting]:
        found = {s.key: s for s in self.db.scalars(select(AgentSetting))}
        if missing := [AgentSetting(key=key, enabled=True, interval_minutes=60) for key in AGENTS if key not in found]:
            self.db.add_all(missing)
            self.db.flush()
            found |= {s.key: s for s in missing}
        return found

    def configure(self, key: str, enabled: bool, interval_minutes: int) -> dict:
        self._known(key)
        setting = self.settings()[key]
        setting.enabled, setting.interval_minutes = enabled, interval_minutes
        self.db.commit()
        return self.overview()

    @staticmethod
    def _known(key: str) -> None:
        if key not in AGENTS:
            raise NotFound("This agent does not exist.")

    # ---- runs ----
    def run(self, key: str, user: User | None = None, context: Context | None = None) -> AgentRun:
        """One agent: read, compare with the open proposals, add, refresh or close them."""
        self._known(key)
        self.db.execute(text("SELECT pg_advisory_xact_lock(:id)"), {"id": LOCK})
        started = utcnow()
        run = AgentRun(agent=key, trigger="manual" if user else "schedule", triggered_by_id=user.id if user else None, started_at=started, finished_at=started)
        try:
            with self.db.begin_nested():
                context = context or Context(self.db)
                context.start()
                findings = AGENTS[key](context)
                run.created = self._store(key, findings)
            run.checked, run.trace = context.checked, _json(context.trace)
        except Exception:  # one broken agent must not stop the others: the failure is recorded and shown
            log.exception("agent %s failed", key)
            run.ok = False
        run.finished_at = utcnow()
        self.settings()[key].last_run_at = run.finished_at
        self.db.add(run)
        self.db.commit()
        return run

    def _store(self, key: str, findings: list[Finding]) -> int:
        now, created = utcnow(), 0
        open_ = {p.fingerprint: p for p in self.db.scalars(select(AgentProposal).where(AgentProposal.agent == key, AgentProposal.status == P.PENDING))}
        quiet = set(self.db.scalars(select(AgentProposal.fingerprint).where(
            AgentProposal.agent == key, AgentProposal.status.in_((P.APPROVED, P.REJECTED)), AgentProposal.decided_at >= now - timedelta(days=QUIET_DAYS))))
        for f in findings:
            if proposal := open_.pop(f.fingerprint, None):
                self._refresh(proposal, f)
            elif f.fingerprint not in quiet:
                self.db.add(AgentProposal(agent=key, kind=f.kind, fingerprint=f.fingerprint, status=P.PENDING, severity=f.severity, content=_json(f.text),
                                          payload=_json(f.payload), evidence=f.evidence, created_at=now, updated_at=now))
                created += 1
        for proposal in open_.values():
            proposal.status, proposal.decided_at = P.OUTDATED, now
        self.db.flush()
        return created

    @staticmethod
    def _refresh(proposal: AgentProposal, f: Finding) -> bool:
        """True when what would be written has changed."""
        changed = proposal.payload != _json(f.payload)
        proposal.content, proposal.payload, proposal.evidence, proposal.severity = _json(f.text), _json(f.payload), f.evidence, f.severity
        if changed:
            proposal.updated_at = utcnow()
        return changed

    def run_due(self) -> list[str]:
        now = utcnow()
        due = [s.key for s in self.settings().values()
               if s.enabled and s.key in AGENTS and (s.last_run_at is None or s.last_run_at + timedelta(minutes=s.interval_minutes) <= now)]
        self.db.commit()
        for key in due:
            self.run(key)
        return due

    # ---- decisions ----
    def _pending(self, id_: int) -> AgentProposal:
        proposal = self.db.get(AgentProposal, id_, with_for_update=True)
        if proposal is None:
            raise NotFound("This proposal does not exist.")
        if proposal.status != P.PENDING:
            raise RuleViolation("This proposal already has a decision.")
        return proposal

    def approve(self, id_: int, user: User) -> dict:
        """Checks the situation again, then writes through the same service as the matching screen."""
        proposal = self._pending(id_)
        fresh = next((f for f in AGENTS[proposal.agent](Context(self.db)) if f.fingerprint == proposal.fingerprint), None)
        if fresh is None:
            proposal.status, proposal.decided_at = P.OUTDATED, utcnow()
            self.db.commit()
            raise Conflict("The situation has changed: this proposal is no longer needed.")
        if self._refresh(proposal, fresh):
            self.db.commit()
            raise Conflict("The figures have changed. Read the proposal again before approving it.")
        self._decide(proposal, P.APPROVED, user)
        self.db.flush()
        EXECUTORS[proposal.kind](self.db, proposal.payload, user)  # commits the change and the decision together
        self.db.commit()
        return self.out(proposal)

    def reject(self, id_: int, note: str, user: User) -> dict:
        proposal = self._pending(id_)
        self._decide(proposal, P.REJECTED, user, note)
        self.db.commit()
        return self.out(proposal)

    @staticmethod
    def _decide(proposal: AgentProposal, status: ProposalStatus, user: User, note: str = "") -> None:
        proposal.status, proposal.decided_at, proposal.decided_by_id, proposal.decided_by, proposal.note = status, utcnow(), user.id, user, note

    # ---- reads ----
    @staticmethod
    def out(p: AgentProposal) -> dict:
        words = p.content[current_lang()]
        return {
            "id": p.id, "agent": p.agent, "kind": p.kind, "status": p.status.value, "severity": p.severity, **words, "evidence": p.evidence, "value": p.payload.get("value"),
            "created_at": p.created_at, "updated_at": p.updated_at, "decided_at": p.decided_at, "decided_by": p.decided_by.full_name if p.decided_by else None, "note": p.note,
        }

    @staticmethod
    def run_out(r: AgentRun) -> dict:
        lang = current_lang()
        return {"id": r.id, "agent": r.agent, "trigger": r.trigger, "ok": r.ok, "checked": r.checked, "created": r.created, "started_at": r.started_at,
                "ms": round((r.finished_at - r.started_at).total_seconds() * 1000), "by": r.triggered_by.full_name if r.triggered_by else None,
                "trace": [{"text": s["text"][lang], "count": s["count"]} for s in r.trace]}

    def pending_count(self) -> int:
        return self.db.scalar(select(func.count()).where(AgentProposal.status == P.PENDING)) or 0

    def overview(self) -> dict:
        db, now = self.db, utcnow()
        settings = self.settings()
        db.commit()
        proposals = list(db.scalars(select(AgentProposal).where(AgentProposal.status == P.PENDING)))
        proposals.sort(key=lambda p: (ORDER[p.severity], p.id))
        decided = list(db.scalars(select(AgentProposal).options(joinedload(AgentProposal.decided_by)).where(AgentProposal.status != P.PENDING).order_by(AgentProposal.decided_at.desc()).limit(30)))
        runs = list(db.scalars(select(AgentRun).options(joinedload(AgentRun.triggered_by)).order_by(AgentRun.id.desc()).limit(40)))
        latest = {r.agent: r for r in reversed(runs)}
        week = select(func.count(), func.coalesce(func.sum(AgentRun.checked), 0)).where(AgentRun.started_at >= now - timedelta(days=7))
        run_count, checked = db.execute(week).one()
        counts = dict(db.execute(select(AgentProposal.status, func.count()).group_by(AgentProposal.status)).all())
        answered = counts.get(P.APPROVED, 0) + counts.get(P.REJECTED, 0)
        return {
            "kpis": {
                "pending": len(proposals), "critical": sum(p.severity == "critical" for p in proposals), "order_value": round(sum(p.payload.get("value") or 0 for p in proposals)),
                "approved": counts.get(P.APPROVED, 0), "rejected": counts.get(P.REJECTED, 0),
                "approval_rate": round(100 * counts.get(P.APPROVED, 0) / answered) if answered else None, "runs": run_count, "checked": int(checked),
            },
            "agents": [{
                "key": key, "enabled": settings[key].enabled, "interval_minutes": settings[key].interval_minutes, "last_run_at": settings[key].last_run_at,
                "next_run_at": max((settings[key].last_run_at or now) + timedelta(minutes=settings[key].interval_minutes), now) if settings[key].enabled else None,
                "pending": sum(p.agent == key for p in proposals), "last_run": self.run_out(latest[key]) if key in latest else None,
            } for key in AGENTS],
            "proposals": [self.out(p) for p in proposals], "decided": [self.out(p) for p in decided], "runs": [self.run_out(r) for r in runs[:20]],
        }


def tick() -> None:
    """Called by the scheduler thread. Skips its turn when another process is already running the agents."""
    with SessionLocal() as db:
        if db.scalar(text("SELECT pg_try_advisory_xact_lock(:id)"), {"id": LOCK}):
            AutomationService(db).run_due()
