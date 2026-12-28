import httpx
import pytest

from app.agents import copilot, router
from app.agents.tools import TOOLS, execute
from app.core.db import today
from app.core.errors import NotFound
from app.integrations.ai.base import AIUnavailable, Narrative
from app.services.recall import RecallService

BATCH = f"LOT-{today():%Y}-014"


@pytest.mark.parametrize(("question", "tool"), [
    ("Which raw materials are below their minimum stock level?", "get_low_stock_materials"),
    ("Show me all production batches currently blocked.", "get_blocked_batches"),
    ("Summarize the production activity this month.", "get_production_overview"),
    ("Which ingredients will expire within 30 days?", "get_expiring_materials"),
    ("What are the main causes of production delays?", "get_production_delays"),
    ("Generate an executive report for this month's operations.", "generate_executive_report"),
    ("Which suppliers are associated with the most delayed deliveries?", "get_supplier_performance"),
    (f"Show the complete traceability of batch {BATCH}.", "get_batch_traceability"),
    ("Analyze the current operational situation and generate an executive report identifying the main production risks, their causes and recommended actions.", "generate_executive_report"),
    ("Quelles matières premières sont sous leur stock minimum ?", "get_low_stock_materials"),
    ("Quels lots de production sont bloqués ?", "get_blocked_batches"),
    ("Quelles sont les principales causes de retard de production ?", "get_production_delays"),
    ("Quels fournisseurs livrent le plus en retard ?", "get_supplier_performance"),
    (f"Donne-moi la traçabilité du lot {BATCH}", "get_batch_traceability"),
    ("Analyse la situation et génère un rapport de direction", "generate_executive_report"),
    ("How much Panthenol do we have in stock?", "get_inventory_status"),
    ("Quelles matières vont manquer dans 30 jours ?", "get_stock_forecast"),
    ("What do the agents propose?", "get_agent_proposals"),
    ("Si le lot de matière 001-2601-01 est contaminé, que faut-il rappeler ?", "simulate_recall"),
])
def test_routing(question, tool):
    assert router.route(question, [], ["Panthenol"])[0][0] == tool


@pytest.mark.parametrize("question,default,lang", [
    ("Supprime le lot LOT-2026-014", "en", "fr"), ("Change le statut du lot LOT-2026-014", "en", "fr"), ("Stock de Panthénol", "en", "fr"),
    ("Delete batch LOT-2026-014", "fr", "en"), ("Show the stock of Beurre de karité", "fr", "en"), ("stock niacinamide", "fr", "fr"), ("stock niacinamide", "en", "en")])
def test_answer_language(question, default, lang):
    assert router.detect_language(question, default) == lang


@pytest.mark.parametrize("question,write", [("Change le statut du lot LOT-2026-014", True), ("Supprime le lot LOT-2026-014", True), ("Génère un rapport de direction", False)])
def test_write_requests_are_recognised(question, write):
    assert router.is_write_request(question) is write


def test_routing_details():
    assert router.route("Which ingredients expire within 2 weeks?", [], [])[0][1] == {"days": 14}
    assert router.route("What is the quality status of it?", [f"Trace {BATCH}"], []) == [("get_quality_inspections", {"batch_number": BATCH})]
    assert router.route("What is the weather in Paris?", [], []) == []


@pytest.mark.parametrize("name", TOOLS)
@pytest.mark.parametrize("lang", ["en", "fr"])
def test_every_tool_runs(db, name, lang):
    lot = RecallService(db).example()
    result = execute(db, name, {"get_batch_traceability": {"batch_number": BATCH}, "simulate_recall": {"lot_number": lot}}.get(name, {}), lang)
    assert result.summary and result.sources
    assert all(row.keys() >= {c["key"] for c in result.columns} for row in result.rows)


def test_tools_match_the_records(db, manager):
    blocked = execute(db, "get_blocked_batches", {}, "en")
    assert {r["batch"] for r in blocked.rows} == {b["batch_number"] for b in manager.get("/api/production/batches", params={"status": "blocked"}).json()["items"]}


def test_parameters_are_validated(db):
    with pytest.raises(ValueError):
        execute(db, "get_batch_traceability", {"batch_number": "x'; DROP TABLE users; --"}, "en")
    with pytest.raises(ValueError):
        execute(db, "get_expiring_materials", {"days": 99999}, "en")
    with pytest.raises(NotFound):
        execute(db, "drop_table", {}, "en")


def test_chat_answer_is_structured_and_saved(manager):
    body = manager.post("/api/ai/chat", json={"message": f"Show the traceability of {BATCH}"}).json()
    payload = body["payload"]
    assert payload["provider"]["name"] == "demo" and payload["tables"][0]["rows"] and payload["sources"] and payload["generated_at"]
    saved = manager.get(f"/api/ai/conversations/{body['conversation_id']}").json()
    assert [m["role"] for m in saved["messages"]] == ["user", "assistant"]


def test_conversations_are_private(manager, tokens):
    id_ = manager.post("/api/ai/chat", json={"message": "Show blocked batches"}).json()["conversation_id"]
    other = {"Authorization": f"Bearer {tokens['admin']}"}
    assert manager.get(f"/api/ai/conversations/{id_}", headers=other).status_code == 404
    assert manager.post("/api/ai/chat/stream", json={"message": "Show blocked batches", "conversation_id": id_}, headers=other).status_code == 404


def test_write_requests_and_unknown_batches(manager):
    refused = manager.post("/api/ai/chat", json={"message": f"Delete batch {BATCH}"}).json()["payload"]
    assert "read-only" in refused["answer"] and refused["tools"] == []
    missing = manager.post("/api/ai/chat", json={"message": "Trace LOT-1999-001"}).json()["payload"]
    assert "does not exist" in missing["answer"] and missing["tables"] == []


class FakeModel:
    name, model = "ollama", "fake"

    def __init__(self, tools=(("get_blocked_batches", {}),), answer="Three batches are blocked.", fail=False):
        self.tools, self.answer, self.fail = list(tools), answer, fail

    def select_tools(self, *_):
        return self.tools

    def write(self, *_):
        if self.fail:
            raise AIUnavailable("down")
        return Narrative(self.answer, ["Call the supplier.", "Order 777 kg."])


def ask(db, monkeypatch, model, question="Show blocked batches"):
    monkeypatch.setattr(copilot, "resolve_provider", lambda _=None: model)
    return list(copilot.run(db, question, []))[-1]["payload"]


def test_model_text_is_used_when_its_figures_exist(db, monkeypatch):
    payload = ask(db, monkeypatch, FakeModel(answer="3 batches are blocked."))
    assert payload["provider"]["narrative"] == "llm" and payload["answer"] == "3 batches are blocked."
    assert [r["text"] for r in payload["recommendations"]] == ["Call the supplier."]  # 777 is not in the data


def test_invented_figures_are_rejected(db, monkeypatch):
    payload = ask(db, monkeypatch, FakeModel(answer="42 batches are blocked."))
    assert payload["provider"]["narrative"] == "template" and "42" in payload["provider"]["note"] and "42" not in payload["answer"]


def test_bad_tool_choice_and_model_failure_fall_back_to_rules(db, monkeypatch):
    payload = ask(db, monkeypatch, FakeModel(tools=[("run_sql", {"q": "select 1"})], fail=True))
    assert payload["provider"]["routing"] == "rules" and payload["tables"][0]["tool"] == "get_blocked_batches"
    assert payload["provider"]["narrative"] == "template"


def test_model_cannot_change_the_batch_number(db, monkeypatch):
    payload = ask(db, monkeypatch, FakeModel(tools=[("get_batch_traceability", {"batch_number": "LOT-2026-001"})]), f"Trace {BATCH}")
    assert payload["tools"][0]["arguments"] == {"batch_number": BATCH}


def test_invented_period_is_dropped(db, monkeypatch):
    model = FakeModel(tools=[("get_production_overview", {"days": 7})], fail=True)
    assert ask(db, monkeypatch, model, "Summarize production")["tools"][0]["arguments"] == {}
    assert ask(db, monkeypatch, model, "Summarize production over 60 days")["tools"][0]["arguments"] == {"days": 60}


def test_number_check():
    facts = "5,000 units, 12.5 %, 28/12/2026, LOT-2026-014, 0.2 kg"
    assert not copilot.ungrounded_numbers("5000 units and 12,5 % on 28/12/2026 for LOT-2026-014 with 0,2 kg", facts)
    assert copilot.ungrounded_numbers("6000 units", facts) == {"6000"}


def test_ollama_down_means_demo_provider(monkeypatch):
    def refuse(*_, **__):
        raise httpx.ConnectError("refused")
    monkeypatch.setattr("app.integrations.ai.ollama.httpx.get", refuse)
    assert copilot.resolve_provider("auto") is None


def test_every_suggested_question_is_understood():
    for lang, questions in copilot.SUGGESTIONS.items():
        assert all(router.route(q, [], []) for q in questions), lang
        assert len(copilot.follow_ups(lang, {"generate_executive_report"})) == 3


def test_cause_of_one_blocked_batch_comes_from_the_record(db, monkeypatch):
    wrong = FakeModel(tools=[("get_batch_traceability", {"batch_number": BATCH})], answer="It is blocked by its raw materials.")
    payload = ask(db, monkeypatch, wrong, f"Pourquoi le lot {BATCH} est-il bloqué ?")
    assert payload["tools"][0]["name"] == "get_blocked_batches" and payload["provider"]["narrative"] == "template"
    assert "écart qualité" in payload["answer"] and "pH" in payload["answer"]
    released = ask(db, monkeypatch, wrong, f"Why is batch {BATCH[:-3]}001 blocked?")
    assert "is not blocked" in released["answer"]
    assert "n'existe pas" in ask(db, monkeypatch, wrong, "Pourquoi le lot LOT-1999-001 est-il bloqué ?")["answer"]


@pytest.mark.parametrize(("text", "days"), [
    ("Rapport de direction sur les 181 derniers jours", 181), ("sur les 3 derniers mois", 90), ("over the last 181 days", 181),
    ("dans les 30 prochains jours", 30), ("Le lot LOT-2026-014 est bloqué", None)])
def test_period_is_read_in_both_languages(text: str, days: int | None) -> None:
    assert router.find_days(text) == days
