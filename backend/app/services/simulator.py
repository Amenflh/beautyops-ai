"""Demo tool: plays the next event of a factory shift through the normal business services."""
import random

from sqlalchemy.orm import Session

from app.core.db import today
from app.core.i18n import tr
from app.core.enums import BatchStatus, InspectionStatus, NCStatus
from app.models import User
from app.schemas.production import BatchTransition
from app.schemas.quality import InspectionValidate
from app.services.production import ProductionService
from app.services.quality import QualityService

S = BatchStatus


def next_event(db: Session, user: User) -> dict:
    production, quality = ProductionService(db), QualityService(db)
    options = []

    for batch in production.batches.with_status(S.IN_PROGRESS):
        step = next((s.name for s in batch.steps if s.status == "in_progress"), "")
        options.append((3, batch, f"{batch.batch_number}: {step.lower()} completed", lambda b=batch: production.advance_step(b.id, user)))
    for batch in production.batches.with_status(S.QUALITY_CHECK):
        inspections = quality.inspections.for_batch(batch.id)
        waiting = [i for i in inspections if i.status == InspectionStatus.PENDING]
        unresolved = [n for n in quality.ncs.for_batch(batch.id) if n.status != NCStatus.RESOLVED]
        if waiting:
            item = waiting[0]
            value = None
            if item.expected_min is not None and item.expected_max is not None:
                span = item.expected_max - item.expected_min
                value = round(item.expected_min + span * random.uniform(0.25, 0.75), 2 if item.expected_max < 20 else 0)
            data = InspectionValidate(decision=InspectionStatus.PASSED, measured_value=value, comments="Simulated measure (demo).")
            options.append((3, batch, f"{batch.batch_number}: {item.test_name.lower()} passed", lambda i=item, d=data: quality.validate_inspection(i.id, d, user)))
        elif inspections and not unresolved and all(i.status == InspectionStatus.PASSED for i in inspections):
            done = BatchTransition(status=S.COMPLETED, actual_quantity=round(batch.planned_quantity * random.uniform(0.96, 0.995)))
            options.append((5, batch, f"{batch.batch_number} released", lambda b=batch, d=done: production.transition(b.id, d, user)))
    if len(production.batches.with_status(S.IN_PROGRESS)) < 3:
        for batch in production.batches.with_status(S.PLANNED):
            if (batch.planned_start - today()).days <= 14 and not production.material_shortages(production._full(batch.id)):
                options.append((2, batch, f"{batch.batch_number} started, materials issued", lambda b=batch: production.transition(b.id, BatchTransition(status=S.IN_PROGRESS), user)))
    if not options:
        return {"message": tr("Nothing left to simulate. Plan a new batch or reset the demo data."), "batch_id": None}
    _, batch, message, run = random.choices(options, weights=[o[0] for o in options])[0]
    run()
    return {"message": tr(message), "batch_id": batch.id}
