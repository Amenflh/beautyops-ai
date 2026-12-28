from datetime import timedelta

from app.core.db import today


def move(client, id_, status, **extra):
    return client.post(f"/api/production/batches/{id_}/transition", json={"status": status, **extra})


def test_list_and_filters(manager):
    assert manager.get("/api/production/batches", params={"status": "blocked"}).json()["total"] == 3
    late = manager.get("/api/production/batches", params={"late": True, "size": 50}).json()["items"]
    assert late and all(b["days_late"] > 0 for b in late)


def test_starting_a_batch_issues_the_lots_that_expire_first(manager, batch_id, material):
    id_ = batch_id("016")
    before = {n: material(n)["usable"] for n in ("Extrait de romarin", "Panthénol")}
    planned = {m["material"]["name"]: m["quantity_planned"] for m in manager.get(f"/api/production/batches/{id_}").json()["materials"]}
    started = move(manager, id_, "in_progress").json()
    assert started["status"] == "in_progress" and all(m["lot"] for m in started["materials"])
    for name, usable in before.items():
        assert abs(material(name)["usable"] - (usable - planned[name])) < 0.002
    assert not any(m["lot"]["lot_number"] == "015-EXP-01" for m in started["materials"])  # expired lots are never used


def test_shortage_blocks_the_start_until_the_delivery_arrives(manager, batch_id, material):
    id_ = batch_id("011")
    detail = manager.get(f"/api/production/batches/{id_}").json()
    assert [s["name"] for s in detail["shortages"]] == ["Hyaluronate de sodium"]
    assert move(manager, id_, "planned").status_code == 422
    hyaluronate = manager.get(f"/api/inventory/materials/{material('Hyaluronate')['id']}").json()
    due = next(x for x in hyaluronate["lots"] if x["status"] == "expected")
    assert manager.post(f"/api/inventory/materials/{hyaluronate['id']}/receipts", json={"lot_id": due["id"], "quantity": 12}).status_code == 201
    assert move(manager, id_, "planned").json()["block_reason"] == ""
    assert move(manager, id_, "in_progress").status_code == 200


def test_forbidden_moves(manager, batch_id):
    assert move(manager, batch_id("018"), "completed").status_code == 422
    assert move(manager, batch_id("010"), "blocked").status_code == 422  # no reason
    assert move(manager, batch_id("014"), "quality_check").status_code == 422  # open non-conformity
    assert move(manager, batch_id("009"), "completed", actual_quantity=3000).status_code == 422  # pending tests


def test_full_life_cycle(manager):
    product = manager.get("/api/products", params={"q": "DC-301"}).json()["items"][0]["id"]
    plan = {"product_id": product, "planned_quantity": 500, "planned_start": str(today()), "planned_end": str(today() + timedelta(days=3))}
    batch = manager.post("/api/production/batches", json=plan).json()
    id_ = batch["id"]
    assert batch["status"] == "draft" and len(batch["steps"]) == 5
    for status in ("planned", "in_progress"):
        assert move(manager, id_, status).status_code == 200
    for _ in range(5):
        batch = manager.post(f"/api/production/batches/{id_}/advance").json()
    assert batch["status"] == "quality_check"
    assert batch["inspections"] and all(i["status"] == "pending" and "copied from" in i["comments"] for i in batch["inspections"])
    for i in batch["inspections"]:
        middle = (i["expected_min"] + i["expected_max"]) / 2
        assert manager.post(f"/api/quality/inspections/{i['id']}/validate", json={"decision": "passed", "measured_value": middle}).status_code == 200
    done = move(manager, id_, "completed", actual_quantity=490).json()
    assert done["status"] == "completed" and done["progress"] == 100


def test_product_without_approved_formula_cannot_be_planned(manager):
    product = manager.get("/api/products", params={"q": "SK-106"}).json()["items"][0]["id"]
    plan = {"product_id": product, "planned_quantity": 500, "planned_start": str(today()), "planned_end": str(today())}
    assert manager.post("/api/production/batches", json=plan).status_code == 422


def test_traceability_in_both_directions(manager, batch_id):
    id_ = batch_id("014")
    trace = manager.get(f"/api/production/batches/{id_}/traceability").json()
    detail = manager.get(f"/api/production/batches/{id_}").json()
    assert trace["complete"] and {x["lot_id"] for x in trace["lots"]} == {m["lot"]["id"] for m in detail["materials"]}
    assert all(x["supplier"] and x["received_date"] for x in trace["lots"])
    times = [e["at"] for e in trace["events"]]
    assert times == sorted(times) and trace["events"][-1]["title"] == "Batch blocked"
    for lot in trace["lots"]:  # from the lot back to the batch
        usage = manager.get(f"/api/inventory/lots/{lot['lot_id']}/usage").json()
        assert trace["batch_number"] in {u["batch_number"] for u in usage}
