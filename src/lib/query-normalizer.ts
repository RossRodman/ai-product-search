const PHRASE_SYNONYMS: [RegExp, string][] = [
  [/\bplant[\s-]+based\b/giu, "vegan"],
  [/\bdairy[\s-]+free\b/giu, "lactose-free"],
  [/\b(?:no|without)[\s-]+(?:added[\s-]+)?sugar\b/giu, "sugar-free"],
  [/без[\s-]*глютен\p{L}*/giu, "gluten-free"],
  [/без[\s-]*лактоз\p{L}*/giu, "lactose-free"],
  [/без[\s-]*цукр\p{L}*/giu, "sugar-free"],
  [/веган\p{L}*/giu, "vegan"],
  [/рослинн\p{L}*/giu, "vegan"],
  [/проте[їі]н\p{L}*/giu, "protein"],
  [/вітамін\p{L}*/giu, "vitamin"],
  [/магні\p{L}*/giu, "magnesium"],
  [/пробіотик\p{L}*/giu, "probiotic"],
];

const COMMON_TYPOS: Record<string, string> = {
  gluetn: "gluten",
  kombutcha: "kombucha",
  magensium: "magnesium",
  magnisium: "magnesium",
  probotic: "probiotic",
  proten: "protein",
  protiem: "protein",
  protien: "protein",
  protine: "protein",
  veagn: "vegan",
  vegen: "vegan",
  vegna: "vegan",
};

export function normalizeSearchQuery(query: string): string {
  let normalized = query
    .normalize("NFKC")
    .toLowerCase()
    .replace(/[‐‑‒–—―]/g, "-")
    .replace(/[‘’]/g, "'");

  for (const [pattern, canonical] of PHRASE_SYNONYMS) {
    normalized = normalized.replace(pattern, canonical);
  }

  return normalized
    .replace(/[\p{L}\p{N}]+(?:-[\p{L}\p{N}]+)*/gu, (word) => COMMON_TYPOS[word] ?? word)
    .replace(/\s+/g, " ")
    .trim();
}
