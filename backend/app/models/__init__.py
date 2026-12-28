from app.core.db import Base
from app.models.automation import AgentProposal, AgentRun, AgentSetting
from app.models.identity import Role, User
from app.models.inventory import MaterialLot, RawMaterial, StockMovement, Supplier
from app.models.product import Formulation, FormulationIngredient, Product
from app.models.production import BatchMaterial, ProductionBatch, ProductionOrder, ProductionStep
from app.models.quality import CorrectiveAction, Document, NonConformity, QualityInspection
from app.models.system import ActivityLog, AIConversation, AIMessage, OdooSettings, OdooSyncLog

__all__ = [
    "AIConversation", "AIMessage", "ActivityLog", "AgentProposal", "AgentRun", "AgentSetting", "Base", "BatchMaterial", "CorrectiveAction", "Document",
    "Formulation", "FormulationIngredient", "MaterialLot", "NonConformity", "OdooSettings", "OdooSyncLog",
    "Product", "ProductionBatch", "ProductionOrder", "ProductionStep", "QualityInspection", "RawMaterial",
    "Role", "StockMovement", "Supplier", "User",
]
