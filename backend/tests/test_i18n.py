import re

from app.core.i18n import RULES, to_french


def test_every_rule_keeps_its_values():
    for english, french in RULES:
        assert set(re.findall(r"\{\d\}", english)) == set(re.findall(r"\{\d\}", french)), english


def test_french_sentences():
    assert to_french("Batch LOT-2026-011 blocked: material shortage") == "Lot LOT-2026-011 bloqué : rupture de matière"
    assert to_french("Formulation v3 of Sérum X set to in review") == "Formule v3 de Sérum X : en revue"
    assert to_french("Simulated: no Odoo server was contacted.") == "Simulé : aucun serveur Odoo n'a été contacté."
    assert to_french("Unknown sentence") == "Unknown sentence"


def test_language_follows_the_cookie(manager):
    def message(lang):
        return manager.get("/api/production/batches/999999", headers={"Cookie": f"beautyops_lang={lang}"}).json()["detail"]
    assert "introuvable" in message("fr")
    assert "not found" in message("en")


def test_no_english_left_in_french_activity_and_risks(manager):
    body = manager.get("/api/dashboard/overview", headers={"Cookie": "beautyops_lang=fr"}).json()
    texts = [a["description"] for a in body["activities"]] + [r["title"] for r in body["risks"]]
    assert texts and not [x for x in texts if re.search(r"\b(batch|released|started|blocked|moved|added|updated|for|the|is)\b", x, re.I)]


def test_chart_labels_follow_the_language(manager):
    def labels(lang):
        body = manager.get("/api/dashboard/overview?start=2026-08-01&end=2026-12-15", headers={"Cookie": f"beautyops_lang={lang}"}).json()
        return [p["label"] for p in body["production_volume"]]
    assert labels("fr") == ["août 26", "sept. 26", "oct. 26", "nov. 26", "déc. 26"]
    assert labels("en") == ["Aug 26", "Sep 26", "Oct 26", "Nov 26", "Dec 26"]
