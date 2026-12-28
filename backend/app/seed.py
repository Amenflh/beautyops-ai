"""Synthetic demo data. Every company, person, formula and limit here is fictional.

    python -m app.seed            fills an empty database
    python -m app.seed --reset    erases the business data and starts again

Dates are relative to today, so the demo always looks current.
"""
import random
import sys
from collections import defaultdict
from datetime import UTC, date, datetime, time, timedelta

from sqlalchemy import select, text
from sqlalchemy.orm import Session

from app.core.config import get_settings
from app.core.db import SessionLocal, today
from app.core.enums import *  # noqa: F403
from app.core.security import hash_password
from app.models import *  # noqa: F403
from app.services.production import STEPS

S = BatchStatus

ROLES = {"admin": "Full access, including users and Odoo settings", "manager": "Runs daily operations"}
USERS = [  # email, name, job, role, active login
    ("admin@beautyops.demo", "Leïla Mansour", "Responsable informatique", "admin"),
    ("manager@beautyops.demo", "Karim Ayari", "Responsable de production", "manager"),
    ("ines.trabelsi@beautyops.demo", "Inès Trabelsi", "Formulatrice R&D", "manager"),
    ("sami.gharbi@beautyops.demo", "Sami Gharbi", "Responsable qualité", "manager"),
    ("nour.jaziri@beautyops.demo", "Nour Jaziri", "Conduite de ligne", "manager"),
    ("youssef.karoui@beautyops.demo", "Youssef Karoui", "Conduite de ligne", "manager"),
]
SUPPLIERS = [  # code, name, country, city, contact, specialty, lead time, probability of late delivery
    ("SUP-01", "Medina Botanicals", "Tunisia", "Nabeul", "Hela Ben Amor", "Huiles et extraits végétaux", 7, 0.10),
    ("SUP-02", "Oléa Chimie Verte", "Tunisia", "Sfax", "Mourad Chaabane", "Dérivés d'olive", 9, 0.12),
    ("SUP-03", "Provence Actifs", "France", "Grasse", "Claire Morel", "Actifs cosmétiques", 18, 0.20),
    ("SUP-04", "BioHyal Labs", "Spain", "Valencia", "Javier Ortega", "Acide hyaluronique et polymères", 21, 0.75),
    ("SUP-05", "Rheinland Care Chemicals", "Germany", "Cologne", "Anja Vogel", "Émulsifiants et tensioactifs", 16, 0.05),
    ("SUP-06", "Adria Ingredients", "Italy", "Bologna", "Paolo Ricci", "Conservateurs et épaississants", 14, 0.45),
    ("SUP-07", "Sahel Fine Chemicals", "Tunisia", "Sousse", "Amira Zouari", "Humectants et bases", 5, 0.08),
    ("SUP-08", "Accra Shea Cooperative", "Ghana", "Accra", "Kofi Mensah", "Beurres végétaux", 32, 0.35),
]
# code: name, INCI, category, supplier, cost TND/kg, shelf life in days, storage, stock left as a multiple of the minimum
MATERIALS = {
    "GLY": ("Glycérine végétale", "Glycerin", "Humectant", 7, 9.5, 720, "15-25 °C", 2.1),
    "HA": ("Hyaluronate de sodium", "Sodium Hyaluronate", "Active", 4, 890, 540, "2-8 °C", 0.12),
    "NIA": ("Niacinamide", "Niacinamide", "Active", 3, 78, 900, "Au sec, 15-25 °C", 1.9),
    "VTC": ("Vitamine C", "Ascorbic Acid", "Active", 3, 96, 365, "À l'abri de la lumière, moins de 20 °C", 1.6),
    "SHE": ("Beurre de karité", "Butyrospermum Parkii Butter", "Emollient", 8, 24, 540, "Moins de 25 °C", 1.7),
    "PPO": ("Huile de figue de Barbarie", "Opuntia Ficus-Indica Seed Oil", "Botanical oil", 1, 620, 365, "À l'abri de la lumière, 10-18 °C", 0.42),
    "SQU": ("Squalane d'olive", "Squalane", "Emollient", 2, 88, 720, "15-25 °C", 2.4),
    "PAN": ("Panthénol", "Panthenol", "Active", 3, 112, 540, "15-25 °C", 1.5),
    "CET": ("Alcool cétéarylique", "Cetearyl Alcohol", "Thickener", 5, 18, 900, "15-25 °C", 2.0),
    "EMU": ("Émulsifiant olive", "Cetearyl Olivate (and) Sorbitan Olivate", "Emulsifier", 5, 64, 720, "15-25 °C", 1.8),
    "PRE": ("Mélange conservateur", "Phenoxyethanol (and) Ethylhexylglycerin", "Preservative", 6, 52, 720, "15-25 °C", 0.81),
    "XAN": ("Gomme xanthane", "Xanthan Gum", "Thickener", 6, 41, 720, "Au sec, 15-25 °C", 2.6),
    "COC": ("Coco-Glucoside", "Coco-Glucoside", "Surfactant", 5, 15, 540, "15-25 °C", 1.4),
    "ARG": ("Huile d'argan", "Argania Spinosa Kernel Oil", "Botanical oil", 1, 145, 450, "À l'abri de la lumière, 10-18 °C", 1.7),
    "ROS": ("Extrait de romarin", "Rosmarinus Officinalis Leaf Extract", "Botanical extract", 1, 134, 365, "À l'abri de la lumière, 10-18 °C", 2.3),
}
FUNCTIONS = {"GLY": ("A", "Humectant"), "HA": ("C", "Hydration"), "NIA": ("C", "Active"), "VTC": ("C", "Antioxidant"), "SHE": ("B", "Emollient"),
             "PPO": ("B", "Emollient"), "SQU": ("B", "Emollient"), "PAN": ("C", "Soothing"), "CET": ("B", "Consistency"), "EMU": ("B", "Emulsifier"),
             "PRE": ("D", "Preservation"), "XAN": ("A", "Texture"), "COC": ("A", "Cleansing"), "ARG": ("B", "Emollient"), "ROS": ("D", "Antioxidant")}
# reference, name, category, client brand, unit size, stage, formula versions (oldest first). Water completes each formula to 100 %.
PRODUCTS = [
    ("SK-101", "Sérum Hydra Rosée", "skincare", "Lumea Paris", 30, "launched",
     [{"HA": .8, "GLY": 5, "PAN": 1, "XAN": .3, "PRE": .9}, {"HA": 1.2, "GLY": 6, "PAN": 1.5, "XAN": .3, "PRE": .9}]),
    ("SK-102", "Sérum Éclat Vitamine C", "skincare", "Lumea Paris", 30, "launched",
     [{"VTC": 8, "GLY": 4, "XAN": .4, "PRE": .9}, {"VTC": 10, "GLY": 5, "HA": .3, "XAN": .4, "PRE": .9}, {"VTC": 12, "GLY": 5, "SQU": 2, "XAN": .4, "PRE": .9}]),
    ("SK-103", "Crème de nuit Figue de Barbarie", "skincare", "Dar Zitouna", 50, "launched",
     [{"PPO": 2, "SHE": 6, "CET": 4, "EMU": 5, "GLY": 4, "PRE": .9}, {"PPO": 3, "SHE": 5, "CET": 3.5, "EMU": 5, "GLY": 4, "ROS": .3, "PRE": .9}]),
    ("SK-104", "Lait corps Velours d'olive", "skincare", "Dar Zitouna", 200, "launched",
     [{"SQU": 4, "SHE": 3, "CET": 2.5, "EMU": 4, "GLY": 5, "PRE": .8}]),
    ("SK-105", "Gel équilibrant Niacinamide 5 %", "skincare", "Nord Skin Lab", 50, "launched",
     [{"NIA": 4, "GLY": 3, "PAN": 1, "XAN": .8, "PRE": .9}, {"NIA": 5, "GLY": 4, "PAN": 1, "XAN": .7, "PRE": .9}]),
    ("HC-201", "Shampooing réparateur Argan", "haircare", "Atelier Boucle", 250, "launched",
     [{"COC": 14, "ARG": 1, "PAN": .5, "GLY": 2, "XAN": .6, "PRE": .9}, {"COC": 12, "ARG": 1.5, "PAN": .8, "GLY": 2, "XAN": .6, "ROS": .2, "PRE": .9}]),
    ("HC-202", "Tonique cuir chevelu Romarin", "haircare", "Atelier Boucle", 100, "launched",
     [{"ROS": 2, "PAN": 1, "GLY": 3, "NIA": 1, "PRE": .8}]),
    ("DC-301", "Baume réparateur Barrière", "dermocosmetics", "Dermalia", 75, "launched",
     [{"SHE": 14, "SQU": 6, "CET": 5, "EMU": 6, "PAN": 4, "PRE": .8}, {"SHE": 12, "SQU": 8, "CET": 5, "EMU": 6, "PAN": 5, "PRE": .8}]),
    ("DC-302", "Crème apaisante SOS", "dermocosmetics", "Dermalia", 40, "stability",
     [{"PAN": 5, "NIA": 2, "SQU": 5, "CET": 3, "EMU": 5, "GLY": 5, "PRE": .8}]),
    ("SK-106", "Huile démaquillante Argan", "skincare", "Nord Skin Lab", 150, "formulation",
     [{"ARG": 18, "SQU": 12, "COC": 8, "EMU": 6, "ROS": .3}]),
]
NOTES = ["Première version du laboratoire.", "Plus d'actif et meilleur toucher après les retours du panel.", "Essai sans hyaluronate pour simplifier la formule."]
# Fictional demo limits: test, category, unit, (min, max) by product family
LIMITS = {
    "serum": [("pH", "physicochemical", "", 5.0, 6.0), ("Viscosity", "physicochemical", "mPa·s", 1500, 3500)],
    "vitc": [("pH", "physicochemical", "", 3.0, 3.5), ("Viscosity", "physicochemical", "mPa·s", 1200, 2800)],
    "cream": [("pH", "physicochemical", "", 5.2, 6.2), ("Viscosity", "physicochemical", "mPa·s", 18000, 32000)],
    "shampoo": [("pH", "physicochemical", "", 5.0, 5.8), ("Viscosity", "physicochemical", "mPa·s", 3500, 7000)],
}
COMMON_LIMITS = [("Total aerobic count", "microbiology", "CFU/g", 0, 100), ("Net fill weight", "packaging", "% of target", 98, 103)]
FAMILY = {"SK-102": "vitc", "SK-101": "serum", "SK-105": "serum", "HC-202": "serum", "HC-201": "shampoo"}
LINES = ["Line A - Emulsions", "Line B - Fluids", "Line C - Haircare"]


def clear(db: Session) -> None:
    db.expunge_all()
    tables = ", ".join(t.name for t in reversed(Base.metadata.sorted_tables))
    db.execute(text(f"TRUNCATE {tables} RESTART IDENTITY CASCADE"))


def seed(db: Session, *, now: date | None = None) -> None:
    rng, T = random.Random(2026), now or today()

    def at(day_offset: float, hour: float = 9) -> datetime:
        moment = datetime.combine(T + timedelta(days=int(day_offset)), time(0), UTC) + timedelta(hours=hour, minutes=rng.randint(0, 50))
        return min(moment, datetime.now(UTC) - timedelta(minutes=rng.randint(4, 50))) if day_offset <= 0 else moment

    # ---- people ----
    roles = {n: Role(name=n, description=d) for n, d in ROLES.items()}
    hashed = hash_password(get_settings().demo_password)
    users = [User(email=e, full_name=n, job_title=j, role=roles[r], hashed_password=hashed) for e, n, j, r in USERS]
    admin, manager, formulator, quality, op1, op2 = users
    db.add_all([*roles.values(), *users])

    # ---- suppliers, materials ----
    suppliers = [
        Supplier(code=c, name=n, country=co, city=ci, contact_name=p, specialty=s, lead_time_days=lt, odoo_id=500 + i,
                 email=f"sales@{n.split()[0].lower().replace('é', 'e')}.example", phone=f"+000 55 01 {i:02d} {i * 7:02d}")
        for i, (c, n, co, ci, p, s, lt, _) in enumerate(SUPPLIERS, 1)
    ]
    late_odds = {s.code: row[7] for s, row in zip(suppliers, SUPPLIERS, strict=True)}
    mats = {
        k: RawMaterial(sku=f"RM-{i:03d}", name=n, inci_name=inci, category=cat, supplier=suppliers[sup - 1], unit_cost=cost, storage_conditions=store, odoo_id=700 + i)
        for i, (k, (n, inci, cat, sup, cost, _, store, _)) in enumerate(MATERIALS.items(), 1)
    }
    water = RawMaterial(sku="UT-001", name="Eau purifiée", inci_name="Aqua", category="Solvent", is_utility=True, description="Produite sur site par la boucle d'eau.")
    db.add_all([*suppliers, *mats.values(), water])

    # ---- products and formulas ----
    products, current = [], {}
    for i, (reference, name, category, brand, size, stage, versions) in enumerate(PRODUCTS):
        launched = stage == "launched"
        p = Product(reference=reference, name=name, category=category, client_brand=brand, unit_size_g=size, development_stage=stage,
                    status="active" if launched else "development", responsible=formulator, odoo_id=900 + i,
                    launch_date=T - timedelta(days=520 - i * 25) if launched else None, created_at=at(-700 + i * 45 if launched else -70 + i * 3),
                    description=f"Produit en marque blanche pour {brand} (client fictif).")
        for v, formula in enumerate(versions, 1):
            if reference == "SK-102":
                status = ["archived", "approved", "in_review"][v - 1]
            else:
                status = ("approved" if v == len(versions) else "archived") if launched else ("in_review" if stage == "stability" else "draft")
            f = Formulation(product=p, version=v, status=status, author=formulator, revision_notes=NOTES[v - 1],
                            created_at=p.created_at + timedelta(days=90 * (v - 1) + 6))
            f.ingredients = [FormulationIngredient(material=mats[k], percentage=pct, phase=FUNCTIONS[k][0], function=FUNCTIONS[k][1]) for k, pct in formula.items()]
            f.ingredients.append(FormulationIngredient(material=water, percentage=round(100 - sum(formula.values()), 3), phase="A", function="Solvent"))
            if status == "approved":
                current[reference] = (p, f, formula)
        products.append(p)
        db.add(p)
    db.flush()

    # ---- batches: 28 historical ones, then 18 recent ones that carry the demo story ----
    plan = []  # number, product, units, start offset, duration, status, extra
    rotation = ["SK-104", "SK-101", "HC-201", "SK-103", "DC-301", "SK-105", "HC-202", "SK-102"]
    for n in range(28):
        start = -345 + round(n * 10.4) + rng.randint(-2, 2)
        plan.append((None, rotation[n % 8], 100 * rng.randint(18 + n // 3, 34 + n // 2), start, rng.randint(5, 8), S.COMPLETED, {}))
    late = lambda days, cause: {"late": days, "cause": cause}  # noqa: E731
    recent = [
        ("SK-104", 3800, -44, 6, S.COMPLETED, {}), ("SK-101", 4200, -41, 6, S.COMPLETED, late(4, "material_shortage")),
        ("HC-201", 3600, -38, 7, S.COMPLETED, {}), ("DC-301", 3000, -34, 6, S.COMPLETED, {}),
        ("SK-105", 4000, -30, 6, S.COMPLETED, late(3, "equipment")), ("SK-103", 2800, -27, 7, S.COMPLETED, late(5, "material_shortage")),
        ("HC-202", 3500, -23, 5, S.COMPLETED, {}), ("SK-104", 4100, -20, 6, S.COMPLETED, late(2, "quality_deviation")),
        ("DC-301", 3200, -9, 7, S.QUALITY_CHECK, {}), ("HC-201", 3900, -5, 8, S.IN_PROGRESS, {"done": 2}),
        ("SK-101", 4500, -4, 7, S.BLOCKED, {"cause": "material_shortage", "blocked": -3}),
        ("SK-105", 3700, -3, 8, S.IN_PROGRESS, {"done": 1}), ("SK-103", 2400, -11, 9, S.QUALITY_CHECK, {}),
        ("SK-102", 5000, -13, 8, S.BLOCKED, {"cause": "quality_deviation", "blocked": -4, "done": 5}),
        ("SK-104", 3600, -8, 7, S.BLOCKED, {"cause": "equipment", "blocked": -5, "done": 2}),
        ("HC-202", 3000, 1, 6, S.PLANNED, {}), ("DC-301", 2600, 4, 7, S.PLANNED, {}), ("HC-201", 3400, 9, 7, S.DRAFT, {}),
    ]
    plan += [(f"LOT-{T:%Y}-{i:03d}", *row) for i, row in enumerate(recent, 1)]

    # Material needs, in time order, give the receipts to create.
    needs = defaultdict(list)
    for index, (_, reference, units, start, _, status, extra) in enumerate(plan):
        issued = status not in (S.PLANNED, S.DRAFT) and extra.get("cause") != "material_shortage" or status == S.COMPLETED
        if issued:
            product, _, formula = current[reference]
            for k, pct in formula.items():
                needs[k].append((index, start, round(units * product.unit_size_g / 1000 * pct / 100, 3)))

    lots, issues = [], defaultdict(list)  # issues: batch index -> [(material key, lot, quantity)]
    movements = []
    for k, (_, _, _, sup, _, shelf, _, multiple) in MATERIALS.items():
        material, supplier, uses = mats[k], suppliers[sup - 1], needs[k]
        total = sum(q for *_, q in uses)
        material.min_stock = max(round(total / 12 * 1.1), 2)
        target = round(material.min_stock * multiple, 1)
        groups = [uses[i::1][:4] for i in range(0, len(uses), 4)]
        for g, group in enumerate(groups):
            last = g == len(groups) - 1
            size = round(sum(q for *_, q in group) + (target if last else 0), 3)
            received = group[0][1] - rng.randint(5, 9)
            delay = rng.randint(3, 14) if rng.random() < late_odds[supplier.code] else -rng.randint(0, 2)
            expiry = {"PAN": 18, "ROS": 26}.get(k, received + shelf) if last else received + shelf
            lot = MaterialLot(
                lot_number=f"{material.sku[3:]}-{(T + timedelta(days=received)):%y%m}-{g + 1:02d}", material=material, supplier=supplier, status="released",
                quantity_ordered=size, quantity_remaining=target if last else 0, expected_date=T + timedelta(days=received - delay),
                received_date=T + timedelta(days=received), expiry_date=T + timedelta(days=expiry), certificate_ref=f"COA-{rng.randint(10000, 99999)}",
            )
            lots.append(lot)
            movements.append((lot, "receipt", size, at(received, 8), None, manager, "Réception de marchandise"))
            for index, start, q in group:
                issues[index].append((k, lot, q))
                movements.append((lot, "consumption", -q, at(start, 7), index, op1, "Sortie pour la production"))

    def extra_lot(k, number, status, ordered, left, expected, received, expiry, sup=None):
        lot = MaterialLot(lot_number=number, material=mats[k], supplier=sup or mats[k].supplier, status=status, quantity_ordered=ordered, quantity_remaining=left,
                          expected_date=T + timedelta(days=expected), received_date=None if received is None else T + timedelta(days=received),
                          expiry_date=T + timedelta(days=expiry), certificate_ref="" if received is None else f"COA-{rng.randint(10000, 99999)}")
        lots.append(lot)
        if received is not None:
            movements.append((lot, "receipt", ordered, at(received, 8), None, manager, "Réception de marchandise"))
            if ordered != left:
                movements.append((lot, "scrap", round(left - ordered, 3), at(received + 40, 15), None, quality, "Échantillons et pertes de manipulation"))

    extra_lot("ROS", "015-EXP-01", "released", 9, 6.4, -380, -378, -12)
    extra_lot("PPO", "006-EXP-01", "released", 5, 3.2, -375, -372, -6)
    extra_lot("GLY", "001-QRT-01", "quarantine", 60, 60, -6, -5, 700)
    extra_lot("HA", "002-REJ-01", "rejected", 4, 4, -70, -58, 400)
    extra_lot("HA", "002-DUE-01", "expected", 12, 0, -9, None, 520)
    extra_lot("PPO", "006-DUE-01", "expected", 14, 0, -2, None, 350)
    extra_lot("PRE", "011-DUE-01", "expected", 40, 0, 6, None, 700)
    db.add_all(lots)

    reasons = {
        "material_shortage": "Il n'y a pas assez d'hyaluronate de sodium. La livraison 002-DUE-01 de BioHyal Labs n'est pas arrivée.",
        "quality_deviation": "pH du vrac hors de la plage attendue. Lot en attente de la décision qualité.",
        "equipment": "Joint de l'homogénéisateur défaillant sur la ligne A. Pièce commandée.",
    }
    batches, legacy = [], defaultdict(int)
    orders = 0
    for index, (number, reference, units, start, duration, status, extra) in enumerate(plan):
        product, formulation, formula = current[reference]
        begins, ends = T + timedelta(days=start), T + timedelta(days=start + duration)
        if number is None:
            legacy[f"{begins:%y%m}"] += 1
            number = f"PB-{begins:%y%m}-{legacy[f'{begins:%y%m}']:02d}"
            if rng.random() < 0.22:
                extra = late(rng.randint(2, 6), rng.choice(["material_shortage", "material_shortage", "equipment", "planning", "quality_deviation"]))
        orders += 1
        operator = op1 if index % 2 else op2
        started = bool(issues[index])
        completed = at(start + duration + extra.get("late", -rng.randint(0, 1)), 16) if status == S.COMPLETED else None
        blocked = status == S.BLOCKED
        batch = ProductionBatch(
            batch_number=number, status=status, planned_quantity=units, planned_start=begins, planned_end=ends,
            order=ProductionOrder(order_number=f"PO-{T:%Y}-{orders:03d}", product=product, formulation=formulation, quantity=units, due_date=ends + timedelta(days=2), created_by_id=manager.id),
            actual_quantity=round(units * rng.uniform(0.955, 0.995)) if completed else None,
            started_at=at(start, 7) if started else None, completed_at=completed, operator=operator,
            production_line=LINES[2] if reference.startswith("HC") else LINES[0] if FAMILY.get(reference) is None else LINES[1],
            delay_cause=extra.get("cause"), block_reason=reasons[extra["cause"]] if blocked else "", blocked_at=at(extra["blocked"], 14) if blocked else None,
            created_at=at(start - 12, 10),
        )
        if started:
            batch.materials = [BatchMaterial(material=mats[k], lot=lot, quantity_planned=q, quantity_consumed=q) for k, lot, q in issues[index]]
        else:
            batch.materials = [BatchMaterial(material=mats[k], quantity_planned=round(units * product.unit_size_g / 1000 * p / 100, 3)) for k, p in formula.items()]
        done = 5 if status in (S.COMPLETED, S.QUALITY_CHECK) else extra.get("done", 0)
        for n, name in enumerate(STEPS, 1):
            state = "done" if n <= done else ("blocked" if blocked else "in_progress") if n == done + 1 and started else "pending"
            span = max(duration - 2, 2) / 5
            batch.steps.append(ProductionStep(
                sequence=n, name=name, status=state, operator=operator if state != "pending" else None,
                started_at=at(start + (n - 1) * span, 8) if state != "pending" else None, completed_at=at(start + n * span, 12) if state == "done" else None,
            ))
        batches.append(batch)
    db.add_all(batches)
    db.flush()
    for lot, kind, q, when, index, user, note in movements:
        batch = batches[index] if index is not None else None
        db.add(StockMovement(material_id=lot.material_id, lot_id=lot.id, batch_id=batch.id if batch else None, user_id=user.id,
                             movement_type=kind, quantity=q, occurred_at=when, note=f"Sortie pour {batch.batch_number}" if batch else note))

    # ---- quality ----
    by_number, qc, nc = {b.batch_number: b for b in batches}, 0, 0
    year = f"{T:%Y}"

    def inspect(batch, limit, value, status, when, comments=""):
        nonlocal qc
        qc += 1
        test, category, unit, low, high = limit
        decided = status in ("passed", "failed")
        item = QualityInspection(reference=f"QC-{year}-{qc:04d}", batch=batch, test_category=category, test_name=test, unit=unit, expected_min=low, expected_max=high,
                                 measured_value=value, status=status, comments=comments, inspector=quality, inspected_at=when,
                                 validated_by=quality if decided else None, validated_at=when + timedelta(hours=2) if decided else None)
        db.add(item)
        return item

    def report(batch, inspection, category, severity, status, description, when, resolution="", closed=None, actions=()):
        nonlocal nc
        nc += 1
        db.add(NonConformity(
            reference=f"NC-{year}-{nc:03d}", batch=batch, inspection=inspection, category=category, severity=severity, status=status, description=description,
            detected_at=when, resolved_at=closed, resolution=resolution, reported_by=quality,
            actions=[CorrectiveAction(description=d, owner=o, due_date=due, status=st, completed_at=closed if st == "done" else None) for d, o, due, st in actions],
        ))

    history = {  # position of a past batch -> its deviation
        2: ("Viscosity", "out_of_spec", "minor", "Viscosité légèrement sous la plage sur le premier échantillon.", "Nouveau mélange de 20 minutes, second échantillon conforme."),
        5: ("Net fill weight", "packaging", "minor", "Pots sous-remplis en début de série.", "Pompe de remplissage recalibrée."),
        8: (None, "documentation", "minor", "Signature manquante sur la fiche de pesée.", "Fiche complétée et vérifiée."),
        11: ("Net fill weight", "packaging", "major", "Dérive du poids de remplissage sur la buse 3.", "Buse remplacée, lot entièrement repesé."),
        14: (None, "raw_material", "major", "Beurre de karité livré avec une odeur inhabituelle.", "Lot retourné, remplacement contrôlé."),
        17: ("Viscosity", "out_of_spec", "major", "Viscosité au-dessus de la plage après refroidissement.", "Vitesse de refroidissement corrigée dans l'instruction."),
        20: ("Total aerobic count", "contamination", "critical", "Comptage au-dessus de la limite sur un échantillon.", "Ligne désinfectée, trois nouveaux échantillons conformes."),
        23: (None, "process", "minor", "Temps de mélange plus court que l'instruction.", "Rappel fait à l'équipe."),
        26: ("Net fill weight", "packaging", "minor", "Étiquette mal alignée sur 2 cartons.", "Cartons triés."),
        35: ("pH", "out_of_spec", "major", "pH légèrement au-dessus de la plage avant ajustement.", "pH ajusté, nouvelle mesure conforme."),
    }
    for index, batch in enumerate(batches):
        if batch.status == S.COMPLETED or batch.batch_number == f"LOT-{year}-014":
            limits = LIMITS[FAMILY.get(batch.order.product.reference, "cream")] + COMMON_LIMITS
            finished = batch.completed_at or at(-5, 10)
            deviation = history.get(index)
            for limit in limits:
                low, high = limit[3], limit[4]
                value = round(rng.uniform(low + (high - low) * .15, high - (high - low) * .2), 2 if high < 20 else 0)
                when = finished - timedelta(hours=rng.randint(18, 40))
                if batch.batch_number.endswith("-014") and limit[0] == "pH" and batch.status == S.BLOCKED:
                    failed = inspect(batch, limit, 4.12, "failed", at(-4, 9), "Deux échantillons donnent le même résultat.")
                    report(batch, failed, "out_of_spec", "critical", "investigating",
                           "pH du vrac mesuré à 4,12 pour une plage attendue de 3,0 à 3,5.", at(-4, 13),
                           actions=[("Comparer la fiche de pesée de l'acide ascorbique au lot utilisé", op1, T - timedelta(days=1), "in_progress"),
                                    ("Essai d'ajustement du pH en laboratoire sur 1 kg", formulator, T + timedelta(days=2), "open")])
                elif batch.batch_number.endswith("-014") and batch.status == S.BLOCKED and limit[1] in ("microbiology", "packaging"):
                    inspect(batch, limit, None, "pending", at(-4, 9), "En attente de la clôture de l'écart de pH.")
                elif deviation and deviation[0] == limit[0]:
                    bad = round(high * 1.06 if "au-dessus" in deviation[3] else low * 0.95 if low else high * 1.4, 2 if high < 20 else 0)
                    failed = inspect(batch, limit, bad, "failed", when - timedelta(hours=8))
                    inspect(batch, limit, value, "passed", when, "Seconde mesure après correction.")
                    report(batch, failed, *deviation[1:3], "resolved", deviation[3], when - timedelta(hours=7), deviation[4], when + timedelta(hours=3),
                           [(deviation[4], op2, when.date() + timedelta(days=3), "done")])
                else:
                    inspect(batch, limit, value, "passed", when)
            if deviation and deviation[0] is None:
                when = finished - timedelta(days=2)
                report(batch, None, *deviation[1:3], "resolved", deviation[3], when, deviation[4], when + timedelta(days=1), [(deviation[4], op1, when.date() + timedelta(days=4), "done")])
        elif batch.status == S.QUALITY_CHECK:
            limits = LIMITS["cream"] + COMMON_LIMITS
            inspect(batch, limits[0], 5.7, "passed", at(-2, 9))
            if batch.batch_number.endswith("-013"):
                inspect(batch, limits[1], 31800, "requires_review", at(-1, 11), "Proche de la limite haute, seconde lecture demandée.")
            else:
                inspect(batch, limits[1], None, "pending", at(-1, 11))
            inspect(batch, limits[2], None, "pending", at(-1, 12), "Boîtes en incubation.")
            inspect(batch, limits[3], None, "pending", at(0, 8))
    held = by_number[f"LOT-{year}-015"]
    report(held, None, "process", "major", "open", "Émulsion arrêtée par un joint d'homogénéisateur défaillant. Vrac conservé sous azote.", at(-5, 14),
           actions=[("Remplacer le joint et faire un essai à l'eau", op2, T + timedelta(days=1), "open")])
    db.flush()

    # ---- documents ----
    def document(title, kind, body, **parent):
        content = f"{title}\nDOCUMENT DE DÉMO SYNTHÉTIQUE - aucune donnée réelle d'entreprise\n\n{body}\n".encode()
        db.add(Document(title=title, doc_type=kind, file_name=title.lower().replace(" ", "-") + ".txt", size_bytes=len(content), content=content, uploaded_by=quality, **parent))

    for p in products:
        document(f"Fiche technique {p.reference}", "Specification", f"Produit : {p.name}\nClient : {p.client_brand}\nContenance : {p.unit_size_g:g} g", product_id=p.id)
        if p.status == "active":
            document(f"Protocole de stabilité {p.reference}", "Quality", "Stockage à 4, 25 et 40 °C. Contrôles à 0, 1, 2 et 3 mois.", product_id=p.id)
    for b in batches[-18:]:
        lines = "\n".join(f"- {m.material.name}: {m.quantity_planned:g} kg" for m in b.materials)
        document(f"Dossier de fabrication {b.batch_number}", "Batch record", f"Produit : {b.order.product.name}\nPrévu : {b.planned_quantity} unités\nMatières :\n{lines}", batch_id=b.id)

    # ---- activity ----
    def note(user, action, kind, id_, description, when):
        db.add(ActivityLog(user_id=user.id, action=action, entity_type=kind, entity_id=id_, description=description, created_at=when))

    for b in batches[-18:]:
        note(manager, "created", "batch", b.id, f"Created batch {b.batch_number} for {b.order.product.name}", b.created_at)
        if b.started_at:
            note(b.operator, "status_changed", "batch", b.id, f"Batch {b.batch_number} started", b.started_at)
        if b.completed_at:
            note(quality, "status_changed", "batch", b.id, f"Batch {b.batch_number} released", b.completed_at)
        if b.blocked_at:
            note(quality, "status_changed", "batch", b.id, f"Batch {b.batch_number} blocked: {b.delay_cause.replace('_', ' ')}", b.blocked_at)
    for p in products:
        for f in p.formulations:
            note(formulator, "formulation_created", "product", p.id, f"Added formulation v{f.version} to {p.name}", f.created_at)
    note(formulator, "formulation_status", "product", products[1].id, "Formulation v3 of Sérum Éclat Vitamine C set to in review", at(-2, 15))
    note(quality, "inspection_validated", "batch", by_number[f"LOT-{year}-013"].id, f"LOT-{year}-013: viscosity needs a second reading", at(-1, 14))
    note(manager, "received", "material", mats["GLY"].id, "Received 60 kg of Glycérine végétale in quarantine", at(-5, 9))
    note(manager, "updated", "material", mats["HA"].id, "Reminder sent to BioHyal Labs for delivery 002-DUE-01", at(0, 7))

    # ---- Odoo: demo mode with a short, clearly simulated history ----
    settings = get_settings()
    db.add(OdooSettings(id=1, mode="demo", url=settings.odoo_url, database=settings.odoo_db, username=settings.odoo_username))
    for offset in (-3, -1):
        for model, read in (("res.partner", 8), ("product.template", 10), ("mrp.production", 18)):
            when = at(offset, 6)
            db.add(OdooSyncLog(run_id=f"seed{offset}", mode="demo", model=model, status="success", records_read=read, started_at=when,
                               finished_at=when + timedelta(seconds=2), message="Simulated: no Odoo server was contacted.", triggered_by=admin))
    db.flush()


def main() -> None:
    with SessionLocal() as db:
        if "--reset" in sys.argv:
            clear(db)
        elif db.scalar(select(User.id).limit(1)):
            print("Database already filled. Use --reset to start again.")
            return
        seed(db)
        db.commit()
        print("Demo data ready.")


if __name__ == "__main__":
    main()
