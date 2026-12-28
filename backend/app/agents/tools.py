"""Business tools of the AI copilot.

Each tool is a read-only Python function with validated parameters. The LLM can only pick a tool and
its parameters: it never sees SQL and never writes. Figures, records and sources come from here.
"""
from collections.abc import Callable
from dataclasses import dataclass, field
from datetime import timedelta
from typing import Annotated, Literal

from pydantic import BaseModel, ConfigDict, Field
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.core.db import today
from app.core.enums import BatchStatus, InspectionStatus, ProposalStatus
from app.core.errors import NotFound
from app.core.i18n import WORDS, plain
from app.models import AgentProposal, ProductionBatch
from app.repositories.base import PageParams
from app.repositories.inventory import LotRepository
from app.services.analytics import AnalyticsService
from app.services.forecast import ForecastService
from app.services.inventory import InventoryService
from app.services.production import ProductionService, days_late
from app.services.products import ProductService
from app.services.quality import QualityService, inspection_out
from app.services.recall import RecallService
from app.services.risks import CAUSES, operational_risks, ref
from app.services.suppliers import SupplierService

Lang = Literal["en", "fr"]
Days = Annotated[int, Field(ge=1, le=730, description="Length of the period in days")]


class Params(BaseModel):
    model_config = ConfigDict(extra="ignore")


class NoParams(Params):
    pass


class InventoryParams(Params):
    search: Annotated[str | None, Field(max_length=80, description="Material, INCI name or SKU. Omit for the whole stock.")] = None


class ExpiryParams(Params):
    days: Days = 30


class PeriodParams(Params):
    days: Days = 30


class YearParams(Params):
    days: Days = 365


class QualityParams(Params):
    status: Annotated[InspectionStatus | None, Field(description="Keep only this status")] = None
    batch_number: Annotated[str | None, Field(max_length=32, description="For example LOT-2026-014")] = None


class BatchParams(Params):
    batch_number: Annotated[str, Field(pattern=r"^[A-Za-z]{2,4}-\d{4}-\d{2,3}$", description="For example LOT-2026-014")]


class BlockedParams(Params):
    batch_number: Annotated[str | None, Field(pattern=r"^[A-Za-z]{2,4}-\d{4}-\d{2,3}$", description="Only this batch, for example LOT-2026-014")] = None


class RecallParams(Params):
    lot_number: Annotated[str, Field(pattern=r"^\d{3}-(?:\d{4}|[A-Za-z]{3})-\d{2}$", description="Raw material lot, for example 001-2601-01")]


class ForecastParams(Params):
    days: Annotated[int, Field(ge=14, le=90, description="Days ahead, from 14 to 90")] = 30


@dataclass
class ToolResult:
    summary: str  # written by Python from the records, always exact
    figures: list[dict] = field(default_factory=list)
    columns: list[dict] = field(default_factory=list)
    rows: list[dict] = field(default_factory=list)
    recommendations: list[str] = field(default_factory=list)
    sources: list[str] = field(default_factory=list)
    chart: dict | None = None
    risks: list[dict] = field(default_factory=list)
    links: list[dict] = field(default_factory=list)


def _tr(lang: Lang) -> Callable[[str, str], str]:
    return lambda en, fr: fr if lang == "fr" else en


def _fig(label: str, value, unit: str = "", tone: str = "neutral") -> dict:
    return {"label": label, "value": value, "unit": unit, "tone": tone}


def _cols(*pairs: tuple[str, str]) -> list[dict]:
    return [{"key": k, "label": label} for k, label in pairs]


def _names(items, limit: int = 6) -> str:
    items = list(items)
    return ", ".join(items[:limit]) + (f" (+{len(items) - limit})" if len(items) > limit else "")


STATUS = {
    "draft": ("draft", "brouillon"), "planned": ("planned", "planifié"), "in_progress": ("in progress", "en cours"),
    "quality_check": ("quality check", "contrôle qualité"), "completed": ("completed", "terminé"), "blocked": ("blocked", "bloqué"),
    "pending": ("pending", "en attente"), "passed": ("passed", "conforme"), "failed": ("failed", "non conforme"),
    "requires_review": ("requires review", "à revoir"),
}


def get_inventory_status(db: Session, p: InventoryParams, lang: Lang) -> ToolResult:
    t, levels = _tr(lang), InventoryService(db).levels()
    if p.search:
        needle = plain(p.search)
        levels = [m for m in levels if needle in plain(f"{m['name']} {m['inci_name']} {m['sku']}")]
        if not levels:
            return ToolResult(t(f"No raw material matches '{p.search}'.", f"Aucune matière première ne correspond à « {p.search} »."), sources=["raw_materials"])
    low = [m for m in levels if m["state"] != "ok"]
    value = round(sum(m["stock_value"] for m in levels))
    if len(levels) == 1:
        m = levels[0]
        cover = m["forecast"]["days_of_cover"]
        summary = t(
            f"{m['name']} has {m['usable']:g} {m['unit']} usable for a minimum of {m['min_stock']:g} {m['unit']}.",
            f"{m['name']} : {m['usable']:g} {m['unit']} utilisables pour un minimum de {m['min_stock']:g} {m['unit']}.")
        summary += t(f" At the recent pace this covers {cover} days.", f" Au rythme récent, cela couvre {cover} jours.") if cover is not None else \
            t(" There is not enough history to estimate how long it will last.", " L'historique est trop court pour estimer la durée de couverture.")
    else:
        summary = t(
            f"{len(levels)} raw materials are followed, worth {value:,} TND. {len(low)} are below their minimum stock: {_names(m['name'] for m in low)}.",
            f"{len(levels)} matières premières sont suivies, pour une valeur de {value} TND. {len(low)} sont sous leur stock minimum : {_names(m['name'] for m in low)}.")
    return ToolResult(
        summary,
        [_fig(t("Materials", "Matières"), len(levels)), _fig(t("Below minimum", "Sous le minimum"), len(low), tone="bad" if low else "good"),
         _fig(t("Stock value", "Valeur du stock"), value, "TND")],
        _cols(("name", t("Material", "Matière")), ("usable", t("Usable", "Utilisable")), ("min", "Minimum"), ("cover", t("Days of cover", "Couverture (j)")), ("supplier", t("Supplier", "Fournisseur"))),
        [{"name": m["name"], "usable": f"{m['usable']:g} {m['unit']}", "min": f"{m['min_stock']:g} {m['unit']}", "cover": m["forecast"]["days_of_cover"],
          "supplier": m["supplier_name"], "href": ref("material", m["id"], "")["href"], "tone": "bad" if m["state"] != "ok" else "neutral"}
         for m in sorted(levels, key=lambda m: m["usable"] / (m["min_stock"] or 1))],
        sources=["raw_materials", "material_lots", "stock_movements"],
    )


def get_low_stock_materials(db: Session, _: NoParams, lang: Lang) -> ToolResult:
    t, service = _tr(lang), InventoryService(db)
    alerts, waiting = service.alerts(), ProductionService(db).needs_of_waiting_batches()
    low, due = alerts["low_stock"], {lot.material_id: lot for lot in alerts["overdue_deliveries"]}
    rows, advice = [], []
    for m in low:
        short = [b.batch_number for b, need in waiting.get(m["id"], []) if need > m["usable"]]
        lot = due.get(m["id"])
        rows.append({
            "name": m["name"], "usable": f"{m['usable']:g} {m['unit']}", "min": f"{m['min_stock']:g} {m['unit']}",
            "missing": f"{m['min_stock'] - m['usable']:.4g} {m['unit']}", "batches": ", ".join(short) or "-", "supplier": m["supplier_name"],
            "href": ref("material", m["id"], "")["href"], "tone": "bad",
        })
        if lot:
            advice.append(t(f"Chase {lot.supplier.name} for delivery {lot.lot_number}, promised on {lot.expected_date:%d/%m/%Y}.",
                            f"Relancer {lot.supplier.name} pour la livraison {lot.lot_number}, promise le {lot.expected_date:%d/%m/%Y}."))
        else:
            advice.append(t(f"Order {m['name']} from {m['supplier_name']}.", f"Commander {m['name']} chez {m['supplier_name']}."))
    if not low:
        return ToolResult(t("Every raw material is above its minimum stock.", "Toutes les matières premières sont au-dessus de leur minimum."), sources=["raw_materials", "material_lots"])
    worst = low[0]
    blocked = [r for r in rows if r["batches"] != "-"]
    summary = t(
        f"{len(low)} raw materials are below their minimum stock: {_names(m['name'] for m in low)}. The most critical is {worst['name']}, "
        f"with {worst['usable']:g} {worst['unit']} usable for a minimum of {worst['min_stock']:g} {worst['unit']}.",
        f"{len(low)} matières premières sont sous leur stock minimum : {_names(m['name'] for m in low)}. La plus critique est {worst['name']}, "
        f"avec {worst['usable']:g} {worst['unit']} utilisables pour un minimum de {worst['min_stock']:g} {worst['unit']}.")
    if blocked:
        summary += t(f" It prevents {blocked[0]['batches']} from starting.", f" Cela empêche {blocked[0]['batches']} de démarrer.")
    return ToolResult(
        summary, [_fig(t("Below minimum", "Sous le minimum"), len(low), tone="bad"), _fig(t("Overdue deliveries", "Livraisons en retard"), len(due), tone="warn" if due else "good")],
        _cols(("name", t("Material", "Matière")), ("usable", t("Usable", "Utilisable")), ("min", "Minimum"), ("missing", t("Missing", "Manque")), ("batches", t("Batches affected", "Lots touchés")), ("supplier", t("Supplier", "Fournisseur"))),
        rows, advice, ["raw_materials", "material_lots", "batch_materials"],
        chart={"title": t("Usable stock, % of minimum", "Stock utilisable, % du minimum"), "unit": "%", "target": 100,
               "data": [{"label": m["name"], "value": round(100 * m["usable"] / m["min_stock"], 1)} for m in low]},
    )


def get_expiring_materials(db: Session, p: ExpiryParams, lang: Lang) -> ToolResult:
    t, repo = _tr(lang), LotRepository(db)
    expiring, expired = repo.expiring(p.days), repo.expired()

    def row(lot, tone):
        return {"name": lot.material.name, "lot": lot.lot_number, "left": f"{lot.quantity_remaining:g} {lot.material.unit}", "expiry": f"{lot.expiry_date:%d/%m/%Y}",
                "days": (lot.expiry_date - today()).days, "href": ref("material", lot.material_id, "")["href"], "tone": tone}

    at_risk = round(sum(lot.quantity_remaining * lot.material.unit_cost for lot in expiring))
    lost = round(sum(lot.quantity_remaining * lot.material.unit_cost for lot in expired))
    soon = _names(f"{lot.material.name} ({lot.lot_number}, {(lot.expiry_date - today()).days} {t('days', 'jours')})" for lot in expiring)
    summary = t(f"{len(expiring)} usable lots expire within {p.days} days: {soon}.", f"{len(expiring)} lots utilisables expirent dans les {p.days} jours : {soon}.") if expiring else \
        t(f"No usable lot expires within {p.days} days.", f"Aucun lot utilisable n'expire dans les {p.days} jours.")
    if expired:
        gone = _names(f"{lot.material.name} ({lot.lot_number})" for lot in expired)
        summary += t(f" {len(expired)} lots have already expired and are still in stock: {gone}.", f" {len(expired)} lots sont déjà périmés et encore en stock : {gone}.")
    advice = [t(f"Plan a batch that uses {lot.material.name} lot {lot.lot_number} first.", f"Planifier un lot de production qui utilise d'abord {lot.material.name}, lot {lot.lot_number}.") for lot in expiring]
    advice += [t(f"Reject and scrap lot {lot.lot_number}.", f"Rejeter et mettre au rebut le lot {lot.lot_number}.") for lot in expired]
    return ToolResult(
        summary, [_fig(t("Expiring soon", "Expirent bientôt"), len(expiring), tone="warn" if expiring else "good"), _fig(t("Value at risk", "Valeur à risque"), at_risk, "TND", "warn" if at_risk else "good"),
                  _fig(t("Already expired", "Déjà périmés"), len(expired), tone="bad" if expired else "good"), _fig(t("Expired value", "Valeur périmée"), lost, "TND", "bad" if lost else "good")],
        _cols(("name", t("Material", "Matière")), ("lot", "Lot"), ("left", t("Left", "Reste")), ("expiry", t("Expiry", "Péremption")), ("days", t("Days", "Jours"))),
        [row(lot, "bad") for lot in expired] + [row(lot, "warn") for lot in expiring], advice, ["material_lots", "raw_materials"],
    )


def _batch_row(b, lang: Lang) -> dict:
    return {"batch": b.batch_number, "product": b.order.product.name, "status": STATUS[b.status.value][lang == "fr"], "units": f"{b.actual_quantity or b.planned_quantity:,}",
            "end": f"{b.planned_end:%d/%m/%Y}", "late": days_late(b), "href": f"/production/{b.id}",
            "tone": "bad" if b.status == BatchStatus.BLOCKED else "warn" if days_late(b) else "neutral"}


def get_production_overview(db: Session, p: PeriodParams, lang: Lang) -> ToolResult:
    t, end = _tr(lang), today()
    start = end - timedelta(days=p.days - 1)
    analytics = AnalyticsService(db)
    kpis, batches = analytics.production_kpis(start, end), analytics.batches.between(start, end)
    count = {s: sum(b.status == s for b in batches) for s in BatchStatus}
    late = [b for b in batches if days_late(b) and b.status != BatchStatus.COMPLETED]
    summary = t(
        f"Over the last {p.days} days, {kpis['batches']} batches were completed for {kpis['units']:,} units. "
        f"{count[BatchStatus.IN_PROGRESS]} batches are in progress, {count[BatchStatus.QUALITY_CHECK]} in quality check and {count[BatchStatus.BLOCKED]} blocked.",
        f"Sur les {p.days} derniers jours, {kpis['batches']} lots ont été terminés, soit {kpis['units']} unités. "
        f"{count[BatchStatus.IN_PROGRESS]} lots sont en cours, {count[BatchStatus.QUALITY_CHECK]} en contrôle qualité et {count[BatchStatus.BLOCKED]} bloqués.")
    if kpis["on_time_rate"] is not None:
        summary += t(f" {kpis['on_time_rate']:g}% of completed batches were on time, with a yield of {kpis['yield_rate']:g}%.",
                     f" {kpis['on_time_rate']:g} % des lots terminés l'ont été à temps, avec un rendement de {kpis['yield_rate']:g} %.")
    advice = [t(f"Deal with the late batches first: {_names(b.batch_number for b in late)}.", f"Traiter d'abord les lots en retard : {_names(b.batch_number for b in late)}.")] if late else []
    return ToolResult(
        summary, [_fig(t("Units produced", "Unités produites"), kpis["units"]), _fig(t("Completed", "Terminés"), kpis["batches"], tone="good"),
                  _fig(t("On time", "À temps"), kpis["on_time_rate"], "%"), _fig(t("Blocked", "Bloqués"), count[BatchStatus.BLOCKED], tone="bad" if count[BatchStatus.BLOCKED] else "good")],
        _cols(("batch", "Lot"), ("product", t("Product", "Produit")), ("status", t("Status", "Statut")), ("units", t("Units", "Unités")), ("end", t("Planned end", "Fin prévue")), ("late", t("Days late", "Retard (j)"))),
        [_batch_row(b, lang) for b in sorted(batches, key=lambda b: b.planned_end, reverse=True)], advice, ["production_batches", "production_orders", "products"],
        chart={"title": t("Batches by status", "Lots par statut"), "unit": "", "data": [{"label": STATUS[s.value][lang == "fr"], "value": n} for s, n in count.items() if n]},
    )


def _why_blocked(db: Session, b, lang: Lang) -> ToolResult:
    """The recorded cause of one blocked batch."""
    t, number = _tr(lang), b.batch_number
    link = {"label": number, "href": f"/production/{b.id}"}
    if b.status != BatchStatus.BLOCKED:
        status = STATUS[b.status.value][lang == "fr"]
        return ToolResult(t(f"Batch {number} is not blocked. Its status is: {status}.", f"Le lot {number} n'est pas bloqué. Son statut : {status}."),
                          sources=["production_batches"], links=[link])
    risks = [r for r in operational_risks(db, lang) if r["code"] == "blocked_batch" and number in r["title"]]
    cause, late, reason = CAUSES[b.delay_cause.value][lang == "fr"], days_late(b), (b.block_reason or "").rstrip(".")
    summary = t(f"Batch {number} ({b.order.product.name}) has been blocked since {b.blocked_at:%d/%m/%Y}: {cause}.",
                f"Le lot {number} ({b.order.product.name}) est bloqué depuis le {b.blocked_at:%d/%m/%Y} : {cause}.")
    summary += t(f" Reason recorded: {reason}.", f" Raison saisie : {reason}.") if reason else ""
    return ToolResult(
        summary, [_fig(t("Units on hold", "Unités en attente"), b.planned_quantity, tone="warn"), _fig(t("Days late", "Retard (j)"), late, tone="bad" if late else "good")],
        recommendations=list(dict.fromkeys(r["action"] for r in risks)), sources=["production_batches", "non_conformities", "quality_inspections"], risks=risks, links=[link])


def get_blocked_batches(db: Session, p: BlockedParams, lang: Lang) -> ToolResult:
    t = _tr(lang)
    service = ProductionService(db)
    batches = service.batches.with_status(BatchStatus.BLOCKED)
    if p.batch_number:
        try:
            batch_id = service.traceability(number=p.batch_number.upper())["batch_id"]
        except NotFound:
            raise NotFound(t(f"Batch {p.batch_number} does not exist.", f"Le lot {p.batch_number} n'existe pas.")) from None
        return _why_blocked(db, db.get(ProductionBatch, batch_id), lang)
    if not batches:
        return ToolResult(t("No production batch is blocked.", "Aucun lot de production n'est bloqué."), sources=["production_batches"])
    actions = [r["action"] for r in operational_risks(db, lang) if r["code"] == "blocked_batch"]
    units = sum(b.planned_quantity for b in batches)
    detail = "; ".join(f"{b.batch_number} ({CAUSES[b.delay_cause.value][lang == 'fr']})" for b in batches)
    return ToolResult(
        t(f"{len(batches)} batches are blocked, for {units:,} units on hold: {detail}.", f"{len(batches)} lots sont bloqués, soit {units} unités en attente : {detail}."),
        [_fig(t("Blocked batches", "Lots bloqués"), len(batches), tone="bad"), _fig(t("Units on hold", "Unités en attente"), units, tone="warn")],
        _cols(("batch", "Lot"), ("product", t("Product", "Produit")), ("cause", "Cause"), ("reason", t("Reason recorded", "Raison saisie")), ("since", t("Since", "Depuis")), ("late", t("Days late", "Retard (j)"))),
        [{"batch": b.batch_number, "product": b.order.product.name, "cause": CAUSES[b.delay_cause.value][lang == "fr"], "reason": b.block_reason,
          "since": f"{b.blocked_at:%d/%m/%Y}", "late": days_late(b), "href": f"/production/{b.id}", "tone": "bad"} for b in batches],
        list(dict.fromkeys(actions)), ["production_batches", "non_conformities", "quality_inspections"],
    )


def get_production_delays(db: Session, p: YearParams, lang: Lang) -> ToolResult:
    t, end = _tr(lang), today()
    causes = AnalyticsService(db).delay_causes(end - timedelta(days=p.days), end)
    if not causes:
        return ToolResult(t("No delayed batch in this period.", "Aucun lot en retard sur la période."), sources=["production_batches"])
    total, name = sum(c["batches"] for c in causes), lambda c: CAUSES[c["cause"]][lang == "fr"]
    listing = ", ".join(f"{name(c)} ({c['batches']})" for c in causes)
    return ToolResult(
        t(f"{total} batches were late or blocked over the last {p.days} days. Main causes: {listing}. The first cause, {name(causes[0])}, cost {causes[0]['days_lost']} days.",
          f"{total} lots ont été en retard ou bloqués sur les {p.days} derniers jours. Causes principales : {listing}. La première cause, {name(causes[0])}, a coûté {causes[0]['days_lost']} jours."),
        [_fig(t("Batches affected", "Lots touchés"), total, tone="warn"), _fig(t("Days lost", "Jours perdus"), sum(c["days_lost"] for c in causes), tone="bad")],
        _cols(("cause", "Cause"), ("batches", "Lots"), ("days", t("Days lost", "Jours perdus")), ("refs", t("Batches concerned", "Lots concernés"))),
        [{"cause": name(c), "batches": c["batches"], "days": c["days_lost"], "refs": _names(r["batch_number"] for r in c["refs"]), "href": None, "tone": "neutral"} for c in causes],
        [t(f"Start with {name(causes[0])}: it affects the most batches.", f"Commencer par {name(causes[0])} : c'est la cause qui touche le plus de lots.")],
        ["production_batches"], chart={"title": t("Batches by delay cause", "Lots par cause de retard"), "unit": "", "data": [{"label": name(c), "value": c["batches"]} for c in causes]},
    )


def get_quality_inspections(db: Session, p: QualityParams, lang: Lang) -> ToolResult:
    t, service = _tr(lang), QualityService(db)
    batch_id = None
    if p.batch_number:
        batch = ProductionService(db).batches.full(number=p.batch_number.upper())
        if batch is None:
            raise NotFound(t(f"Batch {p.batch_number} does not exist.", f"Le lot {p.batch_number} n'existe pas."))
        batch_id = batch.id
    rows, total = service.inspections.search(PageParams(size=20), status=p.status, batch_id=batch_id)
    rows, kpis = [inspection_out(i) for i in rows], service.kpis()
    if batch_id or p.status:
        scope = t(f" for {p.batch_number.upper()}", f" pour {p.batch_number.upper()}") if p.batch_number else ""
        state = f" ({STATUS[p.status.value][lang == 'fr']})" if p.status else ""
        failed = [r for r in rows if r["status"] == InspectionStatus.FAILED]
        summary = t(f"{total} inspections found{scope}{state}.", f"{total} contrôles trouvés{scope}{state}.")
        if failed:
            f = failed[0]
            summary += t(f" {f['reference']} failed: {f['test_name']} measured at {f['measured_value']:g} for an expected range of {f['expected_min']:g} to {f['expected_max']:g}.",
                         f" {f['reference']} est non conforme : {f['test_name']} mesuré à {f['measured_value']:g} pour une plage attendue de {f['expected_min']:g} à {f['expected_max']:g}.")
    else:
        summary = t(
            f"{kpis['pending']} inspections are pending and {kpis['requires_review']} need a review. The pass rate over 90 days is {kpis['pass_rate']}%, with {kpis['open_non_conformities']} open non-conformities.",
            f"{kpis['pending']} contrôles sont en attente et {kpis['requires_review']} sont à revoir. Le taux de conformité sur 90 jours est de {kpis['pass_rate']} %, avec {kpis['open_non_conformities']} non-conformités ouvertes.")

    def limits(r):
        if r["expected_min"] is None and r["expected_max"] is None:
            return "-"
        return f"{'' if r['expected_min'] is None else format(r['expected_min'], 'g')} – {'' if r['expected_max'] is None else format(r['expected_max'], 'g')} {r['unit']}".strip()

    advice = []
    if kpis["overdue_actions"]:
        advice.append(t(f"Close the overdue corrective actions ({kpis['overdue_actions']}).", f"Clôturer les actions correctives en retard ({kpis['overdue_actions']})."))
    if kpis["requires_review"]:
        advice.append(t("Get a second reading for the inspections that need a review.", "Faire une deuxième lecture des contrôles à revoir."))
    return ToolResult(
        summary, [_fig(t("Pending", "En attente"), kpis["pending"], tone="warn"), _fig(t("Pass rate, 90 days", "Conformité, 90 jours"), kpis["pass_rate"], "%"),
                  _fig(t("Open non-conformities", "Non-conformités ouvertes"), kpis["open_non_conformities"], tone="bad" if kpis["open_non_conformities"] else "good")],
        _cols(("ref", t("Inspection", "Contrôle")), ("batch", "Lot"), ("test", "Test"), ("value", t("Measured", "Mesure")), ("limits", t("Expected", "Attendu")), ("status", t("Status", "Statut"))),
        [{"ref": r["reference"], "batch": r["batch"]["batch_number"], "test": r["test_name"], "value": None if r["measured_value"] is None else f"{r['measured_value']:g}",
          "limits": limits(r), "status": STATUS[r["status"].value][lang == "fr"], "href": f"/quality?inspection={r['id']}",
          "tone": {"failed": "bad", "passed": "good"}.get(r["status"].value, "warn")} for r in rows],
        advice, ["quality_inspections", "non_conformities", "corrective_actions"],
    )


def get_supplier_performance(db: Session, p: YearParams, lang: Lang) -> ToolResult:
    t = _tr(lang)
    rows = SupplierService(db).ranking(today() - timedelta(days=p.days), today())
    if not rows:
        return ToolResult(t("No delivery in this period.", "Aucune livraison sur la période."), sources=["material_lots"])
    missed = lambda s: s["performance"]["late"] + s["performance"]["overdue"]  # noqa: E731
    worst = [s for s in rows if missed(s)][:3]
    listing = "; ".join(f"{s['name']} ({missed(s)}/{s['performance']['received'] + s['performance']['overdue']})" for s in worst)
    return ToolResult(
        t(f"Suppliers with the most late deliveries over {p.days} days: {listing}.", f"Fournisseurs avec le plus de livraisons en retard sur {p.days} jours : {listing}.") if worst
        else t("Every delivery was on time.", "Toutes les livraisons sont arrivées à temps."),
        [_fig(t("Suppliers", "Fournisseurs"), len(rows)), _fig(t("Late deliveries", "Livraisons en retard"), sum(map(missed, rows)), tone="warn"),
         _fig(t("Overdue now", "En attente, en retard"), sum(s["performance"]["overdue"] for s in rows), tone="bad")],
        _cols(("name", t("Supplier", "Fournisseur")), ("deliveries", t("Deliveries", "Livraisons")), ("late", t("Late", "En retard")), ("rate", t("On time", "À temps")), ("delay", t("Average delay", "Retard moyen")), ("rejected", t("Rejected lots", "Lots rejetés"))),
        [{"name": s["name"], "deliveries": s["performance"]["deliveries"], "late": missed(s), "rate": f"{s['performance']['on_time_rate']:g} %" if s["performance"]["on_time_rate"] is not None else None,
          "delay": f"{s['performance']['average_delay_days'] or 0:g} {t('d', 'j')}", "rejected": s["performance"]["rejected"], "href": f"/suppliers?supplier={s['id']}",
          "tone": "bad" if (s["performance"]["on_time_rate"] or 0) < 60 else "neutral"} for s in rows],
        [t(f"Agree on a delivery recovery plan with {worst[0]['name']}, or qualify a second source.", f"Convenir d'un plan de redressement avec {worst[0]['name']}, ou qualifier une deuxième source.")] if worst else [],
        ["suppliers", "material_lots"],
        chart={"title": t("Late deliveries", "Livraisons en retard"), "unit": "", "data": [{"label": s["name"], "value": missed(s)} for s in rows if missed(s)]},
    )


def get_batch_traceability(db: Session, p: BatchParams, lang: Lang) -> ToolResult:
    t = _tr(lang)
    try:
        trace = ProductionService(db).traceability(number=p.batch_number.upper())
    except NotFound:
        raise NotFound(t(f"Batch {p.batch_number} does not exist.", f"Le lot {p.batch_number} n'existe pas.")) from None
    lots, shared = trace["lots"], sorted({b for lot in trace["lots"] for b in lot["other_batches"]})
    status = STATUS[trace["status"].value][lang == "fr"]
    summary = t(f"{trace['batch_number']} is {trace['product_name']}, formulation v{trace['formulation_version']}, status {status}.",
                f"{trace['batch_number']} correspond à {trace['product_name']}, formule v{trace['formulation_version']}, statut {status}.")
    summary += t(f" It was made with {len(lots)} raw material lots: {_names((x['lot_number'] for x in lots), 8)}.", f" Il a été fabriqué avec {len(lots)} lots de matières premières : {_names((x['lot_number'] for x in lots), 8)}.") if lots \
        else t(" Production has not started, so no raw material lot is linked yet.", " La production n'a pas démarré : aucun lot de matière n'est encore lié.")
    if shared:
        summary += t(f" The same lots were used in {len(shared)} other batches.", f" Les mêmes lots ont servi dans {len(shared)} autres lots de production.")
    issues = [e for e in trace["events"] if e["tone"] == "bad"]
    advice = [t(f"If a raw material is at fault, also check: {_names(shared)}.", f"Si une matière est en cause, vérifier aussi : {_names(shared)}.")] if issues and shared else []
    return ToolResult(
        summary, [_fig(t("Raw material lots", "Lots de matières"), len(lots)), _fig(t("Batches sharing them", "Lots qui les partagent"), len(shared)), _fig(t("Issues", "Incidents"), len(issues), tone="bad" if issues else "good")],
        _cols(("material", t("Material", "Matière")), ("lot", "Lot"), ("quantity", t("Consumed", "Consommé")), ("supplier", t("Supplier", "Fournisseur")), ("received", t("Received", "Reçu le")), ("certificate", t("Certificate", "Certificat"))),
        [{"material": x["material_name"], "lot": x["lot_number"], "quantity": f"{x['quantity_consumed']:g} {x['unit']}", "supplier": x["supplier"],
          "received": f"{x['received_date']:%d/%m/%Y}" if x["received_date"] else None, "certificate": x["certificate_ref"], "href": ref("material", x["material_id"], "")["href"], "tone": "neutral"} for x in lots],
        advice, ["production_batches", "batch_materials", "material_lots", "quality_inspections"],
        links=[{"label": t("Open the traceability timeline", "Ouvrir la frise de traçabilité"), "href": f"/production/{trace['batch_id']}?tab=traceability"}],
    )


def get_product_development(db: Session, _: NoParams, lang: Lang) -> ToolResult:
    t = _tr(lang)
    products = [p for p in ProductService(db).list_products(PageParams(size=100))[0] if p["status"].value == "development" or (p["current_version_status"] and p["current_version_status"].value != "approved")]
    return ToolResult(
        t(f"{len(products)} products are in development: {_names(p['name'] for p in products)}.", f"{len(products)} produits sont en développement : {_names(p['name'] for p in products)}."),
        [_fig(t("In development", "En développement"), len(products))],
        _cols(("name", t("Product", "Produit")), ("brand", t("Client", "Client")), ("stage", t("Stage", "Étape")), ("version", t("Formula", "Formule"))),
        [{"name": p["name"], "brand": p["client_brand"], "stage": p["development_stage"].value.replace("_", " "), "version": f"v{p['current_version']}" if p["current_version"] else None, "href": f"/products/{p['id']}", "tone": "neutral"} for p in products],
        [], ["products", "formulations"],
    )


def get_stock_forecast(db: Session, p: ForecastParams, lang: Lang) -> ToolResult:
    t = _tr(lang)
    data = ForecastService(db).overview(p.days)
    k, short = data["kpis"], sorted((m for m in data["materials"] if m["stockout"]), key=lambda m: m["stockout"])
    summary = t(f"{len(short)} of {k['materials']} raw materials run out within {p.days} days if nothing is ordered", f"{len(short)} matières sur {k['materials']} vont manquer d'ici {p.days} jours si rien n'est commandé")
    summary += t(f". The first is {short[0]['name']}, on {short[0]['stockout']:%d/%m/%Y}.", f". La première est {short[0]['name']}, le {short[0]['stockout']:%d/%m/%Y}.") if short else "."
    summary += t(f" The purchases to plan come to {k['order_budget']:,.0f} TND.", f" Les achats à prévoir représentent {k['order_budget']:.0f} TND.")
    return ToolResult(
        summary, [_fig(t("Materials running out", "Matières qui vont manquer"), len(short), tone="bad" if short else "good"), _fig(t("Purchases to plan", "Achats à prévoir"), round(k["order_budget"]), "TND"),
                  _fig(t("Units, next 28 days", "Unités, 28 prochains jours"), k["next_units"]), _fig(t("Usual error", "Erreur habituelle"), k["error_rate"], "%")],
        _cols(("material", t("Material", "Matière")), ("usable", t("Usable today", "Utilisable aujourd'hui")), ("out", t("Runs out on", "Épuisée le")), ("order", t("To order", "À commander")), ("before", t("Order before", "Commander avant le"))),
        [{"material": m["name"], "usable": f"{m['usable']:g} {m['unit']}", "out": f"{m['stockout']:%d/%m/%Y}", "order": f"{m['order']['quantity']:g} {m['unit']}" if m["order"] else None,
          "before": f"{m['order']['before']:%d/%m/%Y}" if m["order"] else None, "href": ref("material", m["id"], "")["href"], "tone": "bad"} for m in short],
        [t("Review the orders prepared by the purchasing agent.", "Examiner les commandes préparées par l'agent Achats.")] if short else [],
        ["raw_materials", "material_lots", "stock_movements", "production_batches"], links=[{"label": t("Open the forecasts", "Ouvrir les prévisions"), "href": "/forecast"}],
    )


AGENT_NAMES = {"purchasing": ("Purchasing", "Achats"), "planning": ("Planning", "Planification"), "quality": ("Quality", "Qualité"), "suppliers": ("Supplier reminders", "Relances fournisseurs"), "expiry": ("Expiry dates", "Péremptions")}


def get_agent_proposals(db: Session, _: NoParams, lang: Lang) -> ToolResult:
    t = _tr(lang)
    found = list(db.scalars(select(AgentProposal).where(AgentProposal.status == ProposalStatus.PENDING)))
    found.sort(key=lambda p: (("critical", "high", "medium").index(p.severity), p.id))
    critical = sum(p.severity == "critical" for p in found)
    summary = t(f"Agent proposals waiting for a decision: {len(found)}, critical: {critical}.", f"Propositions des agents en attente d'une décision : {len(found)}, critiques : {critical}.")
    if found:
        summary += t(f" The first one: {found[0].content[lang]['title']}.", f" La première : {found[0].content[lang]['title']}.")
    return ToolResult(
        summary, [_fig(t("To decide", "À décider"), len(found)), _fig(t("Critical", "Critiques"), critical, tone="bad" if critical else "good")],
        _cols(("title", t("Proposal", "Proposition")), ("agent", "Agent"), ("reason", t("Reason", "Raison"))),
        [{"title": p.content[lang]["title"], "agent": AGENT_NAMES[p.agent][lang == "fr"], "reason": p.content[lang]["reason"], "href": f"/automation?agent={p.agent}", "tone": "bad" if p.severity == "critical" else "neutral"} for p in found],
        [t("Decide on the critical proposals first.", "Décider d'abord des propositions critiques.")] if critical else [],
        ["agent_proposals"], links=[{"label": t("Open the automation page", "Ouvrir la page Automatisation"), "href": "/automation"}],
    )


def simulate_recall(db: Session, p: RecallParams, lang: Lang) -> ToolResult:
    t = _tr(lang)
    try:
        found = RecallService(db).simulate(number=p.lot_number)
    except NotFound:
        raise NotFound(t(f"Raw material lot {p.lot_number} does not exist.", f"Le lot de matière {p.lot_number} n'existe pas.")) from None
    lot, k = found["lot"], found["kpis"]
    summary = t(f"Lot {lot['lot_number']} ({lot['material']}) went into {k['batches']} batches. {k['released_batches']} are released, for {k['released_units']} units and {k['clients']} clients to inform. {k['held_batches']} are still on site.",
                f"Le lot {lot['lot_number']} ({lot['material']}) est entré dans {k['batches']} lots de production. {k['released_batches']} sont libérés, soit {k['released_units']} unités et {k['clients']} clients à prévenir. {k['held_batches']} sont encore sur le site.")
    advice = [t(f"Quarantine the {lot['remaining']:g} {lot['unit']} left of lot {lot['lot_number']}.", f"Mettre en quarantaine les {lot['remaining']:g} {lot['unit']} restants du lot {lot['lot_number']}.")] if lot["remaining"] > 0 and lot["status"] == "released" else []
    if k["held_batches"]:
        advice.append(t("Hold the batches that are still on site.", "Retenir les lots encore sur le site."))
    if k["clients"]:
        advice.append(t(f"Inform: {_names(c['name'] for c in found['clients'])}.", f"Prévenir : {_names(c['name'] for c in found['clients'])}."))
    return ToolResult(
        summary, [_fig(t("Units released", "Unités libérées"), k["released_units"], tone="bad" if k["released_units"] else "good"), _fig(t("Clients", "Clients"), k["clients"]), _fig(t("Batches on site", "Lots sur le site"), k["held_batches"])],
        _cols(("batch", t("Batch", "Lot")), ("product", t("Product", "Produit")), ("client", "Client"), ("units", t("Units", "Unités")), ("status", t("Status", "Statut"))),
        [{"batch": b["batch_number"], "product": b["product"]["name"], "client": b["client"], "units": b["units"], "status": STATUS[b["status"]][lang == "fr"], "href": f"/production/{b['id']}", "tone": "bad" if b["released"] else "neutral"} for b in found["batches"]],
        advice, ["material_lots", "batch_materials", "production_batches"], links=[{"label": t("Open the recall simulation", "Ouvrir la simulation de rappel"), "href": f"/recall?lot={lot['id']}"}],
    )


def generate_executive_report(db: Session, p: PeriodParams, lang: Lang) -> ToolResult:
    t, end = _tr(lang), today()
    risks = operational_risks(db, lang)
    kpis, quality = AnalyticsService(db).production_kpis(end - timedelta(days=p.days - 1), end), QualityService(db).kpis()
    critical = [r for r in risks if r["severity"] == "critical"]
    summary = t(
        f"{kpis['units']:,} units were completed in {kpis['batches']} batches over the last {p.days} days. {len(critical)} critical risks need a decision: "
        + "; ".join(r["title"] for r in critical) + f". The quality pass rate over 90 days is {quality['pass_rate']}%.",
        f"{kpis['units']} unités ont été produites en {kpis['batches']} lots sur les {p.days} derniers jours. {len(critical)} risques critiques demandent une décision : "
        + " ; ".join(r["title"] for r in critical) + f". Le taux de conformité qualité sur 90 jours est de {quality['pass_rate']} %.")
    return ToolResult(
        summary, [_fig(t("Critical risks", "Risques critiques"), len(critical), tone="bad" if critical else "good"), _fig(t("Units produced", "Unités produites"), kpis["units"]),
                  _fig(t("On time", "À temps"), kpis["on_time_rate"], "%"), _fig(t("Pass rate", "Conformité"), quality["pass_rate"], "%")],
        recommendations=list(dict.fromkeys(r["action"] for r in critical)), risks=risks,
        sources=["production_batches", "raw_materials", "material_lots", "quality_inspections", "non_conformities", "suppliers"],
    )


@dataclass(frozen=True)
class Tool:
    run: Callable[[Session, BaseModel, Lang], ToolResult]
    params: type[Params]
    description: str

    @property
    def name(self) -> str:
        return self.run.__name__

    def schema(self) -> dict:
        """Function description in the format Ollama expects."""
        properties = {}
        for key, spec in self.params.model_json_schema().get("properties", {}).items():
            options = [o for o in spec.get("anyOf", [spec]) if o.get("type") != "null"]
            entry = {"type": options[0].get("type", "string"), "description": spec.get("description", "")}
            if key == "status":
                entry["enum"] = [s.value for s in InspectionStatus]
            properties[key] = entry
        required = [k for k, f in self.params.model_fields.items() if f.is_required()]
        return {"type": "function", "function": {"name": self.name, "description": self.description,
                                                 "parameters": {"type": "object", "properties": properties, "required": required}}}


TOOLS: dict[str, Tool] = {tool.name: tool for tool in (
    Tool(get_inventory_status, InventoryParams, "Stock level and value of raw materials, or of one material by name."),
    Tool(get_low_stock_materials, NoParams, "Raw materials below their minimum stock and the batches they block."),
    Tool(get_expiring_materials, ExpiryParams, "Raw material lots that expire within a number of days, and lots already expired."),
    Tool(get_production_overview, PeriodParams, "Production activity over a period: units, batches by status, on-time rate, yield."),
    Tool(get_blocked_batches, BlockedParams, "Production batches currently blocked with the reason, or why one batch is blocked."),
    Tool(get_production_delays, YearParams, "Causes of late or blocked production batches."),
    Tool(get_quality_inspections, QualityParams, "Quality inspections and non-conformities, optionally for one status or one batch."),
    Tool(get_supplier_performance, YearParams, "Supplier delivery reliability: late, overdue and rejected deliveries."),
    Tool(get_batch_traceability, BatchParams, "Full traceability of one batch back to its raw material lots."),
    Tool(get_product_development, NoParams, "Products in development and formulations not approved yet."),
    Tool(get_stock_forecast, ForecastParams, "Forecast: raw materials that will run out, when, and what to order."),
    Tool(get_agent_proposals, NoParams, "Proposals prepared by the automation agents and waiting for a decision."),
    Tool(simulate_recall, RecallParams, "Recall simulation: batches, units and clients concerned by one raw material lot."),
    Tool(generate_executive_report, PeriodParams, "Executive report of the whole operation: main risks, causes and recommended actions."),
)}


def execute(db: Session, name: str, arguments: dict, lang: Lang) -> ToolResult:
    """Single entry point: unknown tools and invalid parameters never reach the database."""
    if name not in TOOLS:
        raise NotFound(f"Unknown tool: {name}")
    tool = TOOLS[name]
    result = tool.run(db, tool.params.model_validate({k: v for k, v in arguments.items() if v not in (None, "")}), lang)
    if lang == "fr":  # test and step names are stored in English
        result.rows = [{k: WORDS.get(v, v) if isinstance(v, str) else v for k, v in row.items()} for row in result.rows]
    return result


__all__ = ["TOOLS", "ToolResult", "execute"]
