"""Real Odoo connector over the external API.

Odoo 19 and later use the JSON-2 API (bearer API key). Earlier versions use JSON-RPC, which accepts an
API key in place of the password. The version is read from the server.
"""
from typing import Any
from urllib.parse import urlsplit

import httpx

from app.core.errors import IntegrationError, RuleViolation
from app.integrations.odoo.base import ConnectionInfo, check_writable

TIMEOUT = httpx.Timeout(20, connect=5)
JSON2_SINCE = 19


class OdooRpcAdapter:
    mode = "odoo"

    def __init__(self, url: str, database: str, username: str, secret: str, transport: httpx.BaseTransport | None = None):
        if urlsplit(url).scheme not in ("http", "https") or not urlsplit(url).netloc:
            raise RuleViolation("The Odoo URL must start with http:// or https://.")
        if not (database and username and secret):
            raise RuleViolation("Fill in the database, the username and the API key first.")
        self._database, self._username, self._secret = database, username, secret
        self._http = httpx.Client(base_url=url.rstrip("/"), timeout=TIMEOUT, transport=transport)
        self._uid: int | None = None
        self._major: int | None = None
        self.version: str | None = None

    # ---- transport ----
    def _post(self, path: str, body: dict, headers: dict | None = None) -> Any:
        try:
            response = self._http.post(path, json=body, headers=headers)
        except httpx.TimeoutException as error:
            raise IntegrationError("Odoo did not answer in time.") from error
        except httpx.HTTPError as error:
            raise IntegrationError("Odoo cannot be reached at this address.") from error
        if response.status_code in (401, 403):
            raise IntegrationError("Odoo refused the credentials or the access rights.")
        try:
            data = response.json()
        except ValueError as error:
            raise IntegrationError(f"This address did not answer like an Odoo server (HTTP {response.status_code}).") from error
        if response.is_error:
            raise IntegrationError(self._reason(data, response.status_code))
        return data

    @staticmethod
    def _reason(error: Any, status: int | str = "") -> str:
        detail = error.get("data", error) if isinstance(error, dict) else {}
        text = (detail.get("message") if isinstance(detail, dict) else "") or "unknown error"
        return f"Odoo error {status}: {str(text).splitlines()[0][:200]}".replace("  ", " ")

    def _rpc(self, service: str, method: str, *args) -> Any:
        data = self._post("/jsonrpc", {"jsonrpc": "2.0", "method": "call", "id": 1, "params": {"service": service, "method": method, "args": list(args)}})
        if "error" in data:
            raise IntegrationError(self._reason(data["error"]))
        return data.get("result")

    def _connect(self) -> None:
        if self._major is not None:
            return
        info = self._post("/web/webclient/version_info", {"jsonrpc": "2.0", "method": "call", "params": {}}).get("result") or {}
        version = info.get("server_version_info") or []
        if not version:
            raise IntegrationError("This address did not answer like an Odoo server.")
        digits = "".join(c for c in str(version[0]) if c.isdigit())  # "saas~18" on Odoo Online
        self.version, major = info.get("server_version"), int(digits or 0)
        if major < JSON2_SINCE:
            self._uid = self._rpc("common", "authenticate", self._database, self._username, self._secret, {})
            if not self._uid:
                raise IntegrationError("Odoo refused these credentials.")
        self._major = major

    def _call(self, model: str, method: str, args: list, kwargs: dict) -> Any:
        """args are for JSON-RPC, JSON-2 only accepts named arguments."""
        self._connect()
        if self._major >= JSON2_SINCE:
            return self._post(f"/json/2/{model}/{method}", kwargs, {"Authorization": f"bearer {self._secret}", "X-Odoo-Database": self._database})
        extra = {k: v for k, v in kwargs.items() if k in ("fields", "limit", "attributes", "order")} if not args or method != "create" else {}
        return self._rpc("object", "execute_kw", self._database, self._uid, self._secret, model, method, args, extra)

    # ---- adapter ----
    def test_connection(self) -> ConnectionInfo:
        try:
            self._connect()
            self._call("res.users", "search_read", [[["login", "=", self._username]]], {"domain": [["login", "=", self._username]], "fields": ["id"], "limit": 1})
        except IntegrationError as error:
            return ConnectionInfo(False, error.message, self.version)
        protocol = "JSON-2" if self._major >= JSON2_SINCE else "JSON-RPC"
        return ConnectionInfo(True, f"Connected to Odoo {self.version} over {protocol}.", self.version, protocol)

    def fields(self, model: str) -> set[str] | None:
        self._connect()
        try:
            return set(self._call(model, "fields_get", [], {"attributes": ["type"]}))
        except IntegrationError:
            return None

    def search_read(self, model, domain, fields, limit=500):
        return self._call(model, "search_read", [domain], {"domain": domain, "fields": fields, "limit": limit})

    def search_count(self, model):
        return self._call(model, "search_count", [[]], {"domain": []})

    def create(self, model, values):
        check_writable(model)
        created = self._call(model, "create", [values], {"vals_list": [values]})
        return created[0] if isinstance(created, list) else created

    def write(self, model, record_id, values):
        check_writable(model)
        self._call(model, "write", [[record_id], values], {"ids": [record_id], "vals": values})
