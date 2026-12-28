from typing import Annotated, Any

from fastapi import APIRouter, Query

from app.api.deps import AdminUser, CurrentUser, Db
from app.core.config import get_settings
from app.schemas.automation import AgentSettingIn, RejectIn, RunIn
from app.services.automation import AutomationService, tick
from app.services.forecast import ForecastService

router = APIRouter()
forecast, automation = APIRouter(tags=["Forecast"]), APIRouter(prefix="/automation", tags=["Automation"])


@forecast.get("/forecast")
def forecast_overview(
    db: Db, _: CurrentUser, days: Annotated[int, Query(ge=14, le=90)] = 30,
    demand: Annotated[int, Query(ge=50, le=200, description="Percentage of the usual pace")] = 100,
    delay: Annotated[int, Query(ge=0, le=45, description="Days added to every expected delivery")] = 7,
) -> dict[str, Any]:
    """Volume, stock and end dates calculated from the records. Nothing is stored."""
    return ForecastService(db).overview(days, demand, delay)


@automation.get("")
def automation_overview(db: Db, _: CurrentUser) -> dict[str, Any]:
    if get_settings().public_demo:
        tick()  # an online server sleeps between visits: the agents that are due run now
    return AutomationService(db).overview()


@automation.get("/pending")
def pending_proposals(db: Db, _: CurrentUser) -> dict[str, int]:
    return {"pending": AutomationService(db).pending_count()}


@automation.post("/run")
def run_agent(data: RunIn, db: Db, user: CurrentUser) -> dict[str, Any]:
    """The agent reads the records and prepares proposals. It changes nothing else."""
    service = AutomationService(db)
    return service.run_out(service.run(data.agent, user))


@automation.post("/proposals/{proposal_id}/approve")
def approve_proposal(proposal_id: int, db: Db, user: CurrentUser) -> dict[str, Any]:
    """Applies the change through the business services, under the name of the person who approves."""
    return AutomationService(db).approve(proposal_id, user)


@automation.post("/proposals/{proposal_id}/reject")
def reject_proposal(proposal_id: int, data: RejectIn, db: Db, user: CurrentUser) -> dict[str, Any]:
    return AutomationService(db).reject(proposal_id, data.note, user)


@automation.put("/agents/{key}")
def configure_agent(key: str, data: AgentSettingIn, db: Db, _: AdminUser) -> dict[str, Any]:
    return AutomationService(db).configure(key, data.enabled, data.interval_minutes)


for part in (forecast, automation):
    router.include_router(part)
