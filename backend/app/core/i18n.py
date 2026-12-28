"""French version of the messages written by the API.

The code and the database keep one English source text. It is translated when a response leaves,
for browsers whose `beautyops_lang` cookie is "fr". Text typed by users is never touched.
"""
import re
import unicodedata
from contextvars import ContextVar
from datetime import date
from http.cookies import SimpleCookie
from typing import Annotated

from pydantic import PlainSerializer
from starlette.types import ASGIApp, Receive, Scope, Send

COOKIE = "beautyops_lang"
_lang: ContextVar[str] = ContextVar("lang", default="en")

WORDS = {
    # statuses
    "draft": "brouillon", "planned": "planifié", "in progress": "en cours", "quality check": "contrôle qualité", "completed": "terminé", "blocked": "bloqué", "cancelled": "annulé",
    "pending": "en attente", "passed": "conforme", "failed": "non conforme", "requires review": "à revoir", "in review": "en revue", "approved": "approuvée", "archived": "archivée",
    "open": "ouverte", "investigating": "en analyse", "resolved": "résolue", "done": "faite", "released": "libéré", "quarantine": "quarantaine", "rejected": "refusé", "expected": "attendu",
    "material shortage": "rupture de matière", "quality deviation": "écart qualité", "equipment": "équipement", "planning": "planification", "not recorded": "cause non renseignée",
    "minor": "mineure", "major": "majeure", "critical": "critique", "demo": "démo", "inside": "dans", "outside": "hors de",
    "Receipt": "Réception", "Consumption": "Consommation", "Adjustment": "Ajustement", "Scrap": "Rebut",
    # production steps, lines and tests
    "Weighing and dispensing": "Pesée et distribution", "Phase heating and mixing": "Chauffe et mélange des phases", "Emulsification": "Émulsion",
    "Cooling and actives addition": "Refroidissement et ajout des actifs", "Filling and packaging": "Remplissage et conditionnement",
    "Viscosity": "Viscosité", "Total aerobic count": "Germes aérobies totaux", "Net fill weight": "Poids net de remplissage",
}
_ANY_CASE = {k.lower(): v for k, v in WORDS.items()}

# English template, French template. {0}, {1}… stand for the same values in both.
RULES = [
    # activity log
    ("Added raw material {0} ({1})", "Matière première {0} ({1}) ajoutée"), ("Updated raw material {0}", "Matière première {0} modifiée"),
    ("{0} of {1} on {2}, lot {3}", "{0} de {1} sur {2}, lot {3}"), ("Received {0} of {1} in quarantine", "Réception de {0} de {1}, en quarantaine"), ("Received {0} of {1}, lot {2}", "Réception de {0} de {1}, lot {2}"), ("Received {0} in quarantine", "Réception de {0}, en quarantaine"), ("Received {0}, lot {1}", "Réception de {0}, lot {1}"),
    ("Lot {0} set to {1}", "Lot {0} : {1}"), ("Created batch {0} for {1}", "Lot {0} créé pour {1}"), ("Batch {0} moved to {1}", "Lot {0} : {1}"), ("Batch {0} released, now {1}", "Lot {0} débloqué : {1}"),
    ("Batch {0} started", "Fabrication du lot {0} démarrée"), ("Batch {0} released", "Lot {0} libéré"), ("Batch {0} blocked: {1}", "Lot {0} bloqué : {1}"),
    ("Created product {0}", "Produit {0} créé"), ("Updated product {0}", "Produit {0} modifié"), ("Added formulation v{0} to {1}", "Formule v{0} ajoutée à {1}"), ("Formulation v{0} of {1} set to {2}", "Formule v{0} de {1} : {2}"),
    ("Created inspection {0} ({1}) on {2}", "Contrôle {0} ({1}) créé sur {2}"), ("Inspection {0} ({1}): {2}", "Contrôle {0} ({1}) : {2}"), ("Recorded {0} non-conformity {1} on {2}", "Non-conformité {0} {1} ouverte sur {2}"),
    ("Non-conformity {0} set to {1}", "Non-conformité {0} : {1}"), ("Corrective action added to {0}", "Action corrective ajoutée à {0}"), ("Corrective action on {0}: {1}", "Action corrective sur {0} : {1}"),
    ("Added supplier {0}", "Fournisseur {0} ajouté"), ("Updated supplier {0}", "Fournisseur {0} modifié"), ("{0}: viscosity needs a second reading", "{0} : la viscosité demande une seconde lecture"),
    ("Reminder sent to {0} for delivery {1}", "Relance envoyée à {0} pour la livraison {1}"), ("Odoo settings updated ({0} mode)", "Connexion Odoo modifiée (mode {0})"),
    ("Odoo connection test: {0}", "Test de connexion Odoo : {0}"), ("Odoo synchronisation ({0} mode)", "Synchronisation Odoo (mode {0})"), ("Simulated sending of {0} to Odoo", "Envoi simulé de {0} vers Odoo"), ("Sent {0} to Odoo", "{0} envoyé vers Odoo"),
    ("Expected delivery {0} recorded: {1} from {2}", "Livraison attendue {0} enregistrée : {1} de {2}"), ("Expired lot {0} discarded: {1}", "Lot périmé {0} retiré : {1}"), ("Expired lot", "Lot périmé"),
    ("Batch {0} rescheduled: starts on {1}", "Lot {0} replanifié : début le {1}"), ("Reminder validated for {0}, delivery {1}", "Relance validée pour {0}, livraison {1}"),
    # automation
    ("This agent does not exist.", "Cet agent n'existe pas."), ("This proposal does not exist.", "Cette proposition n'existe pas."), ("This proposal already has a decision.", "Cette proposition a déjà une décision."),
    ("The situation has changed: this proposal is no longer needed.", "La situation a changé : cette proposition n'est plus utile."),
    ("The figures have changed. Read the proposal again before approving it.", "Les chiffres ont changé. Relisez la proposition avant de l'approuver."),
    ("Only an expired lot with stock left can be discarded.", "Seul un lot périmé avec du stock restant peut être retiré."), ("Only a batch that has not started can be rescheduled.", "Seul un lot qui n'a pas démarré peut être replanifié."),
    # simulator
    ("Nothing left to simulate. Plan a new batch or reset the demo data.", "Plus rien à simuler. Planifiez un lot ou restaurez les données de démo."),
    ("{0} started, materials issued", "{0} démarré, matières sorties du stock"), ("{0}: {1} completed", "{0} : étape « {1} » terminée"), ("{0}: {1} passed", "{0} : {1}, conforme"), ("{0} released", "{0} libéré"),
    # Odoo
    ("Simulated: {0}", "Simulé : {0}"), ("no Odoo server was contacted.", "aucun serveur Odoo n'a été contacté."), ("Counted only, records stay in Odoo.", "Comptage seulement, les données restent dans Odoo."),
    ("Model not installed or not readable: skipped.", "Modèle absent ou illisible : ignoré."), ("{0} records without a reference were skipped.", "Fiches sans référence ignorées : {0}."), ("{0} sent to Odoo.", "{0} envoyé vers Odoo."),
    ("{0} products outside the cosmetics families were ignored.", "Produits hors des familles cosmétiques ignorés : {0}."), ("This raw material lot does not exist.", "Ce lot de matière n'existe pas."),
    ("Connected to Odoo {0} over {1}.", "Connecté à Odoo {0} en {1}."),
    ("Odoo did not answer in time.", "Odoo n'a pas répondu à temps."), ("Odoo cannot be reached at this address.", "Odoo est injoignable à cette adresse."), ("Odoo refused the credentials or the access rights.", "Odoo a refusé les identifiants ou les droits d'accès."),
    ("This address did not answer like an Odoo server (HTTP {0}).", "Cette adresse ne répond pas comme un serveur Odoo (HTTP {0})."), ("This address did not answer like an Odoo server.", "Cette adresse ne répond pas comme un serveur Odoo."), ("Odoo refused these credentials.", "Odoo a refusé ces identifiants."),
    ("The Odoo URL must start with http:// or https://.", "L'adresse Odoo doit commencer par http:// ou https://."), ("Fill in the database, the username and the API key first.", "Renseignez d'abord la base, l'utilisateur et la clé API."), ("Writing to {0} is not allowed.", "L'écriture dans {0} n'est pas autorisée."),
    # forecast
    ("Not enough history: {0} consumption movements over {1} days (needs {2} over {3}).", "Historique trop court : {0} mouvements de consommation sur {1} jours (il en faut {2} sur {3})."),
    ("{0} consumed in {1} movements over the last {2} days, about {3} per day. Assumes the same pace and no new delivery.", "{0} consommés en {1} mouvements sur les {2} derniers jours, soit environ {3} par jour. Suppose le même rythme et aucune nouvelle livraison."),
    # errors
    ("Wrong email or password.", "E-mail ou mot de passe incorrect."), ("Please sign in.", "Veuillez vous connecter."), ("Only an administrator can do this.", "Seul un administrateur peut faire cela."),
    ("Too many attempts. Try again in a few minutes.", "Trop d'essais. Réessayez dans quelques minutes."), ("This action is disabled in the public demo.", "Cette action est désactivée dans la démo publique."), ("Demo tools are disabled.", "Les outils de démo sont désactivés."),
    ("This email is already used.", "Cet e-mail est déjà utilisé."), ("User not found.", "Utilisateur introuvable."), ("The current password is wrong.", "Le mot de passe actuel est incorrect."), ("You cannot change your own role or status.", "Vous ne pouvez pas modifier votre propre rôle ou statut."),
    ("The record to attach the document to was not found.", "L'élément auquel joindre le document est introuvable."), ("Attach the document to a product, a batch or an inspection.", "Joignez le document à un produit, un lot ou un contrôle."),
    ("Use a PDF, text, CSV, PNG or JPEG file.", "Utilisez un fichier PDF, texte, CSV, PNG ou JPEG."), ("The file is empty or larger than 5 MB.", "Le fichier est vide ou dépasse 5 Mo."), ("The start date must be before the end date.", "La date de début doit précéder la date de fin."),
    ("Choose a period of 3 years or less.", "Choisissez une période de 3 ans au maximum."), ("Conversation not found.", "Conversation introuvable."), ("Batch {0} was not found.", "Le lot {0} est introuvable."), ("Production batch {0} was not found.", "Le lot de production {0} est introuvable."),
    ("Raw material {0} was not found.", "La matière première {0} est introuvable."), ("The owner was not found.", "Le responsable est introuvable."), ("The corrective action was not found.", "L'action corrective est introuvable."), ("{0} was not found.", "{0} : introuvable."),
    ("SKU {0} already exists.", "Le code {0} existe déjà."), ("Lot {0} already exists.", "Le lot {0} existe déjà."), ("Reference {0} already exists.", "La référence {0} existe déjà."), ("Supplier code {0} already exists.", "Le code fournisseur {0} existe déjà."),
    ("Lot {0} only has {1} left.", "Il ne reste que {1} dans le lot {0}."), ("This lot is not delivered yet. Register the delivery first.", "Ce lot n'est pas encore livré. Enregistrez d'abord la livraison."), ("{0} is produced on site and is not stocked.", "{0} : produit sur site, sans gestion de stock."),
    ("The expiry date must be in the future.", "La date de péremption doit être dans le futur."), ("This lot is not an expected delivery for this material.", "Ce lot n'est pas une livraison attendue pour cette matière."), ("Use the goods receipt to change an expected delivery.", "Passez par la réception pour modifier une livraison attendue."),
    ("Not enough usable stock of {0}.", "Stock utilisable insuffisant pour {0}."), ("Not enough usable stock: {0}.", "Stock utilisable insuffisant : {0}."), ("Still short of {0}. Receive stock first.", "Il manque encore {0}. Réceptionnez d'abord du stock."), ("This product does not exist.", "Ce produit n'existe pas."),
    ("{0} has no approved formulation. Approve one before planning production.", "{0} n'a pas de formule approuvée. Approuvez-en une avant de planifier."), ("A {0} batch cannot move to {1}.", "Un lot « {0} » ne peut pas passer à « {1} »."), ("A {0} formulation cannot become {1}.", "Une formule « {0} » ne peut pas devenir « {1} »."),
    ("Resolve the open non-conformities before releasing this batch.", "Résolvez les non-conformités ouvertes avant de débloquer ce lot."), ("Only a batch in progress has a step to complete.", "Seul un lot en cours a une étape à terminer."), ("Finish the production steps first.", "Terminez d'abord les étapes de fabrication."),
    ("Record at least one quality inspection before release.", "Enregistrez au moins un contrôle qualité avant la libération."), ("Inspections still open: {0}.", "Contrôles encore ouverts : {0}."), ("A non-conformity is still open on this batch.", "Une non-conformité est encore ouverte sur ce lot."),
    ("Failed inspections need a resolved non-conformity: {0}.", "Les contrôles non conformes demandent une non-conformité résolue : {0}."), ("Enter the quantity produced.", "Saisissez la quantité produite."), ("Production has not started: there is nothing to inspect yet.", "La production n'a pas démarré : rien à contrôler pour l'instant."),
    ("This inspection already has a final result.", "Ce contrôle a déjà un résultat définitif."), ("Enter the measured value before deciding.", "Saisissez la valeur mesurée avant de décider."),
    ("{0} is {1} the expected range: the result cannot be '{2}'. Use 'requires review' if you disagree with the range.", "{0} est {1} la plage attendue : le résultat ne peut pas être « {2} ». Choisissez « à revoir » si vous contestez la plage."),
    ("The inspection belongs to another batch.", "Ce contrôle appartient à un autre lot."), ("Finish the corrective actions before closing the non-conformity.", "Terminez les actions correctives avant de clore la non-conformité."), ("This non-conformity is resolved.", "Cette non-conformité est résolue."),
    ("This change conflicts with existing data. Refresh and try again.", "Cette modification entre en conflit avec des données existantes. Actualisez et réessayez."), ("Something went wrong on the server.", "Une erreur est survenue sur le serveur."),
    # validation
    ("{0} cannot be empty", "{0} ne peut pas être vide"), ("The quantity cannot be zero", "La quantité ne peut pas être nulle"), ("Only an adjustment can be negative", "Seul un ajustement peut être négatif"), ("Give a lot number", "Indiquez un numéro de lot"),
    ("Each ingredient can appear only once", "Chaque ingrédient ne peut apparaître qu'une fois"), ("The composition must total 100 % (currently {0} %)", "La composition doit totaliser 100 % (actuellement {0} %)"), ("The end date must be after the start date", "La date de fin doit suivre la date de début"),
    ("Give a reason and a cause to block a batch", "Indiquez un motif et une cause pour bloquer un lot"), ("The minimum must be below the maximum", "Le minimum doit être inférieur au maximum"), ("Describe the resolution", "Décrivez la résolution"),
]


def _pattern(template: str) -> re.Pattern[str]:
    return re.compile(re.sub(r"\\\{\d\\\}", "(.+?)", re.escape(template)) + r"\Z", re.DOTALL)


_COMPILED = [(_pattern(en), fr) for en, fr in RULES]


def plain(text: str) -> str:
    """Lower case, without accents."""
    return "".join(c for c in unicodedata.normalize("NFKD", text.lower()) if not unicodedata.combining(c))


def current_lang() -> str:
    return _lang.get()


def word(text: str) -> str:
    """French for a fixed word such as a status, a step or a test name."""
    return WORDS.get(text) or _ANY_CASE.get(text.lower(), text)


def to_french(text: str) -> str:
    for pattern, french in _COMPILED:
        if match := pattern.match(text):
            return french.format(*(to_french(v) if v[-1:] == "." else word(v) for v in match.groups()))
    return word(text)


FRENCH_MONTHS = ("janv.", "févr.", "mars", "avr.", "mai", "juin", "juil.", "août", "sept.", "oct.", "nov.", "déc.")


def short_date(day: date, *, with_day: bool) -> str:
    """Chart label: "21 Dec" for a week, "Dec 26" for a month."""
    if current_lang() == "fr":
        month = FRENCH_MONTHS[day.month - 1]
        return f"{day.day} {month}" if with_day else f"{month} {day:%y}"
    return f"{day:%d %b}" if with_day else f"{day:%b %y}"


def tr(text: str) -> str:
    return to_french(text) if text and current_lang() == "fr" else text


Translated = Annotated[str, PlainSerializer(tr)]


class LanguageMiddleware:
    """Remembers the reader's language for the time of one request."""

    def __init__(self, app: ASGIApp) -> None:
        self.app = app

    async def __call__(self, scope: Scope, receive: Receive, send: Send) -> None:
        if scope["type"] == "http":
            header = next((v.decode("latin-1") for k, v in scope["headers"] if k == b"cookie"), "")
            cookie = SimpleCookie(header).get(COOKIE)
            _lang.set("fr" if cookie and cookie.value == "fr" else "en")
        await self.app(scope, receive, send)
