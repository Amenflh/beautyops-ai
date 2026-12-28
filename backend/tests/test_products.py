import pytest

PRODUCT = {"reference": "SK-900", "name": "Test Cream", "category": "skincare", "unit_size_g": 50}


@pytest.fixture
def ids(manager):
    return {i["name"]: i["id"] for i in manager.get("/api/inventory/ingredients").json()}


def formula(ids, water=94.0):
    return {"revision_notes": "Trial", "ingredients": [
        {"material_id": ids["Eau purifiée"], "percentage": water}, {"material_id": ids["Glycérine végétale"], "percentage": 6, "phase": "A"}]}


def test_catalogue(manager):
    page = manager.get("/api/products", params={"size": 50}).json()
    assert page["total"] == 10
    assert manager.get("/api/products", params={"category": "haircare"}).json()["total"] == 2


def test_every_seeded_formula_totals_100(manager):
    for product in manager.get("/api/products", params={"size": 50}).json()["items"]:
        for version in manager.get(f"/api/products/{product['id']}").json()["formulations"]:
            assert version["total_percentage"] == 100


def test_formulation_versions(manager, ids):
    product = manager.post("/api/products", json=PRODUCT).json()
    url = f"/api/products/{product['id']}/formulations"
    first = manager.post(url, json=formula(ids)).json()
    second = manager.post(url, json=formula(ids)).json()
    assert (first["version"], second["version"], second["status"]) == (1, 2, "draft")

    def move(f, status):
        return manager.patch(f"/api/formulations/{f['id']}", json={"status": status})

    assert move(first, "approved").status_code == 422  # must be reviewed first
    for f in (first, second):
        assert move(f, "in_review").status_code == 200 and move(f, "approved").status_code == 200
    versions = manager.get(f"/api/products/{product['id']}").json()["formulations"]
    assert {v["version"]: v["status"] for v in versions} == {1: "archived", 2: "approved"}


def test_composition_must_total_100(manager, ids):
    product = manager.post("/api/products", json=PRODUCT).json()
    response = manager.post(f"/api/products/{product['id']}/formulations", json=formula(ids, water=90))
    assert response.status_code == 422 and "100 %" in response.text


def test_documents_can_be_added_and_read(manager):
    product = manager.post("/api/products", json=PRODUCT).json()["id"]
    files = {"file": ("../../note.txt", b"hello", "text/plain")}
    document = manager.post("/api/documents", files=files, data={"title": "Lab note", "product_id": product}).json()
    assert document["file_name"] == "note.txt"
    assert manager.get(f"/api/documents/{document['id']}").content == b"hello"
    bad = manager.post("/api/documents", files={"file": ("a.html", b"<script>", "text/html")}, data={"title": "Bad", "product_id": product})
    assert bad.status_code == 422
