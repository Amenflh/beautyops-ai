import { CalendarClock, FlaskConical, Hourglass, PackagePlus, Truck, type LucideIcon } from "lucide-react";
import { t } from "@/lib/i18n";
import type { AgentKey } from "@/types/planning";

export const AGENTS: Record<AgentKey, { name: string; job: string; use: string; icon: LucideIcon }> = {
  purchasing: { name: t("Purchasing"), job: t("Projects the stock over 30 days and prepares one order per supplier."), use: t("Prevents shortages: the order is ready before the material runs out, supplier delay included."), icon: PackagePlus },
  planning: { name: t("Planning"), job: t("Finds batches planned before their materials can arrive."), use: t("Prevents a batch from starting before its materials have arrived."), icon: CalendarClock },
  quality: { name: t("Quality"), job: t("Spots readings to repeat and late corrective actions."), use: t("Prevents a batch from staying blocked because a reading or an action was forgotten."), icon: FlaskConical },
  suppliers: { name: t("Supplier reminders"), job: t("Writes a reminder for each late delivery."), use: t("Prevents a late delivery from being forgotten: the message to the supplier is already written."), icon: Truck },
  expiry: { name: t("Expiry dates"), job: t("Looks for expired lots that are still in stock."), use: t("Prevents an expired material from being used or counted in the stock."), icon: Hourglass },
};
export const EVERY = [{ value: 15, label: t("Every 15 min") }, { value: 60, label: t("Every hour") }, { value: 240, label: t("Every 4 hours") }, { value: 1440, label: t("Every day") }];
