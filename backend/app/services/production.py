from collections import defaultdict
from datetime import UTC, date, datetime, time

from sqlalchemy import select
from sqlalchemy.orm import Session

from app.core.db import today, utcnow
from app.core.enums import BatchStatus, FormulationStatus, InspectionStatus, NCStatus, StepStatus
from app.core.errors import NotFound, RuleViolation
from app.models import (
    BatchMaterial, Formulation, ProductionBatch, ProductionOrder, ProductionStep, QualityInspection, User,
)
from app.repositories.base import PageParams
from app.repositories.inventory import LotRepository
from app.repositories.production import BatchRepository, FormulationRepository, ProductRepository
from app.repositories.quality import DocumentRepository, InspectionRepository, NonConformityRepository
from app.schemas.production import BatchCreate, BatchTransition
from app.services import activity
from app.services.inventory import InventoryService
from app.services.quality import inspection_out, nc_out

STEPS = (
    "Weighing and dispensing", "Phase heating and mixing", "Emulsification", "Cooling and actives addition", "Filling and packaging",
)
S = BatchStatus
ALLOWED = {
    S.DRAFT: [S.PLANNED],
    S.PLANNED: [S.IN_PROGRESS, S.BLOCKED],
    S.IN_PROGRESS: [S.QUALITY_CHECK, S.BLOCKED],
    S.QUALITY_CHECK: [S.COMPLETED, S.BLOCKED],
    S.COMPLETED: [],
}


def progress_of(batch: ProductionBatch) -> int:
    if batch.status == S.COMPLETED:
        return 100
    done = sum(s.status == StepStatus.DONE for s in batch.steps)
    return round(90 * done / len(batch.steps)) if batch.steps else 0


def days_late(batch: ProductionBatch) -> int:
    end = batch.completed_at.date() if batch.completed_at else today()
    return max((end - batch.planned_end).days, 0)


def batch_out(b: ProductionBatch) -> dict:
    fields = ("id", "batch_number", "status", "planned_quantity", "actual_quantity", "planned_start", "planned_end", "started_at",
              "completed_at", "production_line", "operator", "delay_cause", "block_reason", "blocked_at")
    return {
        **{f: getattr(b, f) for f in fields},
        "order_number": b.order.order_number, "product": b.order.product,
        "progress": progress_of(b), "days_late": days_late(b),
        "current_step": next((s.name for s in b.steps if s.status in (StepStatus.IN_PROGRESS, StepStatus.BLOCKED)), None),
        "steps_done": sum(s.status == StepStatus.DONE for s in b.steps),
    }


def planned_materials(formulation: Formulation, units: int, unit_size_g: float) -> list[BatchMaterial]:
    total_kg = units * unit_size_g / 1000
    return [
        BatchMaterial(material_id=i.material_id, quantity_planned=round(total_kg * i.percentage / 100, 3))
        for i in formulation.ingredients
        if not i.material.is_utility
    ]


class ProductionService:
    def __init__(self, db: Session):
        self.db = db
        self.batches = BatchRepository(db)
        self.inspections = InspectionRepository(db)
        self.ncs = NonConformityRepository(db)
        self.inventory = InventoryService(db)

    # ---- reads ----
    def list_batches(self, params: PageParams, **filters):
        rows, total = self.batches.search(params, **filters)
        return [batch_out(b) for b in rows], total

    def _full(self, batch_id: int) -> ProductionBatch:
        batch = self.batches.full(id_=batch_id)
        if batch is None:
            raise NotFound(f"Production batch {batch_id} was not found.")
        return batch

    @staticmethod
    def transitions(batch: ProductionBatch) -> list[BatchStatus]:
        return [ProductionService.resume_status(batch)] if batch.status == S.BLOCKED else ALLOWED[batch.status]

    @staticmethod
    def resume_status(batch: ProductionBatch) -> BatchStatus:
        """Where a blocked batch goes when it is released."""
        if batch.started_at is None:
            return S.PLANNED
        return S.QUALITY_CHECK if all(s.status == StepStatus.DONE for s in batch.steps) else S.IN_PROGRESS

    def material_shortages(self, batch: ProductionBatch) -> list[dict]:
        if batch.started_at or batch.status == S.COMPLETED:
            return []
        return self.inventory.shortages({m.material_id: m.quantity_planned for m in batch.materials})

    def detail(self, batch_id: int) -> dict:
        batch = self._full(batch_id)
        return {
            **batch_out(batch),
            "formulation_version": batch.order.formulation.version, "due_date": batch.order.due_date,
            "materials": sorted(batch.materials, key=lambda m: -m.quantity_planned), "steps": batch.steps,
            "inspections": [inspection_out(i) for i in self.inspections.for_batch(batch_id)],
            "non_conformities": [nc_out(n) for n in self.ncs.for_batch(batch_id)],
            "documents": DocumentRepository(self.db).for_parent(batch_id=batch_id),
            "activity": activity.recent(self.db, 30, "batch", batch_id),
            "shortages": self.material_shortages(batch),
            "allowed_transitions": self.transitions(batch),
        }

    def traceability(self, *, batch_id: int | None = None, number: str | None = None) -> dict:
        """Finished batch back to every raw material lot, with a dated history."""
        batch = self.batches.full(id_=batch_id, number=number)
        if batch is None:
            raise NotFound(f"Batch {number or batch_id} was not found.")
        lots_repo = LotRepository(self.db)
        lots, events = [], []

        def event(at, kind, title, detail="", tone="neutral"):
            if at is None:
                return
            if not isinstance(at, datetime):
                at = datetime.combine(at, time(8), UTC)
            events.append({"at": at, "kind": kind, "title": title, "detail": detail, "tone": tone})

        for m in sorted(batch.materials, key=lambda m: -m.quantity_consumed):
            if m.lot is None or m.quantity_consumed <= 0:
                continue
            others = [b.batch_number for b, _ in lots_repo.batches_using(m.lot_id) if b.id != batch.id]
            lots.append({
                "lot_id": m.lot.id, "lot_number": m.lot.lot_number, "lot_status": m.lot.status.value, "material_id": m.material_id,
                "material_name": m.material.name, "inci_name": m.material.inci_name, "sku": m.material.sku, "unit": m.material.unit,
                "quantity_consumed": m.quantity_consumed, "supplier": m.lot.supplier.name if m.lot.supplier else None,
                "received_date": m.lot.received_date, "expiry_date": m.lot.expiry_date,
                "certificate_ref": m.lot.certificate_ref, "other_batches": others,
            })
            event(m.lot.received_date, "material", f"Lot {m.lot.lot_number} received",
                  f"{m.material.name}, {m.lot.supplier.name if m.lot.supplier else 'unknown supplier'}")
        event(batch.created_at, "plan", f"Order {batch.order.order_number} created",
              f"{batch.planned_quantity:,} units, formulation v{batch.order.formulation.version}")
        event(batch.started_at, "production", "Production started", f"{len(lots)} raw material lots issued")
        for s in batch.steps:
            event(s.completed_at, "production", s.name, s.operator.full_name if s.operator else "")
        for i in self.inspections.for_batch(batch.id):
            tone = {"passed": "good", "failed": "bad"}.get(i.status.value, "warn")
            value = f"{i.measured_value:g} {i.unit}".strip() if i.measured_value is not None else "no measure yet"
            event(i.validated_at or i.inspected_at, "quality", f"{i.test_name}: {i.status.value.replace('_', ' ')}", f"{i.reference}, {value}", tone)
        for n in self.ncs.for_batch(batch.id):
            event(n.detected_at, "issue", f"Non-conformity {n.reference}", n.description, "bad")
            event(n.resolved_at, "issue", f"{n.reference} resolved", n.resolution, "good")
        if batch.status == S.BLOCKED:
            event(batch.blocked_at, "issue", "Batch blocked", batch.block_reason, "bad")
        event(batch.completed_at, "release", "Batch released", f"{batch.actual_quantity or 0:,} units", "good")
        return {
            "batch_id": batch.id, "batch_number": batch.batch_number, "status": batch.status,
            "product_name": batch.order.product.name, "product_reference": batch.order.product.reference,
            "client_brand": batch.order.product.client_brand, "formulation_version": batch.order.formulation.version,
            "order_number": batch.order.order_number,
            "complete": bool(batch.materials) and all(m.lot_id for m in batch.materials),
            "lots": lots, "events": sorted(events, key=lambda e: e["at"]),
        }

    # ---- writes ----
    def create(self, data: BatchCreate, user: User) -> dict:
        product = ProductRepository(self.db).get(data.product_id)
        approved = next((f for f in product.formulations if f.status == FormulationStatus.APPROVED), None)
        if approved is None:
            raise RuleViolation(f"{product.name} has no approved formulation. Approve one before planning production.")
        formulation = FormulationRepository(self.db).full(approved.id)
        year = f"{today():%Y}"
        order = ProductionOrder(
            order_number=self.batches.next_number(ProductionOrder.order_number, f"PO-{year}-"), product_id=product.id,
            formulation_id=formulation.id, quantity=data.planned_quantity, due_date=data.planned_end, created_by_id=user.id,
        )
        batch = ProductionBatch(
            order=order, batch_number=self.batches.next_number(ProductionBatch.batch_number, f"LOT-{year}-"), status=S.DRAFT,
            planned_quantity=data.planned_quantity, planned_start=data.planned_start, planned_end=data.planned_end,
            production_line=data.production_line, operator_id=user.id,
            materials=planned_materials(formulation, data.planned_quantity, product.unit_size_g),
            steps=[ProductionStep(sequence=n, name=name, status=StepStatus.PENDING) for n, name in enumerate(STEPS, 1)],
        )
        self.batches.add(batch)
        activity.log(self.db, user, "created", "batch", batch.id, f"Created batch {batch.batch_number} for {product.name}")
        self.db.commit()
        return self.detail(batch.id)

    def transition(self, batch_id: int, data: BatchTransition, user: User) -> dict:
        self.batches.get(batch_id, lock=True)
        batch = self._full(batch_id)
        if data.status not in self.transitions(batch):
            raise RuleViolation(f"A {batch.status.value.replace('_', ' ')} batch cannot move to {data.status.value.replace('_', ' ')}.")
        was_blocked = batch.status == S.BLOCKED
        if was_blocked:
            self._release(batch)
        elif data.status == S.IN_PROGRESS:
            self._start(batch, user)
        elif data.status == S.QUALITY_CHECK:
            self._to_quality(batch, user)
        elif data.status == S.COMPLETED:
            self._complete(batch, data.actual_quantity)
        elif data.status == S.BLOCKED:
            batch.block_reason, batch.delay_cause, batch.blocked_at = data.reason, data.delay_cause, utcnow()
            for step in batch.steps:
                if step.status == StepStatus.IN_PROGRESS:
                    step.status = StepStatus.BLOCKED
        batch.status = data.status
        label = "released, now" if was_blocked else "moved to"
        activity.log(self.db, user, "status_changed", "batch", batch.id, f"Batch {batch.batch_number} {label} {data.status.value.replace('_', ' ')}")
        self.db.commit()
        return self.detail(batch_id)

    def reschedule(self, batch_id: int, start: date, end: date, user: User) -> dict:
        """New planned dates for a batch that has not started."""
        batch = self.batches.get(batch_id, lock=True)
        if batch.status not in (S.DRAFT, S.PLANNED):
            raise RuleViolation("Only a batch that has not started can be rescheduled.")
        if end < start:
            raise RuleViolation("The end date must be after the start date")
        batch.planned_start, batch.planned_end = start, end
        activity.log(self.db, user, "rescheduled", "batch", batch.id, f"Batch {batch.batch_number} rescheduled: starts on {start:%d/%m/%Y}")
        self.db.commit()
        return self.detail(batch_id)

    def _release(self, batch: ProductionBatch) -> None:
        if batch.started_at is None:
            if missing := self.material_shortages(batch):
                raise RuleViolation("Still short of " + self._list(missing) + ". Receive stock first.")
        elif any(n.status != NCStatus.RESOLVED for n in self.ncs.for_batch(batch.id)):
            raise RuleViolation("Resolve the open non-conformities before releasing this batch.")
        batch.block_reason, batch.blocked_at = "", None  # delay_cause stays: it feeds the delay analysis
        for step in batch.steps:
            if step.status == StepStatus.BLOCKED:
                step.status = StepStatus.IN_PROGRESS

    @staticmethod
    def _list(missing: list[dict]) -> str:
        return ", ".join(f"{m['name']} (needs {m['needed']:g} {m['unit']}, {m['available']:g} usable)" for m in missing)

    def _start(self, batch: ProductionBatch, user: User | None) -> None:
        if missing := self.material_shortages(batch):
            raise RuleViolation("Not enough usable stock: " + self._list(missing) + ".")
        plans = list(batch.materials)
        batch.materials.clear()
        self.db.flush()
        for plan in plans:
            for lot, taken in self.inventory.consume_fefo(plan.material_id, plan.quantity_planned, user, batch.id, f"Issued to {batch.batch_number}"):
                batch.materials.append(
                    BatchMaterial(material_id=plan.material_id, lot_id=lot.id, quantity_planned=taken, quantity_consumed=taken)
                )
        batch.started_at = utcnow()
        batch.steps[0].status, batch.steps[0].started_at = StepStatus.IN_PROGRESS, utcnow()

    def advance_step(self, batch_id: int, user: User | None) -> dict:
        """Completes the current step and starts the next one. The last step sends the batch to quality."""
        self.batches.get(batch_id, lock=True)
        batch = self._full(batch_id)
        if batch.status != S.IN_PROGRESS:
            raise RuleViolation("Only a batch in progress has a step to complete.")
        current = next(s for s in batch.steps if s.status == StepStatus.IN_PROGRESS)
        current.status, current.completed_at = StepStatus.DONE, utcnow()
        current.operator_id = user.id if user else batch.operator_id
        activity.log(self.db, user, "step_completed", "batch", batch.id, f"{batch.batch_number}: {current.name} completed")
        following = next((s for s in batch.steps if s.status == StepStatus.PENDING), None)
        if following:
            following.status, following.started_at = StepStatus.IN_PROGRESS, utcnow()
        else:
            self._to_quality(batch, user)
            batch.status = S.QUALITY_CHECK
            activity.log(self.db, user, "status_changed", "batch", batch.id, f"Batch {batch.batch_number} moved to quality check")
        self.db.commit()
        return self.detail(batch_id)

    def _to_quality(self, batch: ProductionBatch, user: User | None) -> None:
        if any(s.status in (StepStatus.PENDING, StepStatus.BLOCKED) for s in batch.steps):
            raise RuleViolation("Finish the production steps first.")
        for s in batch.steps:
            if s.status == StepStatus.IN_PROGRESS:
                s.status, s.completed_at = StepStatus.DONE, utcnow()
        # Same tests and user-defined limits as the product's previous batch. Nothing is invented.
        previous = self.db.scalars(
            select(QualityInspection).join(QualityInspection.batch).join(ProductionBatch.order)
            .where(ProductionOrder.product_id == batch.order.product_id, ProductionBatch.id != batch.id)
            .order_by(QualityInspection.inspected_at.desc()).limit(40)
        )
        plan: dict[str, QualityInspection] = {}
        for old in previous:
            plan.setdefault(old.test_name, old)
        for old in plan.values():
            self.inspections.add(QualityInspection(
                reference=self.inspections.next_number(QualityInspection.reference, f"QC-{today():%Y}-", 4), batch_id=batch.id,
                test_category=old.test_category, test_name=old.test_name, unit=old.unit, expected_min=old.expected_min,
                expected_max=old.expected_max, status=InspectionStatus.PENDING, inspected_at=utcnow(),
                inspector_id=old.inspector_id, comments=f"Limits copied from {old.reference}.",
            ))

    def _complete(self, batch: ProductionBatch, actual_quantity: int | None) -> None:
        inspections = self.inspections.for_batch(batch.id)
        ncs = self.ncs.for_batch(batch.id)
        if not inspections:
            raise RuleViolation("Record at least one quality inspection before release.")
        waiting = [i.reference for i in inspections if i.status in (InspectionStatus.PENDING, InspectionStatus.REQUIRES_REVIEW)]
        if waiting:
            raise RuleViolation(f"Inspections still open: {', '.join(waiting)}.")
        if any(n.status != NCStatus.RESOLVED for n in ncs):
            raise RuleViolation("A non-conformity is still open on this batch.")
        covered = {n.inspection_id for n in ncs}
        if failed := [i.reference for i in inspections if i.status == InspectionStatus.FAILED and i.id not in covered]:
            raise RuleViolation(f"Failed inspections need a resolved non-conformity: {', '.join(failed)}.")
        if not actual_quantity:
            raise RuleViolation("Enter the quantity produced.")
        batch.actual_quantity, batch.completed_at = actual_quantity, utcnow()

    def needs_of_waiting_batches(self) -> dict[int, list[tuple[ProductionBatch, float]]]:
        """material id -> batches not started yet that need it."""
        needs: dict[int, list] = defaultdict(list)
        for b in self.batches.with_status(S.DRAFT, S.PLANNED, S.BLOCKED):
            if b.started_at is None:
                for m in b.materials:
                    needs[m.material_id].append((b, m.quantity_planned))
        return needs
