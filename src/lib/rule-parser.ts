import type { Category, DietaryTag } from "./catalog";
import type { QueryFilters } from "./query-filters";
import { normalizeSearchQuery } from "./query-normalizer";

const N = String.raw`\$?\s*(\d+(?:[.,]\d+)?)\s*(?:\$|usd|dollars?|доларів|дол\.?|баксів)?`;

const RANGE = [
  new RegExp(String.raw`(?:from|between|від)\s*${N}\s*(?:to|and|до|-|–)\s*${N}`),
  new RegExp(String.raw`\$\s*(\d+(?:[.,]\d+)?)\s*[-–]\s*${N}`),
];
const MAX = new RegExp(
  String.raw`(?:under|below|less than|cheaper than|up to|no more than|at most|max(?:imum)?|не дорожче(?: ніж| за)?|дешевше(?: ніж| за)?|менше(?: ніж| за)?|до|<=?)\s*${N}`,
);
const MIN = new RegExp(
  String.raw`(?:over|above|more than|at least|min(?:imum)?|from|дорожче(?: ніж| за)?|більше(?: ніж| за)?|від|>=?)\s*${N}`,
);

const CATEGORY_RULES: [Category, RegExp][] = [
  [
    "personal-care",
    /personal care|skin ?care|cosmetic|deodorant|toothpaste|toothbrush|sunscreen|lip balm|body butter|догляд|дезодорант|зубн|крем/,
  ],
  ["baking", /baking|flour|sweetener|cacao powder|випічк|борошно|підсолоджувач/],
  ["breakfast", /breakfast|cereal|granola|oats|oatmeal|porridge|muesli|pancake|сніданок|гранол|каш|мюслі/],
  ["snacks", /snack|\bbars?\b|crisps|chips|cookie|trail mix|снек|батончик|перекус|печиво/],
  ["drinks", /drink|beverage|coffee|latte|kombucha|\bmilk\b|water|напій|напої|кава|молоко/],
  ["pre-workout", /pre-?workout|creatine|bcaa|beta-alanine|citrulline|electrolyte|передтрен|креатин/],
  [
    "vitamins",
    /vitamin|multivitamin|supplement|magnesium|omega|zinc|probiotic|capsules|вітамін|добавк|магні|омега|пробіотик/,
  ],
  ["protein", /protein|whey|casein|протеїн|протеін|білок/],
];

const DIETARY_RULES: [DietaryTag, RegExp][] = [
  ["vegan", /vegan|plant[- ]based|веган|рослинн/],
  ["vegetarian", /vegetarian|вегетаріан/],
  ["gluten-free", /gluten[- ]free|no gluten|without gluten|без глютену|безглютен/],
  ["lactose-free", /lactose[- ]free|dairy[- ]free|no dairy|без лактози|безлактоз/],
  ["sugar-free", /sugar[- ]free|no (?:added )?sugar|без цукру/],
  ["keto", /keto|low[- ]carb|кето/],
  ["organic", /organic|органічн|органік/],
  ["non-gmo", /non[- ]gmo|без гмо/],
];

const PRICE_ASC = /cheapest|cheap|budget|lowest price|найдешевш|дешев/;
const PRICE_DESC = /most expensive|priciest|premium|найдорожч|преміум/;
const ANY_STOCK = /out of stock|sold out|any availability|навіть (?:якщо )?немає|без наявності/;
const FILLER = /in stock|available|в наявності|є в наявності|price|ціна|ціною/g;

const toNumber = (s: string) => Number(s.replace(",", "."));

export function parseQueryWithRules(query: string): QueryFilters {
  let rest = normalizeSearchQuery(query);
  let min: number | null = null;
  let max: number | null = null;

  const take = (re: RegExp) => {
    const m = rest.match(re);
    if (m) rest = rest.replace(m[0], " ");
    return m;
  };

  const range = RANGE.map((re) => take(re)).find(Boolean);
  if (range) [min, max] = [toNumber(range[1]), toNumber(range[2])].sort((a, b) => a - b);
  else {
    const below = take(MAX);
    const above = take(MIN);
    max = below ? toNumber(below[1]) : null;
    min = above ? toNumber(above[1]) : null;
  }

  const sort = PRICE_DESC.test(rest) ? "price_desc" : PRICE_ASC.test(rest) ? "price_asc" : "relevance";
  const inStockOnly = !ANY_STOCK.test(rest);

  const semantic = rest
    .replace(PRICE_DESC, " ")
    .replace(PRICE_ASC, " ")
    .replace(ANY_STOCK, " ")
    .replace(FILLER, " ")
    .replace(/[^\p{L}\p{N}\s-]/gu, " ")
    .replace(/\s+/g, " ")
    .trim();

  return {
    semantic_query: semantic || query.trim(),
    category: CATEGORY_RULES.find(([, re]) => re.test(rest))?.[0] ?? null,
    dietary: DIETARY_RULES.filter(([, re]) => re.test(rest)).map(([tag]) => tag),
    min_price_usd: min,
    max_price_usd: max,
    in_stock_only: inStockOnly,
    sort,
  };
}
