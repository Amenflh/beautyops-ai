from enum import StrEnum


class RoleName(StrEnum):
    ADMIN = "admin"
    MANAGER = "manager"


class LotStatus(StrEnum):
    EXPECTED = "expected"  # ordered, not delivered yet
    RELEASED = "released"
    QUARANTINE = "quarantine"
    REJECTED = "rejected"


class MovementType(StrEnum):
    RECEIPT = "receipt"
    CONSUMPTION = "consumption"
    ADJUSTMENT = "adjustment"
    SCRAP = "scrap"


class ProductCategory(StrEnum):
    SKINCARE = "skincare"
    HAIRCARE = "haircare"
    DERMOCOSMETICS = "dermocosmetics"


class ProductStatus(StrEnum):
    ACTIVE = "active"
    DEVELOPMENT = "development"
    DISCONTINUED = "discontinued"


class DevelopmentStage(StrEnum):
    BRIEF = "brief"
    FORMULATION = "formulation"
    STABILITY = "stability"
    SCALE_UP = "scale_up"
    LAUNCHED = "launched"


class FormulationStatus(StrEnum):
    DRAFT = "draft"
    IN_REVIEW = "in_review"
    APPROVED = "approved"
    ARCHIVED = "archived"


class BatchStatus(StrEnum):
    DRAFT = "draft"
    PLANNED = "planned"
    IN_PROGRESS = "in_progress"
    QUALITY_CHECK = "quality_check"
    COMPLETED = "completed"
    BLOCKED = "blocked"


class DelayCause(StrEnum):
    MATERIAL_SHORTAGE = "material_shortage"
    QUALITY_DEVIATION = "quality_deviation"
    EQUIPMENT = "equipment"
    PLANNING = "planning"


class StepStatus(StrEnum):
    PENDING = "pending"
    IN_PROGRESS = "in_progress"
    DONE = "done"
    BLOCKED = "blocked"


class InspectionStatus(StrEnum):
    PENDING = "pending"
    PASSED = "passed"
    FAILED = "failed"
    REQUIRES_REVIEW = "requires_review"


class TestCategory(StrEnum):
    __test__ = False  # not a pytest class

    PHYSICOCHEMICAL = "physicochemical"
    MICROBIOLOGY = "microbiology"
    ORGANOLEPTIC = "organoleptic"
    PACKAGING = "packaging"
    STABILITY = "stability"


class NCCategory(StrEnum):
    OUT_OF_SPEC = "out_of_spec"
    CONTAMINATION = "contamination"
    PACKAGING = "packaging"
    DOCUMENTATION = "documentation"
    RAW_MATERIAL = "raw_material"
    PROCESS = "process"


class Severity(StrEnum):
    MINOR = "minor"
    MAJOR = "major"
    CRITICAL = "critical"


class NCStatus(StrEnum):
    OPEN = "open"
    INVESTIGATING = "investigating"
    RESOLVED = "resolved"


class ActionStatus(StrEnum):
    OPEN = "open"
    IN_PROGRESS = "in_progress"
    DONE = "done"


class ProposalStatus(StrEnum):
    PENDING = "pending"
    APPROVED = "approved"
    REJECTED = "rejected"
    OUTDATED = "outdated"  # the situation changed before anyone decided


class SyncStatus(StrEnum):
    SUCCESS = "success"
    PARTIAL = "partial"
    FAILED = "failed"
