import re
from datetime import timedelta

from app.core.db import today
from app.models import AgentProposal, AgentSetting, MaterialLot, ProductionBatch, StockMovement
from app.services.automation import AutomationService

AGENTS = ("purchasing", "planning", "quality", "suppliers", "expiry")


def run(client, agent):
    response = client.post("/api/automation/run", json={"agent": agent})
    assert response.status_code == 200 and response.json()["ok"], response.text
    return response.json()


def proposals(client, agent):
    return [p for p in client.get("/api/automation").json()["proposals"] if p["agent"] == agent]


def test_agents_only_prepare_changes(manager, db):
    def records():
        return (db.query(MaterialLot).count(), db.query(StockMovement).count(), sum(q for q, in db.query(MaterialLot.quantity_remaining)),
                [(b.planned_start, b.status) for b in db.query(ProductionBatch).order_by(ProductionBatch.id)])
    before = records()
    assert all(run(manager, a)["checked"] > 0 for a in AGENTS)
    assert records() == before
    body = manager.get("/api/automation").json()
    assert body["kpis"]["pending"] == len(body["proposals"]) >= 5
    assert {p["agent"] for p in body["proposals"]} == set(AGENTS)


def test_second_run_adds_no_duplicate(manager):
    assert run(manager, "suppliers")["created"] == 2
    assert run(manager, "suppliers")["created"] == 0
    assert len(proposals(manager, "suppliers")) == 2


def test_approved_order_becomes_expected_deliveries(manager, db):
    run(manager, "purchasing")
    p = proposals(manager, "purchasing")[0]
    before = db.query(MaterialLot).filter_by(status="expected").count()
    done = manager.post(f"/api/automation/proposals/{p['id']}/approve")
    assert done.status_code == 200 and done.json()["status"] == "approved" and done.json()["decided_by"] == "Karim Ayari"
    assert db.query(MaterialLot).filter_by(status="expected").count() == before + len(p["lines"])
    assert manager.post(f"/api/automation/proposals/{p['id']}/approve").status_code == 422
    run(manager, "purchasing")
    assert p["title"] not in [x["title"] for x in proposals(manager, "purchasing")]


def test_approved_discard_keeps_the_ledger_right(manager, db):
    run(manager, "expiry")
    p = proposals(manager, "expiry")[0]
    lot_id = db.get(AgentProposal, p["id"]).payload["lot_id"]
    assert manager.post(f"/api/automation/proposals/{p['id']}/approve").status_code == 200
    lot = db.get(MaterialLot, lot_id, populate_existing=True)
    assert lot.status == "rejected" and lot.quantity_remaining == 0
    assert abs(sum(q for q, in db.query(StockMovement.quantity).filter_by(lot_id=lot_id))) < 1e-6


def test_approved_quality_and_planning_changes(manager, db, batch_id):
    run(manager, "quality")
    kinds = {p["kind"]: p for p in proposals(manager, "quality")}
    before = manager.get("/api/quality/inspections", params={"status": "pending", "size": 100}).json()["total"]
    assert manager.post(f"/api/automation/proposals/{kinds['second_reading']['id']}/approve").status_code == 200
    assert manager.get("/api/quality/inspections", params={"status": "pending", "size": 100}).json()["total"] == before + 1
    assert manager.post(f"/api/automation/proposals/{kinds['follow_up']['id']}/approve").status_code == 200
    run(manager, "planning")
    p = proposals(manager, "planning")[0]
    wanted = db.get(AgentProposal, p["id"]).payload
    assert manager.post(f"/api/automation/proposals/{p['id']}/approve").status_code == 200
    batch = manager.get(f"/api/production/batches/{wanted['batch_id']}").json()
    assert (batch["planned_start"], batch["planned_end"]) == (wanted["planned_start"], wanted["planned_end"])


def test_refused_proposal_stays_away(manager):
    run(manager, "suppliers")
    p = proposals(manager, "suppliers")[0]
    assert manager.post(f"/api/automation/proposals/{p['id']}/reject", json={"note": "Déjà appelé"}).json()["note"] == "Déjà appelé"
    assert run(manager, "suppliers")["created"] == 0
    assert len(proposals(manager, "suppliers")) == 1


def test_changed_situation_blocks_the_approval(manager, db):
    run(manager, "expiry")
    first, second = proposals(manager, "expiry")[:2]
    lot = db.get(MaterialLot, db.get(AgentProposal, first["id"]).payload["lot_id"])
    manager.post("/api/inventory/movements", json={"lot_id": lot.id, "movement_type": "scrap", "quantity": 1})
    assert manager.post(f"/api/automation/proposals/{first['id']}/approve").status_code == 409  # other quantity: read again
    assert manager.post(f"/api/automation/proposals/{first['id']}/approve").status_code == 200
    other = db.get(MaterialLot, db.get(AgentProposal, second["id"]).payload["lot_id"])
    manager.post("/api/inventory/movements", json={"lot_id": other.id, "movement_type": "scrap", "quantity": other.quantity_remaining})
    assert manager.post(f"/api/automation/proposals/{second['id']}/approve").status_code == 409  # nothing left to do
    assert not proposals(manager, "expiry")


def test_schedule(admin, db):
    service = AutomationService(db)
    assert set(service.run_due()) == set(AGENTS) and service.run_due() == []
    db.get(AgentSetting, "quality").last_run_at -= timedelta(minutes=61)
    assert service.run_due() == ["quality"]
    assert admin.put("/api/automation/agents/quality", json={"enabled": False, "interval_minutes": 60}).status_code == 200
    db.get(AgentSetting, "quality").last_run_at -= timedelta(days=2)
    assert service.run_due() == []


def test_only_an_admin_changes_the_schedule(manager):
    assert manager.put("/api/automation/agents/quality", json={"enabled": False, "interval_minutes": 60}).status_code == 403
    assert manager.post("/api/automation/run", json={"agent": "unknown"}).status_code == 404


def test_one_broken_agent_is_reported(manager, monkeypatch):
    from app.services import automation

    def broken(_):
        raise ValueError("boom")
    monkeypatch.setitem(automation.AGENTS, "quality", broken)
    assert manager.post("/api/automation/run", json={"agent": "quality"}).json()["ok"] is False
    assert run(manager, "expiry")["ok"]


def test_proposals_are_in_french(manager):
    for a in AGENTS:
        run(manager, a)
    body = manager.get("/api/automation", headers={"Cookie": "beautyops_lang=fr"}).json()
    texts = [t for p in body["proposals"] for t in (p["title"], p["reason"], p["effect"], *p["lines"])] + [s["text"] for a in body["agents"] for s in a["last_run"]["trace"]]
    assert texts and not [t for t in texts if re.search(r"\b(the|is|days|from|with|records|batch|delivery)\b", t, re.I)]


def test_batch_that_has_started_cannot_move(manager, batch_id, db):
    import pytest

    from app.core.errors import RuleViolation
    from app.models import User
    from app.services.production import ProductionService
    with pytest.raises(RuleViolation):
        ProductionService(db).reschedule(batch_id("010"), today(), today(), db.get(User, 2))
