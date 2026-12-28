"""Deterministic tool selection, in English and French.

Used by the demo provider, and as a safety net when the local LLM picks no valid tool.
"""
import re

from app.core.db import today
from app.core.i18n import plain

BATCH = re.compile(r"\b(LOT|PB)[-\s]?(\d{4})[-\s]?(\d{2,3})\b", re.I)
SHORT_BATCH = re.compile(r"\b(?:batch|lot)\s*(?:n[o°]?\s*)?#?(\d{1,3})\b", re.I)
# A supplier lot (001-2601-01) is not a production batch (LOT-2026-001).
MATERIAL_LOT = re.compile(r"\b\d{3}-(?:\d{4}|[A-Z]{3})-\d{2}\b", re.I)
PERIOD = re.compile(r"(\d{1,3})\s*(?:(?:derni[eè]re?s?|prochaine?s?|last|past|next)\s+)?(days?|jours?|j|weeks?|semaines?|months?|mois)\b", re.I)
FRENCH = re.compile(
    r"\b(quel(?:le)?s?|est|sont|les|des|du|une|mois|matieres?|lots? bloques?|montre|donne|resume|genere|combien|pourquoi|analyse[rz]?|fournisseurs?|qualite|retards?|rappeler|faut-il|que|qui|bonjour|dans|et|le|la|un|sur|pour|statut)\b")
ENGLISH = re.compile(r"\b(what|which|how|why|who|when|show|the|is|are|do|does|we|of|in|for|my|all|list|batch(?:es)?|materials?|suppliers?)\b")
WRITE = re.compile(r"^(?:please |can you |could you |peux-tu |pouvez-vous |merci de )?"
                   r"(delete|remove|erase|modify|edit|update|approve|unblock|cancel|supprime|efface|modifie|approuve|debloque|annule|valide|change|ajoute|mets)", re.I)
# The first rule that matches wins, so the most specific ones come first.
RULES: list[tuple[str, str]] = [
    ("get_agent_proposals", r"\bagents?\b|\bpropos(?:al|ition)s?\b|automation|automatisation"),
    ("get_stock_forecast", r"forecast|prevision|predict|run(?:s|ning)? out|(?:will|vont|va) (?:be )?(?:short|missing|manquer)|(?:will|vont|va) .*(?:epuise|rupture)"),
    ("generate_executive_report", r"executive|rapport|report|situation|overall|global|main (production )?risks?|principaux risques|synthese|briefing"),
    ("get_production_delays", r"(cause|reason|why|raison|pourquoi).*(delay|late|retard)|(delay|retard).*(cause|reason|raison)"),
    ("get_supplier_performance", r"supplier|vendor|fournisseur|deliver(y|ies)|livraison"),
    ("get_expiring_materials", r"expir|perim|peremption|shelf life"),
    ("get_low_stock_materials", r"(below|under|low|minimum|shortage|critical|sous|rupture|manque|faible|critique).*(stock|level|material|matiere|seuil|minimum)|(stock|material|matiere).*(below|low|minimum|critical|sous|rupture|faible|critique)|reorder|shortage|rupture"),
    ("get_blocked_batches", r"block|bloqu|on hold|en attente de deblocage"),
    ("get_quality_inspections", r"quality|inspection|qualite|controle|conform|\bph\b|viscosity|viscosite|\bqc\b|\btests?\b"),
    ("get_product_development", r"(product|formul|produit).*(develop|draft|review|approv)|(develop).*(product|produit|formul)|r&d|formulation"),
    ("get_production_overview", r"production|batch|\blots?\b|manufactur|fabrication|output|units|unites"),
    ("get_inventory_status", r"inventory|stock|raw material|matiere|ingredient|inventaire"),
]


def detect_language(text: str, default: str = "en") -> str:
    """default: the language of the interface, for a question such as "stock LOT-2026-014"."""
    words = plain(text)
    french = len(FRENCH.findall(words))
    if french >= 2:
        return "fr"
    # One French word or an accent can come from a material name inside an English question.
    if ENGLISH.search(words):
        return "en"
    return "fr" if french or re.search(r"[éèêàçù]", text) else default


def is_write_request(text: str) -> bool:
    return bool(WRITE.match(plain(text).strip()))


def find_batch(text: str) -> str | None:
    if m := BATCH.search(text):
        return f"{m[1].upper()}-{m[2]}-{m[3]}"
    if m := SHORT_BATCH.search(MATERIAL_LOT.sub("", text)):
        return f"LOT-{today():%Y}-{int(m[1]):03d}"
    return None


def find_days(text: str) -> int | None:
    if m := PERIOD.search(text):
        factor = 7 if m[2].lower().startswith(("week", "semaine")) else 30 if m[2].lower().startswith(("month", "mois")) else 1
        return max(1, min(int(m[1]) * factor, 730))
    text = plain(text)
    if re.search(r"this month|ce mois|month's|du mois", text):
        return today().day
    if re.search(r"this week|cette semaine", text):
        return 7
    if re.search(r"this year|cette annee", text):
        return today().timetuple().tm_yday
    return None


def route(question: str, history: list[str], material_names: list[str]) -> list[tuple[str, dict]]:
    """Tools to run for a question. An empty list means the question is out of scope."""
    text, batch = plain(question), find_batch(question)
    if lot := MATERIAL_LOT.search(question):
        return [("simulate_recall", {"lot_number": lot[0].upper()})]
    if batch is None and re.search(r"\b(it|this batch|that batch|ce lot|same batch)\b", text):
        batch = next((b for h in reversed(history) if (b := find_batch(h))), None)
    if batch:
        if re.search(r"block|bloqu|on hold", text):
            return [("get_blocked_batches", {"batch_number": batch})]
        if re.search(r"quality|inspection|qualite|controle|\bph\b|\btests?\b", text):
            return [("get_quality_inspections", {"batch_number": batch})]
        return [("get_batch_traceability", {"batch_number": batch})]
    name = next((n for n in material_names if plain(n) in text), None)
    for tool, pattern in RULES:
        if re.search(pattern, text):
            if name and tool in ("get_low_stock_materials", "get_inventory_status"):
                return [("get_inventory_status", {"search": name})]
            days = find_days(question)
            takes_days = tool in ("generate_executive_report", "get_production_delays", "get_supplier_performance", "get_expiring_materials", "get_production_overview")
            if tool == "get_stock_forecast":
                return [(tool, {"days": min(90, max(14, days))} if days else {})]
            return [(tool, {"days": days} if days and takes_days else {})]
    return [("get_inventory_status", {"search": name})] if name else []
