import { Boxes, Bot, ChartNoAxesCombined, Factory, FlaskConical, LayoutDashboard, Plug, Radar, Settings, ShieldCheck, TrendingUpDown, Sparkles, Truck, type LucideIcon } from "lucide-react";
import { t } from "@/lib/i18n";

export const NAV: { group: string; items: { href: string; label: string; icon: LucideIcon }[] }[] = [
  { group: t("Overview"), items: [{ href: "/dashboard", label: t("Dashboard"), icon: LayoutDashboard }] },
  {
    group: t("Operations"),
    items: [
      { href: "/inventory", label: t("Inventory"), icon: Boxes },
      { href: "/products", label: t("Products & Formulations"), icon: FlaskConical },
      { href: "/production", label: t("Production"), icon: Factory },
      { href: "/quality", label: t("Quality Control"), icon: ShieldCheck },
      { href: "/recall", label: t("Lot recall"), icon: Radar },
      { href: "/suppliers", label: t("Suppliers"), icon: Truck },
    ],
  },
  { group: t("Intelligence"), items: [{ href: "/ai-copilot", label: t("AI Copilot"), icon: Sparkles }, { href: "/automation", label: t("Automation"), icon: Bot }, { href: "/forecast", label: t("Forecasts"), icon: TrendingUpDown }, { href: "/analytics", label: t("Analytics"), icon: ChartNoAxesCombined }] },
  { group: t("System"), items: [{ href: "/integrations/odoo", label: t("Odoo Integration"), icon: Plug }, { href: "/settings", label: t("Settings"), icon: Settings }] },
];
export const NAV_ITEMS = NAV.flatMap((g) => g.items);
