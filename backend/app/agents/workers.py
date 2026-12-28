"""The automation agents. Each one reads the records, applies explicit rules and prepares changes.

    read -> compare with the rules -> Finding (what, why, exact parameters) -> a person approves -> EXECUTORS writes

An agent never writes a business record, and no language model takes part in a decision.
"""
from collections import defaultdict
from collections.abc import Callable
from dataclasses import dataclass, field
from datetime import date, timedelta
from functools import cached_property

from sqlalchemy.orm import Session

from app.core.db import today
from app.core.enums import ActionStatus, BatchStatus, InspectionStatus
from app.core.i18n import current_lang, word
from app.models import User
from app.repositories.base import PageParams
from app.schemas.quality import ActionCreate, InspectionCreate
from app.services import activity
from app.services.forecast import ForecastService
from app.services.quality import QualityService
from app.services.risks import ref

ORDER_HORIZON_DAYS = 30
CONTROL_DAYS = 2  # goods receipt and release before the material can be used
ALL = PageParams(size=100)


def both(en, fr) -> dict:
    return {"en": en, "fr": fr}


def num(value: float, lang: str) -> str:
    shown = f"{value:,.1f}".removesuffix(".0")
    return shown.replace(",", "\u202f").replace(".", ",") if lang == "fr" else shown


def day(value: date) -> str:
    return f"{value:%d/%m/%Y}"


def plural(n: int, one: str, many: str) -> str:
    return f"{n} {one if n == 1 else many}"


@dataclass
class Finding:
    kind: str
    fingerprint: str
    severity: str
    title: dict
    reason: dict
    effect: dict  # what is written when the proposal is approved
    payload: dict
    evidence: list[dict] = field(default_factory=list)
    lines: dict = field(default_factory=lambda: both([], []))
    message: dict | None = None

    @property
    def text(self) -> dict:
        return {lang: {"title": self.title[lang], "reason": self.reason[lang], "effect": self.effect[lang], "lines": self.lines[lang],
                       "message": self.message[lang] if self.message else None} for lang in ("en", "fr")}


class Context:
    """Data shared by the agents of one run, and the trace of what was read."""

    def __init__(self, db: Session):
        self.db = db
        self.start()

    def start(self) -> None:
        self.trace, self.checked = [], 0

    def saw(self, count: int, en: str, fr: str, *, records: bool = True) -> None:
        self.trace.append({"text": both(en, fr), "count": count})
        self.checked += count if records else 0

    @cached_property
    def forecast(self) -> ForecastService:
        return ForecastService(self.db)

    @cached_property
    def materials(self) -> list[dict]:
        return self.forecast.materials(days=ORDER_HORIZON_DAYS)

    @property
    def inventory(self):
        return self.forecast.inventory

    @property
    def production(self):
        return self.forecast.production


# ---- agents ----
def purchasing(c: Context) -> list[Finding]:
    """One purchase request per supplier, for the materials that must be ordered now."""
    now, by_supplier = today(), defaultdict(list)
    c.saw(len(c.materials), "raw materials projected over 30 days", "matières projetées sur 30 jours")
    late = [m for m in c.materials if m["below_min"]]
    c.saw(len(late), "will fall below their minimum", "passeront sous leur minimum", records=False)
    for m in late:
        if m["order"] and m["supplier_id"] and m["order"]["before"] <= now:
            by_supplier[m["supplier_id"]].append(m)
    c.saw(sum(map(len, by_supplier.values())), "to order now, given the delivery time", "à commander maintenant, vu le délai de livraison", records=False)
    found = []
    for supplier_id, items in by_supplier.items():
        name, arrives = items[0]["supplier_name"], items[0]["order"]["arrives"]
        value = round(sum(m["order"]["cost"] for m in items), 2)
        short = [m for m in items if m["stockout"] and m["stockout"] <= arrives]

        def line(m, lang, short=short):
            o = m["order"]
            quantity, cost = f"{num(o['quantity'], lang)} {m['unit']}", f"{num(o['cost'], lang)} TND"
            if m in short:
                why = f"stock épuisé le {day(m['stockout'])}" if lang == "fr" else f"out of stock on {day(m['stockout'])}"
            else:
                why = f"sous le minimum le {day(m['below_min'])}" if lang == "fr" else f"below the minimum on {day(m['below_min'])}"
            return f"{m['name']} : {quantity}, {cost}, {why}" if lang == "fr" else f"{m['name']}: {quantity}, {cost}, {why}"

        found.append(Finding(
            "create_order", f"order:{supplier_id}", "critical" if short else "high",
            both(f"Order {plural(len(items), 'material', 'materials')} from {name}", f"Commander {plural(len(items), 'matière', 'matières')} chez {name}"),
            both(f"Delivery takes {items[0]['lead_time_days']} days. Waiting would leave production without safety stock.",
                 f"La livraison prend {items[0]['lead_time_days']} jours. Attendre laisserait la production sans stock de sécurité."),
            both(f"Records {plural(len(items), 'expected delivery', 'expected deliveries')} for {day(arrives)}. No order is sent to the supplier.",
                 f"Enregistre {plural(len(items), 'livraison attendue', 'livraisons attendues')} pour le {day(arrives)}. Aucune commande n'est envoyée au fournisseur."),
            {"supplier_id": supplier_id, "expected_date": arrives, "value": value, "lines": [{"material_id": m["id"], "quantity": m["order"]["quantity"]} for m in items]},
            [ref("supplier", supplier_id, name), *(ref("material", m["id"], m["name"]) for m in items)],
            both([line(m, "en") for m in items], [line(m, "fr") for m in items]),
        ))
    return found


def expiry(c: Context) -> list[Finding]:
    """Expired lots that still count as stock on the shelf."""
    expired = c.inventory.lots.expired()
    c.saw(len(c.inventory.lots.expiring(30)) + len(expired), "lots expired or close to their expiry date", "lots périmés ou proches de la péremption")
    c.saw(len(expired), "expired with stock left", "périmés avec du stock restant", records=False)
    found = []
    for lot in expired:
        m, value = lot.material, round(lot.quantity_remaining * lot.material.unit_cost, 2)
        found.append(Finding(
            "discard_lot", f"lot:{lot.id}", "high",
            both(f"Remove expired lot {lot.lot_number}", f"Retirer le lot périmé {lot.lot_number}"),
            both(f"{m.name}: {num(lot.quantity_remaining, 'en')} {m.unit} expired on {day(lot.expiry_date)}, worth {num(value, 'en')} TND.",
                 f"{m.name} : {num(lot.quantity_remaining, 'fr')} {m.unit} périmés depuis le {day(lot.expiry_date)}, pour {num(value, 'fr')} TND."),
            both("Sets the lot to rejected and records the rest as scrap in the stock ledger.", "Passe le lot en refusé et inscrit le reste en rebut dans le journal de stock."),
            {"lot_id": lot.id, "quantity": lot.quantity_remaining}, [ref("material", m.id, m.name)],
        ))
    return found


def suppliers(c: Context) -> list[Finding]:
    """A reminder ready to send for each delivery past its promised date."""
    overdue, waiting = c.inventory.lots.overdue_deliveries(), c.production.needs_of_waiting_batches()
    c.saw(len(overdue), "deliveries past their promised date", "livraisons après la date promise")
    found = []
    for lot in overdue:
        if lot.supplier is None:
            continue
        s, m, late = lot.supplier, lot.material, (today() - lot.expected_date).days
        usable = sum(x.quantity_remaining for x in c.inventory.lots.usable_first_expired(m.id))
        held = [b for b, need in waiting.get(m.id, []) if need > usable]
        names = ", ".join(b.batch_number for b in held)
        found.append(Finding(
            "supplier_reminder", f"reminder:{lot.id}", "critical" if held else "high",
            both(f"Remind {s.name} about delivery {lot.lot_number}", f"Relancer {s.name} pour la livraison {lot.lot_number}"),
            both(f"{m.name}, {num(lot.quantity_ordered, 'en')} {m.unit}: {plural(late, 'day', 'days')} late." + (f" Batch {names} is waiting for it." if held else ""),
                 f"{m.name}, {num(lot.quantity_ordered, 'fr')} {m.unit} : {plural(late, 'jour', 'jours')} de retard." + (f" Le lot {names} l'attend." if held else "")),
            both("Validates the text and records the reminder in the activity log. You send it from your own mailbox.",
                 "Valide le texte et inscrit la relance au journal d'activité. L'envoi se fait depuis votre messagerie."),
            {"lot_id": lot.id, "expected_date": lot.expected_date}, [ref("supplier", s.id, s.name), ref("material", m.id, m.name), *(ref("batch", b.id, b.batch_number) for b in held)],
            message=both(
                {"to": s.email, "subject": f"Delivery {lot.lot_number}: new date needed",
                 "body": f"Hello {s.contact_name},\n\nDelivery {lot.lot_number} ({num(lot.quantity_ordered, 'en')} {m.unit} of {m.name}) was promised for {day(lot.expected_date)} and has not arrived.\n"
                         "Please confirm the new date, and tell us whether a partial shipment is possible.\n\nThank you."},
                {"to": s.email, "subject": f"Livraison {lot.lot_number} : nouvelle date à confirmer",
                 "body": f"Bonjour {s.contact_name},\n\nLa livraison {lot.lot_number} ({num(lot.quantity_ordered, 'fr')} {m.unit} de {m.name}) était promise pour le {day(lot.expected_date)} et n'est pas arrivée.\n"
                         "Pouvez-vous confirmer la nouvelle date et nous dire si un envoi partiel est possible ?\n\nMerci d'avance."}),
        ))
    return found


def quality(c: Context) -> list[Finding]:
    """Readings that need a second look, and deviations whose corrective actions are late."""
    service = QualityService(c.db)
    review, _ = service.inspections.search(ALL, status=InspectionStatus.REQUIRES_REVIEW)
    waiting, _ = service.inspections.search(ALL, status=InspectionStatus.PENDING)
    c.saw(len(review) + len(waiting), "inspections without a final result", "contrôles sans résultat définitif")
    found = []
    for i in review:
        if any(w.batch_id == i.batch_id and w.test_name == i.test_name for w in waiting):
            continue  # a second reading is already planned
        name = i.batch.batch_number
        limits = {lang: f"{num(i.expected_min or 0, lang)} – {num(i.expected_max, lang)} {i.unit}".strip() if i.expected_max is not None else "-" for lang in ("en", "fr")}
        value = {lang: f"{num(i.measured_value, lang)} {i.unit}".strip() if i.measured_value is not None else "-" for lang in ("en", "fr")}
        found.append(Finding(
            "second_reading", f"reading:{i.id}", "high",
            both(f"Plan a second reading: {i.test_name.lower()} on {name}", f"Prévoir une seconde mesure : {word(i.test_name).lower()} sur {name}"),
            both(f"{i.reference} reads {value['en']} for an expected range of {limits['en']} and is still to be reviewed.",
                 f"{i.reference} donne {value['fr']} pour une plage attendue de {limits['fr']} et reste à revoir."),
            both("Creates a new inspection with the same limits. The result is still decided by quality.", "Crée un contrôle avec les mêmes limites. Le résultat reste décidé par la qualité."),
            {"inspection_id": i.id, "batch_id": i.batch_id}, [ref("inspection", i.id, i.reference), ref("batch", i.batch_id, name)],
        ))
    open_ = [n for status in ("open", "investigating") for n in service.ncs.search(ALL, status=status)[0]]
    c.saw(len(open_), "open non-conformities", "non-conformités ouvertes")
    for n in open_:
        late = [a for a in n.actions if a.status != ActionStatus.DONE and a.due_date < today()]
        follow_up = any(a.status != ActionStatus.DONE and a.description.startswith(("Follow-up", "Suivi")) for a in n.actions)
        if not late or follow_up:
            continue
        a, name = late[0], n.batch.batch_number
        owner = a.owner.full_name if a.owner else "-"
        due = today() + timedelta(days=2)
        found.append(Finding(
            "follow_up", f"nc:{n.id}:{a.id}", "critical" if n.severity == "critical" else "high",
            both(f"Follow up the late action on {n.reference}", f"Suivre l'action en retard de {n.reference}"),
            both(f"\"{a.description}\" was due on {day(a.due_date)} by {owner}. {name} stays blocked until it is done.",
                 f"« {a.description} » était à faire pour le {day(a.due_date)} par {owner}. {name} reste bloqué en attendant."),
            both(f"Adds a follow-up action for {owner}, due on {day(due)}.", f"Ajoute une action de suivi pour {owner}, à faire pour le {day(due)}."),
            {"nc_id": n.id, "owner_id": a.owner_id, "due_date": due, "description": both(f"Follow-up of the late action: {a.description}", f"Suivi de l'action en retard : {a.description}")},
            [ref("nc", n.id, n.reference), ref("batch", n.batch_id, name)],
        ))
    return found


def planning(c: Context) -> list[Finding]:
    """New dates for batches planned before their raw materials can be there."""
    now = today()
    waiting = [b for b in c.production.batches.with_status(BatchStatus.DRAFT, BatchStatus.PLANNED, BatchStatus.BLOCKED) if b.started_at is None]
    waiting.sort(key=lambda b: (b.planned_start, b.id))
    info = {m["id"]: m for m in c.materials}
    c.saw(len(waiting), "batches waiting to start", "lots en attente de démarrage")
    left = {id_: m["usable"] for id_, m in info.items()}
    arrivals = {id_: sorted((e["day"], e["quantity"], e["label"]) for e in m["events"] if e["kind"] == "delivery") for id_, m in info.items()}
    found, checked = [], 0
    for b in waiting:
        ready, blockers = b.planned_start, []
        for need in b.materials:
            m = info.get(need.material_id)
            if m is None:
                continue
            checked += 1
            while left[m["id"]] + 1e-6 < need.quantity_planned:
                if arrivals[m["id"]]:
                    arrival, quantity, _ = arrivals[m["id"]].pop(0)
                else:  # nothing is on its way: an order sent today
                    arrival, quantity = now + timedelta(days=m["lead_time_days"]), need.quantity_planned
                left[m["id"]] += quantity
                if arrival + timedelta(days=CONTROL_DAYS) > b.planned_start:
                    ready = max(ready, arrival + timedelta(days=CONTROL_DAYS))
                    blockers.append((m, arrival))
            left[m["id"]] -= need.quantity_planned
        if ready <= b.planned_start or b.status == BatchStatus.BLOCKED or not blockers:
            continue
        ready += timedelta(days={5: 2, 6: 1}.get(ready.weekday(), 0))  # not on a weekend
        end = ready + (b.planned_end - b.planned_start)
        moved = (ready - b.planned_start).days
        found.append(Finding(
            "reschedule", f"batch:{b.id}", "high" if b.status == BatchStatus.PLANNED else "medium",
            both(f"Move the start of {b.batch_number} to {day(ready)}", f"Décaler le début de {b.batch_number} au {day(ready)}"),
            both(f"{b.order.product.name}: planned on {day(b.planned_start)}, before its raw materials can be ready.",
                 f"{b.order.product.name} : prévu le {day(b.planned_start)}, avant que ses matières soient prêtes."),
            both(f"Changes the planned dates to {day(ready)} – {day(end)}, {plural(moved, 'day', 'days')} later.", f"Change les dates prévues : {day(ready)} – {day(end)}, soit {plural(moved, 'jour', 'jours')} plus tard."),
            {"batch_id": b.id, "planned_start": ready, "planned_end": end},
            [ref("batch", b.id, b.batch_number), *(ref("material", m["id"], m["name"]) for m, _ in blockers)],
            both([f"{m['name']}: possible delivery on {day(d)}" for m, d in blockers], [f"{m['name']} : livraison possible le {day(d)}" for m, d in blockers]),
        ))
    c.saw(checked, "material needs compared with stock and deliveries", "besoins comparés au stock et aux livraisons")
    c.saw(len(found), "planned too early", "planifiés trop tôt", records=False)
    return found


AGENTS: dict[str, Callable[[Context], list[Finding]]] = {
    "purchasing": purchasing, "planning": planning, "quality": quality, "suppliers": suppliers, "expiry": expiry,
}


# ---- approved changes: always through the services, never direct SQL ----
def _create_order(db: Session, p: dict, user: User) -> None:
    Context(db).inventory.order(p["supplier_id"], p["lines"], date.fromisoformat(p["expected_date"]), user)


def _discard_lot(db: Session, p: dict, user: User) -> None:
    Context(db).inventory.discard(p["lot_id"], user)


def _reminder(db: Session, p: dict, user: User) -> None:
    lot = Context(db).inventory.lots.get(p["lot_id"])
    activity.log(db, user, "reminder", "material", lot.material_id, f"Reminder validated for {lot.supplier.name}, delivery {lot.lot_number}")
    db.commit()


def _second_reading(db: Session, p: dict, user: User) -> None:
    service = QualityService(db)
    first = service.inspections.get(p["inspection_id"])
    service.create_inspection(InspectionCreate(
        batch_id=p["batch_id"], test_category=first.test_category, test_name=first.test_name, unit=first.unit, expected_min=first.expected_min, expected_max=first.expected_max,
        comments=f"{first.reference}",
    ), user)


def _follow_up(db: Session, p: dict, user: User) -> None:
    QualityService(db).add_action(p["nc_id"], ActionCreate(description=p["description"][current_lang()][:500], owner_id=p["owner_id"], due_date=date.fromisoformat(p["due_date"])), user)


def _reschedule(db: Session, p: dict, user: User) -> None:
    Context(db).production.reschedule(p["batch_id"], date.fromisoformat(p["planned_start"]), date.fromisoformat(p["planned_end"]), user)


EXECUTORS: dict[str, Callable[[Session, dict, User], None]] = {
    "create_order": _create_order, "discard_lot": _discard_lot, "supplier_reminder": _reminder, "second_reading": _second_reading, "follow_up": _follow_up, "reschedule": _reschedule,
}
