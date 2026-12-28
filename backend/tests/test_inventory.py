from datetime import timedelta

from sqlalchemy import func, select

from app.core.db import today
from app.models import MaterialLot, StockMovement

NEW = {"sku": "RM-900", "name": "Aloe Powder", "inci_name": "Aloe Barbadensis Leaf Juice Powder", "category": "Active", "min_stock": 5, "unit_cost": 40}


def test_seed_counts(manager):
    assert manager.get("/api/inventory/materials").json()["total"] == 15
    assert manager.get("/api/suppliers").json()["total"] == 8


def test_ledger_matches_every_lot(db):
    ledger = select(StockMovement.lot_id, func.sum(StockMovement.quantity).label("total")).group_by(StockMovement.lot_id).subquery()
    rows = db.execute(select(MaterialLot.lot_number, MaterialLot.quantity_remaining, func.coalesce(ledger.c.total, 0)).outerjoin(ledger, ledger.c.lot_id == MaterialLot.id)).all()
    assert rows and all(abs(remaining - float(total)) < 1e-6 for _, remaining, total in rows)


def test_material_life_cycle(manager):
    created = manager.post("/api/inventory/materials", json=NEW)
    assert created.status_code == 201 and created.json()["state"] == "out"
    id_ = created.json()["id"]
    assert manager.post("/api/inventory/materials", json=NEW).status_code == 409
    assert manager.patch(f"/api/inventory/materials/{id_}", json={"min_stock": 8}).json()["min_stock"] == 8

    receipt = {"lot_number": "ALOE-1", "quantity": 10, "expiry_date": str(today() + timedelta(days=300))}
    received = manager.post(f"/api/inventory/materials/{id_}/receipts", json=receipt).json()
    assert received["usable"] == 10 and received["state"] == "ok"
    lot = received["lots"][0]["id"]
    after = manager.post("/api/inventory/movements", json={"lot_id": lot, "movement_type": "scrap", "quantity": 4, "note": "Spill"}).json()
    assert after["usable"] == 6 and after["state"] == "low"
    movements = manager.get(f"/api/inventory/materials/{id_}/movements").json()["items"]
    assert [m["quantity"] for m in movements] == [-4, 10]


def test_stock_cannot_go_negative(manager, material):
    detail = manager.get(f"/api/inventory/materials/{material('Vitamine C')['id']}").json()
    lot = next(x for x in detail["lots"] if x["quantity_remaining"] > 0)
    response = manager.post("/api/inventory/movements", json={"lot_id": lot["id"], "movement_type": "consumption", "quantity": lot["quantity_remaining"] + 1})
    assert response.status_code == 422 and "left" in response.json()["detail"]


def test_quarantine_is_not_usable(manager, material):
    glycerin = manager.get(f"/api/inventory/materials/{material('Glycérine végétale')['id']}").json()
    lot = next(x for x in glycerin["lots"] if x["status"] == "quarantine")
    assert glycerin["on_hand"] == round(glycerin["usable"] + lot["quantity_remaining"], 3)
    released = manager.patch(f"/api/inventory/lots/{lot['id']}", json={"status": "released"}).json()
    assert released["usable"] == glycerin["on_hand"]


def test_alerts(manager):
    alerts = manager.get("/api/inventory/alerts").json()
    assert {m["name"] for m in alerts["low_stock"]} == {"Hyaluronate de sodium", "Huile de figue de Barbarie", "Mélange conservateur"}
    assert {x["material"]["name"] for x in alerts["expired"]} == {"Extrait de romarin", "Huile de figue de Barbarie"}
    assert {x["material"]["name"] for x in alerts["expiring"]} == {"Panthénol", "Extrait de romarin"}
    assert {x["lot_number"] for x in alerts["overdue_deliveries"]} == {"002-DUE-01", "006-DUE-01"}


def test_filters_agree_with_alerts(manager):
    for state, expected in (("low", 3), ("expired", 2), ("expiring", 2)):
        assert manager.get("/api/inventory/materials", params={"state": state}).json()["total"] == expected


def test_forecast_explains_its_basis(manager, material):
    for item in (material("Squalane d'olive"), material("Figue de Barbarie")):
        forecast = manager.get(f"/api/inventory/materials/{item['id']}").json()["forecast"]
        assert "movements" in forecast["basis"]
        assert forecast["available"] == (forecast["days_of_cover"] is not None)


def test_pagination_sorting_and_validation(manager):
    page = manager.get("/api/inventory/materials", params={"size": 4, "page": 2, "sort": "-sku"}).json()
    assert [m["sku"] for m in page["items"]] == ["RM-011", "RM-010", "RM-009", "RM-008"]
    assert manager.get("/api/inventory/materials", params={"size": 1000}).status_code == 422
    assert manager.post("/api/inventory/materials", json={**NEW, "min_stock": -1}).status_code == 422
    assert manager.get("/api/inventory/materials/99999").status_code == 404
