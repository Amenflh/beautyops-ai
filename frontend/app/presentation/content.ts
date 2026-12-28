import { lang } from "@/lib/i18n";

const say = (fr: string, en: string) => (lang === "fr" ? fr : en);
const year = new Date().getFullYear();

export const HERO = {
  title: say("Chaque lot de cosmétique, suivi de l'ingrédient au flacon", "Every cosmetics batch, tracked from ingredient to bottle"),
  text: say("BeautyOps AI réunit les stocks, la production, la qualité et un copilote IA pour un laboratoire cosmétique. C'est un projet de démonstration : l'entreprise et les données sont fictives.", "BeautyOps AI brings stock, production, quality and an AI copilot together for a cosmetics laboratory. It is a demonstration project: the company and its data are fictional."),
  open: say("Ouvrir la démo", "Open the demo"), start: say("Suivre un lot", "Follow a batch"),
};
export const SCENES = [
  { photo: "materials", name: say("Matières premières", "Raw materials"), text: say("Chaque livraison crée un lot, avec son certificat et sa date de péremption. Seuls les lots libérés et non périmés comptent comme utilisables.", "Every delivery creates a lot with its certificate and expiry date. Only released lots that have not expired count as usable.") },
  { photo: "weighing", name: say("Pesée", "Weighing"), text: say("Au démarrage, le logiciel choisit les lots : le premier à périmer sort en premier. S'il manque une matière, la fabrication ne démarre pas.", "When a batch starts, the software picks the lots: first to expire, first out. If a material is short, manufacturing does not start.") },
  { photo: "emulsion", name: say("Chauffe et émulsion", "Heating and emulsion"), text: say("Chaque étape garde son opérateur, son début et sa fin. Un lot bloqué garde son motif, et sa cause alimente l'analyse des retards.", "Every step keeps its operator, start and end. A blocked batch keeps its reason, and the cause feeds the delay analysis.") },
  { photo: "cooling", name: say("Refroidissement", "Cooling"), text: say("Les actifs s'ajoutent à froid, selon la version de formule approuvée au moment de planifier. Une nouvelle version ne change pas un lot en cours.", "Actives go in once the bulk is cool, following the formula version approved when the batch was planned. A newer version never changes a running batch.") },
  { photo: "filling", name: say("Remplissage", "Filling"), text: say("Unités prévues, unités obtenues, rendement, jours de retard : tout se calcule à partir des enregistrements.", "Planned units, finished units, yield, days late: all of it is calculated from the records.") },
  { photo: "lab", name: say("Laboratoire", "Laboratory"), text: say("Un lot n'est libéré que si tous ses contrôles sont décidés et chaque écart résolu. Du flacon fini, on remonte à chaque lot fournisseur.", "A batch is released only when every inspection is decided and every deviation resolved. From the finished bottle you can trace back to each supplier lot.") },
];
export const PRODUCTS = {
  title: say("Dix produits fictifs, de vraies photos", "Ten fictional products, real photos"),
  text: say("Sérums, crèmes, shampooing, baumes : chaque fiche relie le produit à ses versions de formule, à ses besoins en matières et à tous les lots fabriqués.", "Serums, creams, shampoo, balms: each page links the product to its formula versions, its material needs and every batch made."),
};
export const COPILOT = {
  title: say("Le copilote cite ses sources et ne modifie rien", "The copilot shows its sources and changes nothing"),
  example: say("Exemple tiré des données de démo", "Example from the demo data"),
  steps: [
    { name: say("La question", "The question"), body: say("Quels lots de production sont bloqués ?", "Which production batches are blocked?") },
    { name: say("La fonction choisie", "The function it picks"), body: "get_blocked_batches()" },
    { name: say("Les enregistrements lus", "The records it reads"), rows: [[`LOT-${year}-011`, say("rupture de matière", "material shortage")], [`LOT-${year}-014`, say("écart qualité", "quality deviation")], [`LOT-${year}-015`, say("panne d'équipement", "equipment failure")]] },
    { name: say("La réponse", "The answer"), body: say("Trois lots sont bloqués. Chaque numéro ouvre la fiche du lot, avec le motif et l'action recommandée.", "Three batches are blocked. Each number opens the batch, with its reason and the recommended action.") },
  ] as { name: string; body?: string; rows?: string[][] }[],
};
export const AGENTS = {
  title: say("Cinq agents préparent le travail, une personne décide", "Five agents prepare the work, a person decides"),
  text: say("Achats, planification, qualité, relances et péremptions : les agents relisent la base toutes les heures.", "Purchasing, planning, quality, reminders and expiry dates: the agents read the database every hour."),
  example: say("Exemple : l'agent Achats", "Example: the purchasing agent"),
  steps: [
    { name: say("Il lit", "It reads"), body: say("Le stock utilisable, les lots planifiés et les livraisons attendues", "Usable stock, planned batches and expected deliveries") },
    { name: say("Il projette", "It projects"), body: say("Le niveau de chaque matière, jour par jour, sur 30 jours", "The level of every material, day by day, over 30 days") },
    { name: say("Il propose", "It proposes"), body: say("Une commande par fournisseur, avec la quantité, le prix et la raison", "One order per supplier, with the quantity, the price and the reason") },
    { name: say("Une personne décide", "A person decides"), body: say("À l'accord, la situation est revérifiée, puis l'action est tracée au nom de la personne", "On approval the situation is checked again, then the action is logged under that person's name") },
  ] as { name: string; body?: string; rows?: string[][] }[],
};
export const ARCHITECTURE = {
  title: say("Architecture du projet", "Project architecture"),
  front: { name: "Next.js 16", text: say("L'interface, en français et en anglais. Elle ne parle qu'à l'API.", "The interface, in French and English. It only talks to the API.") },
  api: { name: "FastAPI", text: say("Routes, services, dépôts, modèles. La connexion, les rôles et la validation sont vérifiés ici.", "Routes, services, repositories, models. Sign-in, roles and validation are checked here.") },
  back: [
    { name: "PostgreSQL", text: say("Toutes les données, avec des migrations Alembic.", "All the data, with Alembic migrations.") },
    { name: "Ollama", text: say("Le modèle IA tourne en local. Sans lui, un mode à règles répond.", "The AI model runs locally. Without it, a rule-based mode answers.") },
    { name: "Odoo", text: say("Fournisseurs et produits, par un adaptateur. Simulé par défaut.", "Suppliers and products, through an adapter. Simulated by default.") },
  ],
};
export const NEXT = {
  title: say("Perspectives", "What comes next"),
  steps: [
    { when: say("D'abord", "First"), title: say("Brancher les vrais processus", "Connect the real processes"), items: [say("Synchroniser aussi les stocks, les commandes et les lots avec Odoo", "Also synchronise stock, orders and batches with Odoo"), say("Adapter les règles et les écrans avec les équipes", "Adjust the rules and screens with the teams")] },
    { when: say("Ensuite", "Then"), title: say("Aller plus loin dans l'automatisation", "Take automation further"), items: [say("Envoyer commandes et relances après accord", "Send orders and reminders once approved"), say("Affiner les prévisions avec plus d'historique et la saisonnalité", "Refine the forecasts with more history and seasonality")] },
    { when: say("Plus tard", "Later"), title: say("Équiper l'atelier", "Equip the shop floor"), items: [say("Scanner les lots avec un téléphone", "Scan lots with a phone"), say("Relier balances et capteurs de température", "Connect scales and temperature sensors")] },
  ],
};
export const UI = {
  previous: say("Scène précédente", "Previous scene"), next: say("Scène suivante", "Next scene"), keys: say("Flèches gauche et droite pour présenter", "Left and right arrows to present"),
  credits: say("Crédits photo (Unsplash, licence libre)", "Photo credits (Unsplash, free licence)"), stages: say("Étapes du lot", "Batch stages"), presentation: say("Présentation du projet", "Project tour"),
};
