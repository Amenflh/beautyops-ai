"""Operational risks found by explicit rules on current records.

The dashboard, the executive report and the AI copilot share this module, so they always agree.
"""
from sqlalchemy.orm import Session

from app.core.db import today
from app.core.enums import BatchStatus, DelayCause, InspectionStatus
from app.services.inventory import InventoryService
from app.services.production import ProductionService, days_late
from app.services.suppliers import SupplierService

LEVELS = {"critical": 0, "high": 1, "medium": 2}
ON_TIME_TARGET = 75
MIN_DELIVERIES = 4

ACTIONS = {
    DelayCause.MATERIAL_SHORTAGE: (
        "Chase the pending delivery and reserve the first usable lot for this batch.",
        "Relancer la livraison attendue et réserver le premier lot utilisable pour ce lot de production.",
    ),
    DelayCause.QUALITY_DEVIATION: (
        "Finish the root-cause analysis, then let quality decide on rework or rejection.",
        "Terminer l'analyse de cause, puis laisser la qualité décider : reprise ou rejet.",
    ),
    DelayCause.EQUIPMENT: (
        "Confirm the repair date and check whether another line can take the batch.",
        "Confirmer la date de réparation et vérifier si une autre ligne peut prendre le lot.",
    ),
    DelayCause.PLANNING: (
        "Review the schedule with the production manager.", "Revoir le planning avec le responsable de production.",
    ),
}
CAUSES = {
    "material_shortage": ("material shortage", "rupture de matière première"),
    "quality_deviation": ("quality deviation", "écart qualité"),
    "equipment": ("equipment failure", "panne d'équipement"),
    "planning": ("planning", "planification"),
    "not_recorded": ("cause not recorded", "cause non renseignée"),
}


def ref(kind: str, id_: int, label: str) -> dict:
    href = {"batch": f"/production/{id_}", "material": f"/inventory?material={id_}", "supplier": f"/suppliers?supplier={id_}",
            "inspection": f"/quality?inspection={id_}", "nc": f"/quality?tab=nc&nc={id_}", "product": f"/products/{id_}"}[kind]
    return {"type": kind, "id": id_, "label": label, "href": href}


def operational_risks(db: Session, lang: str = "en") -> list[dict]:
    fr = lang == "fr"

    def t(english: str, french: str) -> str:
        return french if fr else english

    production, inventory = ProductionService(db), InventoryService(db)
    alerts, waiting = inventory.alerts(), production.needs_of_waiting_batches()
    risks: list[dict] = []

    def add(level, code, title, cause, impact, action, evidence):
        risks.append({"severity": level, "code": code, "title": title, "cause": cause, "impact": impact, "action": action, "evidence": evidence})

    for b in production.batches.with_status(BatchStatus.BLOCKED):
        cause = b.delay_cause or DelayCause.PLANNING
        evidence = [ref("batch", b.id, b.batch_number)]
        evidence += [ref("inspection", i.id, i.reference) for i in production.inspections.for_batch(b.id) if i.status == InspectionStatus.FAILED]
        evidence += [ref("nc", n.id, n.reference) for n in production.ncs.for_batch(b.id, unresolved_only=True)]
        evidence += [ref("material", m["material_id"], m["name"]) for m in production.material_shortages(b)]
        late = days_late(b)
        add(
            "critical" if cause == DelayCause.QUALITY_DEVIATION or late > 0 else "high", "blocked_batch",
            t(f"{b.batch_number} is blocked: {CAUSES[cause.value][0]}", f"{b.batch_number} est bloqué : {CAUSES[cause.value][1]}"),
            b.block_reason,
            t(f"{b.planned_quantity:,} units of {b.order.product.name} on hold", f"{b.planned_quantity:,} unités de {b.order.product.name} en attente".replace(",", " "))
            + (t(f", {late} day{'s' * (late > 1)} late", f", {late} jour{'s' * (late > 1)} de retard") if late else ""),
            ACTIONS[cause][fr], evidence,
        )

    overdue = {}
    for lot in alerts["overdue_deliveries"]:
        overdue.setdefault(lot.material_id, lot)
    for m in alerts["low_stock"]:
        short = [b for b, need in waiting.get(m["id"], []) if need > m["usable"]]
        lot = overdue.get(m["id"])
        evidence = [ref("material", m["id"], m["name"]), *(ref("batch", b.id, b.batch_number) for b in short)]
        cause = t(f"{m['usable']:g} {m['unit']} usable for a minimum of {m['min_stock']:g} {m['unit']}",
                  f"{m['usable']:g} {m['unit']} utilisables pour un minimum de {m['min_stock']:g} {m['unit']}")
        if lot:
            days = (today() - lot.expected_date).days
            evidence.append(ref("supplier", lot.supplier.id, lot.supplier.name))
            cause += t(f"; delivery {lot.lot_number} from {lot.supplier.name} is {days} days overdue",
                       f" ; la livraison {lot.lot_number} de {lot.supplier.name} a {days} jours de retard")
        add(
            "critical" if short or m["state"] == "out" else "medium", "low_stock",
            t(f"{m['name']} is below its minimum stock", f"{m['name']} est sous son stock minimum"), cause,
            t(f"Cannot supply {', '.join(b.batch_number for b in short)}", f"Ne couvre pas {', '.join(b.batch_number for b in short)}")
            if short else t("No planned batch is affected yet", "Aucun lot planifié n'est touché pour l'instant"),
            t("Escalate the overdue delivery and ask for a partial shipment.", "Relancer la livraison en retard et demander un envoi partiel.")
            if lot else t(f"Order from {m['supplier_name']}.", f"Commander chez {m['supplier_name']}."),
            evidence,
        )

    for lot in alerts["expired"]:
        add(
            "high", "expired_lot", t(f"Expired lot still in stock: {lot.material.name}", f"Lot périmé encore en stock : {lot.material.name}"),
            t(f"Lot {lot.lot_number} expired on {lot.expiry_date:%d/%m/%Y}", f"Le lot {lot.lot_number} a expiré le {lot.expiry_date:%d/%m/%Y}"),
            t(f"{lot.quantity_remaining:g} {lot.material.unit} cannot be used", f"{lot.quantity_remaining:g} {lot.material.unit} inutilisables"),
            t("Set the lot to rejected and record it as scrap.", "Passer le lot en rejeté et l'enregistrer en rebut."),
            [ref("material", lot.material.id, lot.lot_number)],
        )
    for lot in alerts["expiring"]:
        days = (lot.expiry_date - today()).days
        add(
            "medium", "expiring_lot", t(f"{lot.material.name} expires in {days} days", f"{lot.material.name} expire dans {days} jours"),
            t(f"Lot {lot.lot_number}, {lot.quantity_remaining:g} {lot.material.unit} left", f"Lot {lot.lot_number}, reste {lot.quantity_remaining:g} {lot.material.unit}"),
            t("Possible write-off", "Perte possible"),
            t("Plan a batch that uses this lot first.", "Planifier un lot de production qui utilise ce lot en premier."),
            [ref("material", lot.material.id, lot.lot_number)],
        )
    for s in SupplierService(db).ranking():
        p = s["performance"]
        if p["received"] + p["overdue"] >= MIN_DELIVERIES and p["on_time_rate"] < ON_TIME_TARGET:
            missed = p["late"] + p["overdue"]
            add(
                "medium", "supplier_delay", t(f"{s['name']} delivers late", f"{s['name']} livre en retard"),
                t(f"{missed} of {p['received'] + p['overdue']} deliveries late over 12 months, {p['average_delay_days']:g} days on average",
                  f"{missed} livraisons sur {p['received'] + p['overdue']} en retard sur 12 mois, {p['average_delay_days']:g} jours en moyenne"),
                t(f"Raw materials that depend on this supplier: {s['material_count']}", f"Matières premières qui dépendent de ce fournisseur : {s['material_count']}"),
                t("Agree on a recovery plan or qualify a second source.", "Convenir d'un plan de redressement ou qualifier une deuxième source."),
                [ref("supplier", s["id"], s["name"])],
            )
    return sorted(risks, key=lambda r: LEVELS[r["severity"]])
