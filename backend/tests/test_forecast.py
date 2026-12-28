from datetime import date, timedelta

import pytest

from app.core.db import today
from app.services.forecast import METHODS, average, project_stock, smoothing, test_error, trend

DAY = date(2026, 1, 1)


def at(n):
    return DAY + timedelta(days=n)


def test_methods_on_known_series():
    assert average([1, 10, 20, 30]) == 20
    assert smoothing([5, 5, 5, 5]) == pytest.approx(5)
    assert trend([10, 20, 30, 40]) == pytest.approx(50)
    assert trend([10, 20, 30, 40], 3) == pytest.approx(70)
    assert trend([30, 20, 10, 0], 5) == 0  # a volume is never negative


def test_error_uses_only_the_past():
    assert test_error(trend, [10, 20, 30, 40, 50, 60], 3) == pytest.approx(0)
    assert test_error(average, [10, 20, 30, 40, 50, 60], 3) == pytest.approx(20)


def test_stock_projection_day_by_day():
    result = project_stock([(at(2), 4.0), (None, 10.0)], {at(5): 6.0}, {at(n): 3.0 for n in range(1, 8)}, DAY, 7)
    # day 1 and 2 use the lot that expires first; 0 kg is lost because it is finished on day 2
    assert result["levels"] == [14, 11, 8, 5, 2, 5, 2, 0]
    assert result["stockout"] == at(7) and result["missing"] == 1 and result["wasted"] == 0


def test_expired_quantity_leaves_the_stock():
    result = project_stock([(at(2), 4.0)], {}, {at(1): 1.0}, DAY, 4)
    assert result["levels"] == [4, 3, 3, 0, 0] and result["wasted"] == 3 and result["stockout"] is None


def test_overview_is_consistent(manager):
    body = manager.get("/api/forecast").json()
    kpis, volume = body["kpis"], body["volume"]
    assert len([p for p in volume["points"] if p["units"] is not None]) == 12
    assert volume["method"] == min(METHODS, key=lambda m: volume["errors"][m])
    future = [p for p in volume["points"] if p["forecast"] is not None]
    assert len(future) == 3 and all(p["low"] <= p["forecast"] <= p["high"] for p in future)
    assert kpis["stockouts"] == sum(m["stockout"] is not None for m in body["materials"]) > 0
    assert all(len(m["levels"]) == body["days"] + 1 for m in body["materials"])
    assert kpis["order_budget"] == pytest.approx(sum(m["order"]["cost"] for m in body["materials"] if m["order"]), abs=1)


def test_history_matches_the_released_units(manager):
    points = manager.get("/api/forecast").json()["volume"]["points"]
    start = points[0]["start"]
    released = manager.get("/api/analytics/overview", params={"start": start, "end": str(today())}).json()["kpis"]["units"]
    assert sum(p["units"] for p in points if p["units"] is not None) == released


def test_scenario_changes_the_result(manager):
    def run(**params):
        return manager.get("/api/forecast", params=params).json()["kpis"]
    base, more, slower = run(), run(demand=150), run(delay=30)
    assert more["next_units"] > base["next_units"] and more["order_budget"] > base["order_budget"]
    assert slower["stockouts"] >= base["stockouts"]
    assert manager.get("/api/forecast", params={"days": 500}).status_code == 422


def test_forecast_needs_a_session(anonymous):
    assert anonymous.get("/api/forecast").status_code == 401


def test_blocked_batch_is_marked_as_uncertain(manager):
    batches = {b["batch_number"]: b for b in manager.get("/api/forecast").json()["batches"]}
    held = next(b for n, b in batches.items() if n.endswith("-014"))
    assert held["uncertain"] and held["predicted_late"] > 0
    planned = next(b for n, b in batches.items() if n.endswith("-016"))
    assert not planned["uncertain"] and planned["predicted_end"] > planned["planned_start"]
