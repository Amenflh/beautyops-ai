import { z } from "zod";
import { numberField, type FieldDef } from "@/components/ui/form-dialog";
import { label } from "@/lib/utils";
import { t } from "@/lib/i18n";

const options = (values: string[]) => values.map((value) => ({ value, label: label(value) }));
export const productSchema = z.object({
  name: z.string().trim().min(2, t("Enter a name")), category: z.enum(["skincare", "haircare", "dermocosmetics"]), client_brand: z.string().trim(), unit_size_g: numberField(0.1),
  status: z.enum(["active", "development", "discontinued"]), development_stage: z.enum(["brief", "formulation", "stability", "scale_up", "launched"]),
  launch_date: z.string().nullable().transform((v) => v || null), description: z.string().trim(),
});
export const productFields: FieldDef[] = [
  { name: "name", label: t("Name") }, { name: "category", label: t("Family"), type: "select", options: options(["skincare", "haircare", "dermocosmetics"]) },
  { name: "client_brand", label: t("Client brand") }, { name: "unit_size_g", label: t("Unit size (g)"), type: "number" },
  { name: "status", label: t("Status"), type: "select", options: options(["development", "active", "discontinued"]) }, { name: "development_stage", label: t("Development stage"), type: "select", options: options(["brief", "formulation", "stability", "scale_up", "launched"]) },
  { name: "launch_date", label: t("Launch date"), type: "date" }, { name: "description", label: t("Description"), type: "textarea" },
];
