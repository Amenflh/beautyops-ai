from datetime import timedelta

from sqlalchemy.orm import Session

from app.core.db import today, utcnow
from app.core.enums import ActionStatus, BatchStatus, InspectionStatus, NCStatus, Severity
from app.core.errors import NotFound, RuleViolation
from app.models import CorrectiveAction, NonConformity, QualityInspection, User
from app.repositories.base import PageParams
from app.repositories.production import BatchRepository
from app.repositories.quality import InspectionRepository, NonConformityRepository
from app.schemas.quality import ActionCreate, InspectionCreate, InspectionValidate, NonConformityCreate, NonConformityUpdate
from app.services import activity

DECIDED = (InspectionStatus.PASSED, InspectionStatus.FAILED)


def in_range(value: float, low: float | None, high: float | None) -> bool:
    return (low is None or value >= low) and (high is None or value <= high)


def inspection_out(i: QualityInspection) -> dict:
    fields = ("id", "reference", "test_category", "test_name", "unit", "expected_min", "expected_max", "measured_value",
              "status", "comments", "inspector", "inspected_at", "validated_by", "validated_at")
    return {
        **{f: getattr(i, f) for f in fields},
        "batch": {"id": i.batch.id, "batch_number": i.batch.batch_number, "product_name": i.batch.order.product.name},
    }


def nc_out(n: NonConformity) -> dict:
    fields = ("id", "reference", "inspection_id", "category", "severity", "status", "description", "resolution",
              "detected_at", "resolved_at", "reported_by", "actions")
    return {
        **{f: getattr(n, f) for f in fields},
        "inspection_reference": n.inspection.reference if n.inspection else None,
        "batch": {"id": n.batch.id, "batch_number": n.batch.batch_number, "product_name": n.batch.order.product.name},
    }


class QualityService:
    def __init__(self, db: Session):
        self.db = db
        self.inspections = InspectionRepository(db)
        self.ncs = NonConformityRepository(db)

    def list_inspections(self, params: PageParams, **filters):
        rows, total = self.inspections.search(params, **filters)
        return [inspection_out(i) for i in rows], total

    def list_non_conformities(self, params: PageParams, **filters):
        rows, total = self.ncs.search(params, **filters)
        return [nc_out(n) for n in rows], total

    def get_inspection(self, inspection_id: int) -> dict:
        return inspection_out(self.inspections.get(inspection_id))

    def get_non_conformity(self, nc_id: int) -> dict:
        return nc_out(self.ncs.get(nc_id))

    def create_inspection(self, data: InspectionCreate, user: User) -> dict:
        batch = BatchRepository(self.db).get(data.batch_id)
        if batch.status in (BatchStatus.DRAFT, BatchStatus.PLANNED):
            raise RuleViolation("Production has not started: there is nothing to inspect yet.")
        inspection = self.inspections.add(
            QualityInspection(
                **data.model_dump(), reference=self.inspections.next_number(QualityInspection.reference, f"QC-{today():%Y}-", 4),
                status=InspectionStatus.PENDING, inspector_id=user.id, inspected_at=utcnow(),
            )
        )
        activity.log(
            self.db, user, "inspection_created", "batch", batch.id,
            f"Created inspection {inspection.reference} ({inspection.test_name}) on {batch.batch_number}",
        )
        self.db.commit()
        return inspection_out(inspection)

    def validate_inspection(self, inspection_id: int, data: InspectionValidate, user: User) -> dict:
        inspection = self.inspections.get(inspection_id, lock=True)
        if inspection.status in DECIDED:
            raise RuleViolation("This inspection already has a final result.")
        value = data.measured_value if data.measured_value is not None else inspection.measured_value
        has_limits = inspection.expected_min is not None or inspection.expected_max is not None
        if has_limits and data.decision in DECIDED:
            if value is None:
                raise RuleViolation("Enter the measured value before deciding.")
            conforms = in_range(value, inspection.expected_min, inspection.expected_max)
            if conforms != (data.decision == InspectionStatus.PASSED):
                raise RuleViolation(
                    f"{value:g} is {'inside' if conforms else 'outside'} the expected range: "
                    f"the result cannot be '{data.decision.value}'. Use 'requires review' if you disagree with the range."
                )
        inspection.measured_value = value
        inspection.status = data.decision
        inspection.comments = data.comments or inspection.comments
        inspection.validated_by_id, inspection.validated_at = user.id, utcnow()
        activity.log(
            self.db, user, "inspection_validated", "batch", inspection.batch_id,
            f"Inspection {inspection.reference} ({inspection.test_name}): {data.decision.value.replace('_', ' ')}",
        )
        self.db.commit()
        self.db.refresh(inspection)
        return inspection_out(inspection)

    def create_non_conformity(self, data: NonConformityCreate, user: User) -> dict:
        batch = BatchRepository(self.db).get(data.batch_id)
        if data.inspection_id and self.inspections.get(data.inspection_id).batch_id != batch.id:
            raise RuleViolation("The inspection belongs to another batch.")
        nc = self.ncs.add(
            NonConformity(
                **data.model_dump(), reference=self.ncs.next_number(NonConformity.reference, f"NC-{today():%Y}-"),
                status=NCStatus.OPEN, reported_by_id=user.id, detected_at=utcnow(),
            )
        )
        activity.log(
            self.db, user, "nc_created", "batch", batch.id, f"Recorded {data.severity.value} non-conformity {nc.reference} on {batch.batch_number}"
        )
        self.db.commit()
        return nc_out(self.ncs.full(nc.id))

    def update_non_conformity(self, nc_id: int, data: NonConformityUpdate, user: User) -> dict:
        nc = self.ncs.full(nc_id)
        if data.status == NCStatus.RESOLVED and any(a.status != ActionStatus.DONE for a in nc.actions):
            raise RuleViolation("Finish the corrective actions before closing the non-conformity.")
        nc.status = data.status
        nc.resolution = data.resolution or nc.resolution
        nc.resolved_at = utcnow() if data.status == NCStatus.RESOLVED else None
        activity.log(self.db, user, "nc_updated", "batch", nc.batch_id, f"Non-conformity {nc.reference} set to {data.status.value}")
        self.db.commit()
        return nc_out(self.ncs.full(nc_id))

    def add_action(self, nc_id: int, data: ActionCreate, user: User) -> dict:
        nc = self.ncs.full(nc_id)
        if nc.status == NCStatus.RESOLVED:
            raise RuleViolation("This non-conformity is resolved.")
        if data.owner_id and self.db.get(User, data.owner_id) is None:
            raise NotFound("The owner was not found.")
        self.db.add(
            CorrectiveAction(
                non_conformity_id=nc.id, description=data.description, due_date=data.due_date,
                owner_id=data.owner_id or user.id, status=ActionStatus.OPEN,
            )
        )
        nc.status = NCStatus.INVESTIGATING
        activity.log(self.db, user, "action_created", "batch", nc.batch_id, f"Corrective action added to {nc.reference}")
        self.db.commit()
        return nc_out(self.ncs.full(nc_id))

    def update_action(self, action_id: int, status: ActionStatus, user: User) -> dict:
        action = self.db.get(CorrectiveAction, action_id)
        if action is None:
            raise NotFound("The corrective action was not found.")
        action.status = status
        action.completed_at = utcnow() if status == ActionStatus.DONE else None
        nc = action.non_conformity
        activity.log(self.db, user, "action_updated", "batch", nc.batch_id, f"Corrective action on {nc.reference}: {status.value.replace('_', ' ')}")
        self.db.commit()
        return nc_out(self.ncs.full(nc.id))

    def kpis(self, days: int = 90) -> dict:
        since = utcnow() - timedelta(days=days)
        rows = self.inspections.between(since, utcnow())
        decided = [i for i in rows if i.status in DECIDED]
        passed = sum(i.status == InspectionStatus.PASSED for i in decided)
        ncs = self.ncs.between(utcnow() - timedelta(days=730), utcnow())
        unresolved = [n for n in ncs if n.status != NCStatus.RESOLVED]
        closed = [(n.resolved_at - n.detected_at).total_seconds() / 86400 for n in ncs if n.resolved_at and n.detected_at >= since]
        return {
            "pending": self.inspections.search(PageParams(size=1), status=InspectionStatus.PENDING)[1],
            "requires_review": self.inspections.search(PageParams(size=1), status=InspectionStatus.REQUIRES_REVIEW)[1],
            "pass_rate": round(100 * passed / len(decided), 1) if decided else None,
            "decided": len(decided),
            "open_non_conformities": len(unresolved),
            "critical_open": sum(n.severity == Severity.CRITICAL for n in unresolved),
            "overdue_actions": sum(a.status != ActionStatus.DONE and a.due_date < today() for n in unresolved for a in n.actions),
            "average_resolution_days": round(sum(closed) / len(closed), 1) if closed else None,
        }
