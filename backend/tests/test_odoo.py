import json

import httpx
import pytest
from sqlalchemy import select

from app.core.errors import IntegrationError, RuleViolation
from app.integrations.odoo.rpc import OdooRpcAdapter
from app.models import OdooSettings, Product, Supplier, User
from app.services.odoo import OdooService


def test_demo_sync_is_labelled_and_repeatable(manager):
    first = manager.post("/api/odoo/sync").json()
    assert first["ok"] and first["mode"] == "demo" and (first["created"], first["updated"]) == (2, 1)
    assert all(x["message"].startswith("Simulated") for x in first["logs"])
    second = manager.post("/api/odoo/sync").json()
    assert (second["created"], second["updated"]) == (0, 0)
    assert manager.get("/api/products", params={"q": "SK-107"}).json()["total"] == 1
    assert manager.post("/api/odoo/test-connection").json()["protocol"] == "simulated"


def test_secret_is_encrypted_and_never_returned(admin, db):
    data = {"mode": "odoo", "url": "https://odoo.example", "database": "db", "username": "bot", "secret": "very-secret-key"}
    response = admin.put("/api/odoo/settings", json=data)
    assert response.json()["has_secret"] and "very-secret-key" not in response.text
    assert "very-secret-key" not in admin.get("/api/odoo/settings").text
    stored = db.get(OdooSettings, 1).encrypted_secret
    assert stored and "very-secret-key" not in stored


def test_push_product_in_demo_mode(manager):
    product = manager.get("/api/products", params={"q": "SK-101"}).json()["items"][0]["id"]
    run = manager.post(f"/api/odoo/push/products/{product}").json()
    assert run["ok"] and run["logs"][0]["direction"] == "push" and run["mode"] == "demo"


class FakeOdoo:
    """Answers like Odoo 17 (JSON-RPC) or 19 (JSON-2) without a network."""

    def __init__(self, major=17, password="key", missing=("quality.check",)):
        self.major, self.password, self.missing, self.calls = major, password, missing, []

    def __call__(self, request: httpx.Request) -> httpx.Response:
        body = json.loads(request.content)
        if request.url.path == "/web/webclient/version_info":
            return httpx.Response(200, json={"result": {"server_version": f"{self.major}.0", "server_version_info": [self.major, 0, 0, "final", 0]}})
        if request.url.path == "/jsonrpc":
            p = body["params"]
            if p["service"] == "common":
                return httpx.Response(200, json={"result": 7 if p["args"][2] == self.password else False})
            _, _, _, model, method, args, kwargs = p["args"]
            if model in self.missing:
                return httpx.Response(200, json={"error": {"data": {"message": f"Object {model} doesn't exist"}}})
            return httpx.Response(200, json={"result": self.answer(model, method, args, kwargs)})
        if request.headers.get("authorization") != f"bearer {self.password}":
            return httpx.Response(401, json={"message": "Invalid apikey"})
        _, _, _, model, method = request.url.path.split("/")
        if model in self.missing:
            return httpx.Response(404, json={"message": "the model does not exist"})
        return httpx.Response(200, json=self.answer(model, method, [], body))

    def answer(self, model, method, args, kwargs):
        self.calls.append((model, method))
        if method == "fields_get":
            return {f: {} for f in ("name", "ref", "email", "phone", "city", "country_id", "default_code", "categ_id", "weight")}
        if method == "search_count":
            return 4
        if method == "create":
            return 55 if self.major < 19 else [55]
        if model == "res.partner":
            return [{"id": 3, "name": "Real Supplier", "ref": "SUP-77", "email": False, "phone": "1", "city": False, "country_id": False},
                    {"id": 4, "name": "Azure Interior", "ref": False, "email": False, "phone": "2", "city": False, "country_id": False}]
        if model == "product.template":
            return [{"id": 9, "name": "Real Shampoo", "default_code": "HC-999", "categ_id": [1, "All / Haircare"], "weight": 0.25},
                    {"id": 10, "name": "No reference", "default_code": False, "categ_id": [1, "All / Haircare"], "weight": 0},
                    {"id": 11, "name": "Office chair", "default_code": "FURN-1", "categ_id": [2, "All / Office"], "weight": 9},
                    {"id": 12, "name": "Renamed in Odoo", "default_code": "SK-101", "categ_id": False, "weight": 0}]
        return [{"id": 7}]


def adapter(fake, secret="key"):
    return OdooRpcAdapter("https://odoo.example", "db", "bot", secret, httpx.MockTransport(fake))


@pytest.mark.parametrize(("major", "protocol"), [(17, "JSON-RPC"), (19, "JSON-2")])
def test_real_adapter_imports_records(db, major, protocol):
    fake = FakeOdoo(major)
    info = adapter(fake).test_connection()
    assert info.ok and info.protocol == protocol
    run = OdooService(db, adapter(fake)).sync(db.get(User, 1))
    logs = {x.model: x for x in run["logs"]}
    assert run["ok"] and logs["res.partner"].records_created == 1 and logs["product.template"].records_created == 1
    assert logs["product.template"].status == "partial" and logs["quality.check"].status == "partial"
    assert logs["mrp.production"].records_read == 4
    suppliers = set(db.scalars(select(Supplier.name)))
    assert "Real Supplier" in suppliers and "Azure Interior" not in suppliers
    products = {p.reference: p for p in db.scalars(select(Product))}
    assert "FURN-1" not in products and "1 products outside" in logs["product.template"].message
    assert products["SK-101"].odoo_id == 12 and products["SK-101"].name != "Renamed in Odoo"
    assert adapter(fake).create("product.template", {"name": "x"}) == 55


@pytest.mark.parametrize("major", [17, 19])
def test_wrong_key_gives_a_clear_failure(db, major):
    service = OdooService(db, adapter(FakeOdoo(major), "wrong"))
    run = service.sync(db.get(User, 1))
    assert not run["ok"] and "refused" in run["logs"][0].message and "wrong" not in run["logs"][0].message


def test_only_allowed_models_can_be_written():
    with pytest.raises(RuleViolation):
        adapter(FakeOdoo()).write("res.users", 1, {"login": "x"})


def test_unreachable_server_and_bad_url():
    def down(_):
        raise httpx.ConnectError("no route")
    assert not adapter(down).test_connection().ok
    with pytest.raises(IntegrationError):
        adapter(down).search_count("res.partner")
    with pytest.raises(RuleViolation):
        OdooRpcAdapter("file:///etc/passwd", "db", "u", "k")
