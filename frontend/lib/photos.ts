import type { Category } from "@/types";

/** Real photos of unbranded cosmetics, from Unsplash (free licence). They illustrate the fictional catalogue. */
const BY_REFERENCE: Record<string, string> = Object.fromEntries(
  ["SK-101", "SK-102", "SK-103", "SK-104", "SK-105", "SK-106", "HC-201", "HC-202", "DC-301", "DC-302"].map((r) => [r, `/photos/${r.toLowerCase()}.webp`]),
);
const BY_CATEGORY: Record<Category, string> = { skincare: "/photos/hero.webp", haircare: "/photos/materials.webp", dermocosmetics: "/photos/dc-302.webp" };

/** Where the product sits in its photo, so a crop never cuts it. */
const FOCUS: Record<string, string> = { "SK-101": "28% 60%", "SK-102": "52% 60%", "SK-104": "42% 50%", "SK-106": "50% 60%", "HC-201": "50% 68%", "HC-202": "72% 72%", "SK-105": "50% 62%" };

export const productPhoto = (p: { reference: string; category: Category }) => ({ src: BY_REFERENCE[p.reference] ?? BY_CATEGORY[p.category], position: FOCUS[p.reference] ?? "50% 50%" });
export const CATALOGUE = Object.entries(BY_REFERENCE).map(([reference, src]) => ({ reference, src, position: FOCUS[reference] ?? "50% 50%" }));

const at = (files: string, author: string, id: string) => ({ files, author, url: `https://unsplash.com/photos/${id}` });
export const PHOTO_CREDITS = [
  at("sk-101", "Content Pixie", "WdJ4WnLxyDs"), at("sk-102", "Maria Lupan", "BlcA2-o-7IM"), at("sk-103", "Birgith Roosipuu", "40R7IStB16M"), at("sk-104", "Andrzej Gdula", "2nHFQ1HLxqE"),
  at("sk-105", "Birgith Roosipuu", "gUZv1Fdkfgw"), at("sk-106", "Kadarius Seegars", "2c1orP6z2eo"), at("hc-201", "George Dagerotip", "IuFv48CsWxk"), at("hc-202", "Camille Brodard", "usP2bKVyEoI"),
  at("dc-301", "Birgith Roosipuu", "GdsFTnarsog"), at("dc-302", "Birgith Roosipuu", "4uN0JxJGRQE"), at("hero", "ibnu ihza", "QbHwPe1HE84"), at("materials", "Bee Naturalles", "jzuFImyw-yU"), at("lab", "Bee Naturalles", "IRM9qgZdlW0"),
  at("weighing", "Trew", "CRtKcNgzX9Y"), at("heating", "Trew", "x7uQfg7W-cw"), at("emulsion", "Trew", "QGLANBrxogQ"), at("cooling", "Trew", "rqdn6L1IRtA"), at("filling", "Trew", "nz-bNK2F8TY"),
];
