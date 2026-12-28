import re

from sqlalchemy import select

from app.agents import router
from app.models import BatchMaterial, MaterialLot


def test_recall_lists_every_batch_made_with_the_lot(manager, db):
    lot = manager.get("/api/recall/lots").json()[0]
    result = manager.get(f"/api/recall/lots/{lot['id']}").json()
    expected = set(db.scalars(select(BatchMaterial.batch_id).where(BatchMaterial.lot_id == lot["id"], BatchMaterial.quantity_consumed > 0)))
    assert {b["id"] for b in result["batches"]} == expected and lot["batches"] == len(expected)
    k = result["kpis"]
    assert k["released_batches"] + k["held_batches"] == k["batches"]
    assert k["released_units"] == sum(b["units"] for b in result["batches"] if b["released"]) == sum(c["units"] for c in result["clients"])


def test_recall_changes_nothing_and_checks_the_lot(manager, db):
    lot = manager.get("/api/recall/lots", params={"q": "panth"}).json()
    assert lot and all("panth" in x["material"].lower() for x in lot)
    before = db.get(MaterialLot, lot[0]["id"]).status
    manager.get(f"/api/recall/lots/{lot[0]['id']}")
    assert db.get(MaterialLot, lot[0]["id"]).status == before
    assert manager.get("/api/recall/lots/999999").status_code == 404
    assert manager.get("/api/recall/lots", params={"q": "%"}).json() == []


def test_recall_and_label_need_a_session(anonymous):
    assert anonymous.get("/api/recall/lots").status_code == 401
    assert anonymous.get("/api/production/batches/1/qr.svg").status_code == 401


def test_batch_label_has_a_qr_code(manager):
    response = manager.get("/api/production/batches/1/qr.svg")
    assert response.headers["content-type"].startswith("image/svg+xml") and response.text.startswith("<svg")
    assert manager.get("/api/production/batches/999999/qr.svg").status_code == 404


def test_copilot_answers_with_the_recall_forecast_and_agents(manager):
    def ask(question):
        return manager.post("/api/ai/chat", json={"message": question}).json()["payload"]

    suggested = manager.get("/api/ai/status").json()["suggestions"]["fr"][-1]
    lot = re.search(r"\d{3}-\w+-\d{2}", suggested)[0]
    recall = ask(suggested)
    assert recall["tables"][0]["tool"] == "simulate_recall" and lot in recall["answer"]
    assert ask("Quelles matières vont manquer dans 30 jours ?")["tables"][0]["tool"] == "get_stock_forecast"
    assert "n'existe pas" in ask("Quels lots faut-il rappeler pour 999-2601-01 ?")["answer"]


def test_every_suggested_question_is_understood_in_its_language(manager):
    for lang, questions in manager.get("/api/ai/status").json()["suggestions"].items():
        assert all(router.detect_language(q) == lang and router.route(q, [], []) for q in questions)
