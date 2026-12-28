"""Copilot workflow: choose tools, run them, write the answer, check it.

    question -> [LLM or rules] choose tools -> Python tools read the database -> [LLM or template] text -> number check

The records, figures and sources sent to the user always come from the tools.
"""
import re
from collections.abc import Iterator
from time import perf_counter

from pydantic import ValidationError
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.agents import router
from app.agents.tools import TOOLS, ToolResult, execute
from app.core.config import get_settings
from app.core.db import today, utcnow
from app.core.errors import AppError
from app.core.i18n import current_lang
from app.integrations.ai.base import AIUnavailable
from app.integrations.ai.ollama import OllamaProvider
from app.models import RawMaterial

NUMBER = re.compile(r"\d+(?:[.,\u202f\u00a0 ]\d+)*")
EXAMPLE_BATCH = f"LOT-{today():%Y}-014"
RULED_ONLY = {"simulate_recall", "get_stock_forecast", "get_agent_proposals"}
SUGGESTIONS = {
    "en": ["Analyze the current operational situation and generate an executive report identifying the main production risks, their causes and recommended actions.",
           f"Show the complete traceability of batch {EXAMPLE_BATCH}.", "Which raw materials are below their minimum stock level?",
           "Which materials will run out within 30 days?", "What do the agents propose?",
           "Show me all production batches currently blocked.", "What are the main causes of production delays?", "Which ingredients will expire within 30 days?",
           "Which suppliers have the most delayed deliveries?", "Summarize the production activity this month."],
    "fr": ["Analyse la situation et génère un rapport de direction avec les principaux risques, leurs causes et les actions recommandées.",
           f"Montre la traçabilité complète du lot {EXAMPLE_BATCH}.", "Quelles matières premières sont sous leur stock minimum ?",
           "Quelles matières vont manquer dans 30 jours ?", "Que proposent les agents ?",
           "Quels lots de production sont bloqués ?", "Quelles sont les principales causes de retard de production ?", "Quels ingrédients expirent dans les 30 jours ?",
           "Quels fournisseurs livrent le plus en retard ?", "Résume la production du mois."],
}


def follow_ups(lang: str, used: set[str]) -> list[str]:
    """Three suggested questions that the answer has not covered."""
    fresh = [q for q in SUGGESTIONS[lang] if not used & {name for name, _ in router.route(q, [], [])}]
    return fresh[:3]


def resolve_provider(requested: str | None = None) -> OllamaProvider | None:
    """None means the deterministic demo provider."""
    choice = requested or get_settings().ai_provider
    if choice == "demo":
        return None
    provider = OllamaProvider()
    return provider if provider.available() else None


def _numbers(text: str) -> set[str]:
    """Numbers without separators or leading zeros, so 5,000 and 5000 are equal."""
    found = set()
    for match in NUMBER.findall(text):
        compact = re.sub(r"[\u202f\u00a0 ]", "", match)
        whole = re.fullmatch(r"\d{1,3}(?:,\d{3})+", compact)
        value = compact.replace(",", "") if whole else compact.replace(",", ".")
        found |= {value, *re.split(r"\.", value)} if value.count(".") > 1 else {value}
    return {(v.lstrip("0") or "0").rstrip(".") if "." not in v else f"{float(v):g}" for v in found if v.count(".") <= 1}


def ungrounded_numbers(answer: str, facts: str) -> set[str]:
    return _numbers(answer) - _numbers(facts)


def _facts(results: list[tuple[str, ToolResult]]) -> str:
    """Compact text for the model: summary, figures, first records, risks."""
    lines = []
    for _, r in results:
        lines.append(r.summary)
        lines += [f"- {f['label']}: {f['value']} {f['unit']}".rstrip() for f in r.figures if f["value"] is not None]
        labels = {c["key"]: c["label"] for c in r.columns}
        lines += ["- " + "; ".join(f"{labels[k]}: {v}" for k, v in row.items() if k in labels and v is not None) for row in r.rows[:5]]
        lines += [f"- {x['severity'].upper()} {x['title']}. Cause: {x['cause']}. Impact: {x['impact']}. Action: {x['action']}" for x in r.risks[:4]]
        lines += [f"- Suggested action: {a}" for a in r.recommendations[:3]]
    return "\n".join(lines)


def _payload(lang: str, answer: str, results: list[tuple[str, ToolResult]], meta: dict, advice: list[dict]) -> dict:
    return {
        "answer": answer, "language": lang,
        "figures": [f for _, r in results for f in r.figures],
        "tables": [{"tool": n, "columns": r.columns, "rows": r.rows} for n, r in results if r.rows],
        "charts": [r.chart for _, r in results if r.chart and r.chart["data"]],
        "risks": [x for _, r in results for x in r.risks], "links": [x for _, r in results for x in r.links],
        "recommendations": advice, "sources": sorted({s for _, r in results for s in r.sources}),
        "follow_ups": follow_ups(lang, {name for name, _ in results}), "generated_at": utcnow().isoformat(), **meta,
    }


def _arguments(name: str, picked: dict, question: str) -> dict:
    """Small models invent periods. A number of days is kept only when the user gave one."""
    arguments = {k: v for k, v in picked.items() if k != "days" and k in TOOLS[name].params.model_fields}
    days = router.find_days(question)
    return {**arguments, "days": days} if days and "days" in TOOLS[name].params.model_fields else arguments


def run(db: Session, question: str, history: list[dict], requested: str | None = None) -> Iterator[dict]:
    """Yields progress events, a partial payload when an LLM writes the text, then the final payload."""
    lang = router.detect_language(question, current_lang())
    fr = lang == "fr"
    provider = resolve_provider(requested)
    info = {"name": provider.name if provider else "demo", "model": provider.model if provider else None, "routing": "rules", "narrative": "template", "note": ""}
    yield {"type": "provider", "provider": info["name"], "model": info["model"]}

    if router.is_write_request(question):
        text = ("Je suis en lecture seule : je ne modifie jamais les données ni Odoo. Faites ce changement dans le module concerné, il sera tracé à votre nom."
                if fr else "I am read-only: I never change data or Odoo records. Make this change in the relevant module, where it is logged under your name.")
        yield {"type": "final", "payload": _payload(lang, text, [], {"provider": info, "tools": []}, [])}
        return

    names = list(db.scalars(select(RawMaterial.name).where(RawMaterial.is_utility.is_(False))))
    ruled = router.route(question, [h["content"] for h in history if h["role"] == "user"], names)
    chosen = ruled
    # Why one batch is blocked is a recorded fact: the rules pick the function and the calculated text is the answer.
    # The same goes for a recall, a forecast and the work of the agents: a small model must not guess a lot number or a date.
    recorded = [name for name, arguments in ruled if name in RULED_ONLY or (name == "get_blocked_batches" and "batch_number" in arguments)]
    if provider and not recorded:
        yield {"type": "status", "stage": "selecting"}
        try:
            picked = [(n, _arguments(n, a, question)) for n, a in provider.select_tools(question, history[-4:], [tool.schema() for name, tool in TOOLS.items() if name not in RULED_ONLY]) if n in TOOLS]
            # An explicit batch number in the question is a fact: the model may not change it.
            batch = router.find_batch(question)
            if picked and not (batch and not any(a.get("batch_number", "").upper() == batch for _, a in picked)):
                chosen, info["routing"] = picked, "llm"
        except AIUnavailable as error:
            provider, info["name"], info["model"], info["note"] = None, "demo", None, str(error)

    results: list[tuple[str, ToolResult]] = []
    trace: list[dict] = []
    problems: list[str] = []

    def call(selection):
        for name, arguments in selection:
            yield {"type": "tool", "name": name, "arguments": arguments, "state": "running"}
            started = perf_counter()
            try:
                result = execute(db, name, arguments, lang)
                results.append((name, result))
                rows = len(result.rows) or len(result.risks)
                ok = True
            except AppError as error:
                problems.append(error.message)
                rows, ok = 0, False
            except ValidationError:
                rows, ok = 0, False
            entry = {"name": name, "arguments": arguments, "rows": rows, "ms": round((perf_counter() - started) * 1000), "ok": ok}
            trace.append(entry)
            yield {"type": "tool", "state": "done", **entry}

    yield from call(chosen)
    if not results and info["routing"] == "llm" and ruled:  # the model chose badly: use the rules instead
        info["routing"] = "rules"
        yield from call(ruled)

    if not results:
        text = problems[0] if problems else (
            "Je réponds uniquement à partir des données de production, stock, qualité, fournisseurs et produits. Voici des questions possibles."
            if fr else "I only answer from production, stock, quality, supplier and product data. Here are some questions I can answer.")
        yield {"type": "final", "payload": _payload(lang, text, [], {"provider": info, "tools": trace}, [])}
        return

    answer = " ".join(r.summary for _, r in results)
    advice = [{"text": a, "origin": "rules"} for _, r in results for a in r.recommendations]
    if provider and not recorded:
        # The data is ready: show it now, the text follows a few seconds later.
        yield {"type": "partial", "payload": _payload(lang, "", results, {"provider": info, "tools": trace}, [])}
        facts = _facts(results)
        try:
            narrative = provider.write(question, facts, lang)
            allowed = f"{facts}\n{question}"
            if invented := ungrounded_numbers(narrative.answer, allowed):
                info["note"] = f"Model text rejected: figures not found in the data ({', '.join(sorted(invented)[:4])})."
            else:
                answer, info["narrative"] = narrative.answer, "llm"
                model_advice = [{"text": a, "origin": "llm"} for a in narrative.recommendations if not ungrounded_numbers(a, allowed)]
                advice = model_advice or advice
        except AIUnavailable as error:
            info["note"] = str(error)
    yield {"type": "final", "payload": _payload(lang, answer, results, {"provider": info, "tools": trace}, advice[:6])}
