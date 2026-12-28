import json
import logging
from secrets import compare_digest
from typing import Annotated, Any, Literal

from fastapi import APIRouter, BackgroundTasks, Header, HTTPException, Response
from fastapi.responses import StreamingResponse

from app.agents.copilot import SUGGESTIONS, resolve_provider
from app.agents.copilot import RULED_ONLY
from app.agents.tools import TOOLS
from app.api.deps import AdminUser, CurrentUser, Db, PeriodDep
from app.core.config import get_settings
from app.schemas.common import ActivityOut
from app.schemas.production import BatchOut
from app.schemas.system import ChatIn, ConnectionTestOut, ConversationDetail, ConversationOut, OdooSettingsOut, OdooSettingsUpdate, SyncLogOut, SyncRunOut
from app.services import activity, dashboard, simulator
from app.services import demo as demo_data
from app.services.ai import AIService
from app.services.analytics import AnalyticsService
from app.services.odoo import OdooService
from app.services.recall import RecallService

router = APIRouter()
dash, analytics, ai, odoo, demo = (APIRouter(tags=[t]) for t in ("Dashboard", "Analytics", "AI Copilot", "Odoo", "Demo tools"))


@dash.get("/dashboard/overview")
def dashboard_overview(db: Db, _: CurrentUser, period: PeriodDep) -> dict[str, Any]:
    result = dashboard.overview(db, period.start, period.end, period.category)
    result["activities"] = [ActivityOut.model_validate(a) for a in result["activities"]]
    result["deadlines"] = [BatchOut.model_validate(b) for b in result["deadlines"]]
    return result


@dash.get("/search")
def global_search(q: str, db: Db, _: CurrentUser) -> list[dict[str, str]]:
    return dashboard.search(db, q) if len(q.strip()) >= 2 else []


@dash.get("/activity")
def recent_activity(db: Db, _: CurrentUser, limit: int = 30) -> list[ActivityOut]:
    return activity.recent(db, max(1, min(limit, 100)))


@analytics.get("/analytics/overview")
def analytics_overview(db: Db, _: CurrentUser, period: PeriodDep) -> dict[str, Any]:
    return AnalyticsService(db).overview(period.start, period.end, period.category)


@analytics.get("/analytics/export")
def export_csv(dataset: Literal["production", "consumption", "quality", "suppliers"], db: Db, _: CurrentUser, period: PeriodDep) -> Response:
    name = f"beautyops-{dataset}-{period.start}-{period.end}.csv"
    text = "\ufeff" + AnalyticsService(db).export(dataset, period.start, period.end)  # BOM: Excel reads accents correctly
    return Response(text, media_type="text/csv; charset=utf-8", headers={"Content-Disposition": f'attachment; filename="{name}"'})


@ai.get("/ai/status")
def ai_status(db: Db, _: CurrentUser, background: BackgroundTasks) -> dict[str, Any]:
    if provider := resolve_provider():
        background.add_task(provider.warm_up, [t.schema() for name, t in TOOLS.items() if name not in RULED_ONLY])
    lot = RecallService(db).example()
    recall = {"en": f"If raw material lot {lot} is contaminated, what must be recalled?", "fr": f"Si le lot de matière {lot} est contaminé, que faut-il rappeler ?"} if lot else {}
    return {"provider": provider.name if provider else "demo", "model": provider.model if provider else None, "configured_model": get_settings().ollama_model,
            "suggestions": {lang: [*questions, recall[lang]] if recall else questions for lang, questions in SUGGESTIONS.items()}, "tools": [{"name": t.name, "description": t.description} for t in TOOLS.values()]}


@ai.post("/ai/chat")
def chat(data: ChatIn, db: Db, user: CurrentUser) -> dict[str, Any]:
    """Answers in one block. The interface uses /ai/chat/stream to show the progress."""
    return list(AIService(db, user).stream(data.message, data.conversation_id, "demo" if data.provider == "demo" else None))[-1]


@ai.post("/ai/chat/stream")
def chat_stream(data: ChatIn, db: Db, user: CurrentUser) -> StreamingResponse:
    """One JSON object per line: provider, tools as they run, then the final answer."""
    service = AIService(db, user)
    if data.conversation_id:
        service.conversation(data.conversation_id)  # 404 before the stream starts
    events = service.stream(data.message, data.conversation_id, "demo" if data.provider == "demo" else None)

    def lines():
        try:
            for event in events:
                yield json.dumps(event, default=str) + "\n"
        except Exception:  # the status line is already sent: report the failure inside the stream
            logging.getLogger("beautyops").exception("copilot failed")
            yield json.dumps({"type": "error", "message": "The copilot could not answer. Please try again."}) + "\n"

    return StreamingResponse(lines(), media_type="application/x-ndjson", headers={"Cache-Control": "no-cache, no-transform", "X-Accel-Buffering": "no"})


@ai.get("/ai/conversations")
def list_conversations(db: Db, user: CurrentUser) -> list[ConversationOut]:
    return AIService(db, user).conversations()


@ai.get("/ai/conversations/{conversation_id}")
def get_conversation(conversation_id: int, db: Db, user: CurrentUser) -> ConversationDetail:
    return AIService(db, user).conversation(conversation_id)


@ai.delete("/ai/conversations/{conversation_id}", status_code=204)
def delete_conversation(conversation_id: int, db: Db, user: CurrentUser) -> None:
    AIService(db, user).delete(conversation_id)


@odoo.get("/odoo/settings")
def odoo_settings(db: Db, _: CurrentUser) -> OdooSettingsOut:
    """The API key is never returned, only whether one is stored."""
    return OdooService(db).settings_out()


@odoo.put("/odoo/settings")
def update_odoo_settings(data: OdooSettingsUpdate, db: Db, admin: AdminUser) -> OdooSettingsOut:
    return OdooService(db).update_settings(data, admin)


@odoo.post("/odoo/test-connection")
def test_connection(db: Db, user: CurrentUser) -> ConnectionTestOut:
    return OdooService(db).test_connection(user)


@odoo.post("/odoo/sync")
def synchronise(db: Db, user: CurrentUser) -> SyncRunOut:
    return OdooService(db).sync(user)


@odoo.get("/odoo/logs")
def sync_logs(db: Db, _: CurrentUser) -> list[SyncLogOut]:
    return OdooService(db).logs()


@odoo.post("/odoo/push/products/{product_id}")
def push_product(product_id: int, db: Db, user: CurrentUser) -> SyncRunOut:
    return OdooService(db).push_product(product_id, user)


def _demo_only() -> None:
    if not get_settings().demo_tools:
        raise HTTPException(404, "Demo tools are disabled.")


@demo.post("/demo/simulate")
def simulate(db: Db, user: CurrentUser) -> dict[str, Any]:
    """Plays one real event (step completed, test passed, batch released) through the business services."""
    _demo_only()
    return simulator.next_event(db, user)


@demo.post("/demo/reset", status_code=204)
def reset(db: Db, _: AdminUser) -> None:
    """Erases everything and loads the synthetic data again."""
    _demo_only()
    demo_data.refresh(db, force=True)


@demo.get("/demo/refresh", include_in_schema=False)
def daily_refresh(db: Db, authorization: Annotated[str, Header()] = "") -> dict[str, bool]:
    """Called once a day by the hosting platform, so the online demo always shows complete and current records."""
    secret = get_settings().cron_secret
    if not secret or not compare_digest(authorization.encode(), f"Bearer {secret}".encode()):
        raise HTTPException(401, "Please sign in.")
    return {"refreshed": demo_data.refresh(db)}


for part in (dash, analytics, ai, odoo, demo):
    router.include_router(part)
