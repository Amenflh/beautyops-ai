from datetime import timedelta

from app.core.db import today


def test_kpis_come_from_the_records(manager):
    kpis = manager.get("/api/dashboard/overview").json()["kpis"]
    assert kpis["blocked_batches"] == manager.get("/api/production/batches", params={"status": "blocked"}).json()["total"]
    assert kpis["total_products"] == manager.get("/api/products").json()["total"]
    materials = manager.get("/api/inventory/materials", params={"size": 100}).json()["items"]
    assert abs(kpis["stock_value"] - sum(m["stock_value"] for m in materials)) < 0.1


def test_kpis_follow_a_change(manager, material):
    before = manager.get("/api/dashboard/overview").json()["kpis"]["critical_stock"]
    id_ = material("Mélange conservateur")["id"]
    manager.post(f"/api/inventory/materials/{id_}/receipts", json={"lot_number": "PRE-NEW", "quantity": 50})
    assert manager.get("/api/dashboard/overview").json()["kpis"]["critical_stock"] == before - 1


def test_category_filter_splits_the_total(manager):
    params = {"start": str(today() - timedelta(days=365)), "end": str(today())}

    def units(**extra):
        return sum(p["units"] for p in manager.get("/api/analytics/overview", params={**params, **extra}).json()["production"])

    assert units() == units(category="skincare") + units(category="haircare") + units(category="dermocosmetics") > 0


def test_empty_and_wrong_periods(manager):
    old = {"start": "2015-01-01", "end": "2015-03-01"}
    assert manager.get("/api/analytics/overview", params=old).json()["kpis"]["units"] == 0
    assert manager.get("/api/dashboard/overview", params=old).status_code == 200
    assert manager.get("/api/dashboard/overview", params={"start": "2026-02-01", "end": "2026-01-01"}).status_code == 422


def test_csv_export(manager):
    for dataset in ("production", "consumption", "quality", "suppliers"):
        response = manager.get("/api/analytics/export", params={"dataset": dataset})
        assert response.status_code == 200 and len(response.text.splitlines()) > 5


def test_search(manager):
    assert manager.get("/api/search", params={"q": "2026-014"}).status_code == 200
    assert {h["type"] for h in manager.get("/api/search", params={"q": "argan"}).json()} == {"material", "product"}


def test_simulator_plays_real_events_until_the_end(admin):
    messages = [admin.post("/api/demo/simulate").json()["message"] for _ in range(12)]
    assert len(set(messages)) > 6


def test_reset_restores_the_seed(admin):
    for b in admin.get("/api/products").json()["items"][:1]:
        admin.put(f"/api/products/{b['id']}", json={**b, "name": "Changed"})
    assert admin.post("/api/demo/reset").status_code == 204
    assert "Changed" not in admin.get("/api/products", params={"size": 50}).text


def test_kpi_history_ends_on_the_current_figures(manager):
    body = manager.get("/api/dashboard/overview").json()
    history, kpis = body["kpi_history"], body["kpis"]
    for key in ("active_batches", "critical_stock", "pending_checks", "monthly_units"):
        assert len(history[key]) == len(history["days"]) == 12
        assert history[key][-1] == kpis[key], key
    assert abs(history["stock_value"][-1] - kpis["stock_value"]) < 1
    assert len(set(history["stock_value"])) > 6


def test_search_ignores_accents(manager):
    assert any(h["title"] == "Sérum Hydra Rosée" for h in manager.get("/api/search", params={"q": "serum hydra"}).json())
    assert manager.get("/api/inventory/materials", params={"q": "glycerine"}).json()["total"] == 1
