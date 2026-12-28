from datetime import timedelta

from app.core.db import today


def create(client, batch, **extra):
    data = {"batch_id": batch, "test_category": "physicochemical", "test_name": "Density", "unit": "g/mL", "expected_min": 0.95, "expected_max": 1.05, **extra}
    return client.post("/api/quality/inspections", json=data)


def test_decision_must_match_the_measure(manager, batch_id):
    inspection = create(manager, batch_id("009")).json()
    url = f"/api/quality/inspections/{inspection['id']}/validate"
    assert inspection["status"] == "pending"
    assert manager.post(url, json={"decision": "passed"}).status_code == 422
    assert manager.post(url, json={"decision": "passed", "measured_value": 1.2}).status_code == 422
    failed = manager.post(url, json={"decision": "failed", "measured_value": 1.2}).json()
    assert failed["status"] == "failed" and failed["validated_by"]
    assert manager.post(url, json={"decision": "passed", "measured_value": 1.0}).status_code == 422  # final


def test_invalid_range_and_too_early(manager, batch_id):
    assert create(manager, batch_id("009"), expected_min=2).status_code == 422
    assert create(manager, batch_id("016")).status_code == 422  # not started


def test_non_conformity_to_resolution(manager, batch_id):
    nc = manager.post("/api/quality/non-conformities", json={"batch_id": batch_id("009"), "category": "process", "severity": "major", "description": "Mixing too short"}).json()
    url = f"/api/quality/non-conformities/{nc['id']}"
    nc = manager.post(f"{url}/actions", json={"description": "Repeat the mixing step", "due_date": str(today() + timedelta(days=2))}).json()
    assert nc["status"] == "investigating"
    resolve = {"status": "resolved", "resolution": "Mixed again, conforming."}
    assert manager.patch(url, json=resolve).status_code == 422  # action still open
    manager.patch(f"/api/quality/actions/{nc['actions'][0]['id']}", json={"status": "done"})
    assert manager.patch(url, json=resolve).json()["resolved_at"]


def test_kpis_match_the_list(manager):
    kpis = manager.get("/api/quality/kpis").json()
    assert kpis["pending"] == manager.get("/api/quality/inspections", params={"status": "pending"}).json()["total"]
    assert kpis["open_non_conformities"] == manager.get("/api/quality/non-conformities", params={"status": "unresolved"}).json()["total"] == 2


def test_single_records(manager):
    for path in ("inspections", "non-conformities"):
        first = manager.get(f"/api/quality/{path}").json()["items"][0]
        assert manager.get(f"/api/quality/{path}/{first['id']}").json() == first
        assert manager.get(f"/api/quality/{path}/99999").status_code == 404
