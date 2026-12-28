import pytest

from app.api.routes.auth import _failures
from app.core.config import get_settings


@pytest.fixture(autouse=True)
def reset_limiter():
    _failures.clear()


def login(client, email="manager@beautyops.demo", password=None):
    return client.post("/api/auth/login", json={"email": email, "password": password or get_settings().demo_password})


def test_login_sets_an_httponly_cookie_and_opens_the_api(anonymous):
    assert anonymous.get("/api/auth/me").status_code == 401
    response = login(anonymous)
    assert response.status_code == 200
    assert "httponly" in response.headers["set-cookie"].lower()
    assert anonymous.get("/api/auth/me").json()["role"] == "manager"  # cookie only
    anonymous.post("/api/auth/logout")
    assert anonymous.get("/api/auth/me").status_code == 401


def test_wrong_password_and_unknown_user_give_the_same_answer(anonymous):
    wrong, unknown = login(anonymous, password="nope"), login(anonymous, email="ghost@beautyops.demo")
    assert wrong.status_code == unknown.status_code == 401
    assert wrong.json() == unknown.json()


def test_too_many_failures_are_blocked(anonymous):
    for _ in range(8):
        login(anonymous, password="nope")
    assert login(anonymous).status_code == 429


def test_forged_token_is_refused(anonymous):
    anonymous.headers["Authorization"] = "Bearer eyJhbGciOiJub25lIn0.eyJzdWIiOiIxIn0."
    assert anonymous.get("/api/auth/me").status_code == 401


@pytest.mark.parametrize("path", ["/api/dashboard/overview", "/api/inventory/materials", "/api/products", "/api/production/batches", "/api/quality/inspections",
                                  "/api/ai/conversations", "/api/odoo/settings", "/api/analytics/overview", "/api/users", "/api/suppliers", "/api/documents/1"])
def test_every_module_requires_a_login(anonymous, path):
    assert anonymous.get(path).status_code == 401


def test_manager_cannot_use_admin_functions(manager):
    assert manager.put("/api/odoo/settings", json={"mode": "demo"}).status_code == 403
    assert manager.post("/api/users", json={"email": "a@b.co", "full_name": "Ab Cd", "password": "long-enough-1"}).status_code == 403
    assert manager.post("/api/demo/reset").status_code == 403


def test_admin_creates_then_disables_a_user(admin):
    created = admin.post("/api/users", json={"email": "new@beautyops.com", "full_name": "New User", "password": "long-enough-1"})
    assert created.status_code == 201 and "password" not in created.text
    assert login(admin, "new@beautyops.com", "long-enough-1").status_code == 200
    assert admin.patch(f"/api/users/{created.json()['id']}", json={"is_active": False}).status_code == 200
    assert login(admin, "new@beautyops.com", "long-enough-1").status_code == 401
