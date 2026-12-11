import { writeFileSync } from "node:fs";
import { join } from "node:path";
import { CATEGORIES, type Category, type DietaryTag } from "../src/lib/catalog";

type Template = {
  names: string[];
  variants: string[];
  tags: string[];
  dietary: DietaryTag[][];
  priceRange: [number, number];
  describe: (name: string, brand: string) => string;
};

const BRANDS = [
  "NorthPeak",
  "GreenRoot",
  "PurePath",
  "IronLeaf",
  "Vitalis",
  "Oak & Oat",
  "BlueCrest",
  "Sunfield",
  "TrueForm",
  "Kinfolk Nutrition",
];

const TEMPLATES: Record<Category, Template> = {
  protein: {
    names: [
      "Pea Protein Isolate",
      "Whey Protein Concentrate",
      "Plant Protein Blend",
      "Soy Protein Powder",
      "Brown Rice Protein",
      "Casein Night Protein",
      "Hemp Protein Powder",
      "Egg White Protein",
    ],
    variants: ["Vanilla", "Chocolate", "Unflavored", "Salted Caramel"],
    tags: ["protein powder", "muscle", "post-workout", "shake"],
    dietary: [
      ["vegan", "gluten-free"],
      ["vegetarian"],
      ["vegan", "organic"],
      ["vegan", "non-gmo"],
      ["vegan", "gluten-free", "organic"],
      ["vegetarian", "gluten-free"],
      ["vegan", "keto"],
      ["vegetarian", "lactose-free"],
    ],
    priceRange: [19, 79],
    describe: (n, b) => `${b} ${n}: 20-30 g of protein per serving, mixes easily with water or plant milk.`,
  },
  snacks: {
    names: [
      "Protein Bar",
      "Almond Butter Bites",
      "Roasted Chickpeas",
      "Dark Chocolate Rice Cakes",
      "Keto Cookie",
      "Trail Mix",
      "Seaweed Crisps",
      "Oat Energy Balls",
    ],
    variants: ["Chocolate", "Peanut", "Sea Salt", "Berry"],
    tags: ["snack", "on the go", "bar", "healthy snack"],
    dietary: [
      ["vegan"],
      ["vegetarian", "gluten-free"],
      ["vegan", "gluten-free"],
      ["keto", "sugar-free"],
      ["vegan", "organic"],
      ["vegetarian"],
      ["vegan", "non-gmo"],
      ["gluten-free"],
    ],
    priceRange: [3, 35],
    describe: (n, b) => `${b} ${n}: a satisfying snack between meals, box of 12.`,
  },
  vitamins: {
    names: [
      "Vitamin D3 + K2",
      "Magnesium Glycinate",
      "Omega-3 Algae Oil",
      "Multivitamin",
      "Vitamin B12",
      "Iron + Vitamin C",
      "Zinc Picolinate",
      "Probiotic 30B",
    ],
    variants: ["60 capsules", "120 capsules", "90 tablets", "Liquid drops"],
    tags: ["supplement", "vitamin", "immunity", "capsules"],
    dietary: [
      ["vegan"],
      ["vegan", "gluten-free"],
      ["vegan", "non-gmo"],
      ["vegetarian"],
      ["vegan", "sugar-free"],
      ["gluten-free"],
      ["vegan", "organic"],
      ["vegetarian", "lactose-free"],
    ],
    priceRange: [8, 45],
    describe: (n, b) => `${b} ${n}: daily supplement, 60 servings.`,
  },
  "pre-workout": {
    names: [
      "Pre-Workout Energy",
      "Creatine Monohydrate",
      "BCAA Powder",
      "Electrolyte Mix",
      "Beta-Alanine",
      "Caffeine-Free Pump",
      "L-Citrulline",
      "Beetroot Nitrate Shot",
    ],
    variants: ["Citrus", "Berry", "Unflavored", "Watermelon"],
    tags: ["workout", "energy", "gym", "endurance"],
    dietary: [
      ["vegan"],
      ["vegan", "sugar-free"],
      ["vegan", "gluten-free"],
      ["sugar-free", "keto"],
      ["vegan"],
      ["vegan", "non-gmo"],
      ["vegan", "gluten-free"],
      ["vegan", "organic"],
    ],
    priceRange: [14, 60],
    describe: (n, b) => `${b} ${n}: take 20-30 minutes before training.`,
  },
  drinks: {
    names: [
      "Oat Milk Barista",
      "Cold Brew Coffee",
      "Kombucha Ginger",
      "Matcha Latte Mix",
      "Almond Milk Unsweetened",
      "Protein Coffee",
      "Sparkling Electrolyte Water",
      "Golden Turmeric Latte",
    ],
    variants: ["Original", "Vanilla", "Unsweetened", "6-pack"],
    tags: ["drink", "beverage", "milk alternative", "coffee"],
    dietary: [
      ["vegan"],
      ["vegan", "sugar-free"],
      ["vegan", "organic"],
      ["vegetarian"],
      ["vegan", "sugar-free", "keto"],
      ["vegetarian", "gluten-free"],
      ["vegan", "sugar-free"],
      ["vegan", "organic"],
    ],
    priceRange: [3, 30],
    describe: (n, b) => `${b} ${n}: ready to drink, pack of 6.`,
  },
  breakfast: {
    names: [
      "Overnight Oats",
      "Granola Clusters",
      "Chia Pudding Mix",
      "Protein Pancake Mix",
      "Muesli No Added Sugar",
      "Buckwheat Porridge",
      "Keto Cereal",
      "Nut Butter",
    ],
    variants: ["Original", "Cinnamon", "Cocoa", "Berry"],
    tags: ["breakfast", "oats", "cereal", "morning"],
    dietary: [
      ["vegan"],
      ["vegetarian"],
      ["vegan", "gluten-free"],
      ["vegetarian"],
      ["vegan", "sugar-free"],
      ["vegan", "gluten-free", "organic"],
      ["keto", "gluten-free"],
      ["vegan", "non-gmo"],
    ],
    priceRange: [4, 25],
    describe: (n, b) => `${b} ${n}: quick and filling start to the day.`,
  },
  baking: {
    names: [
      "Almond Flour",
      "Coconut Sugar",
      "Gluten-Free Flour Mix",
      "Cacao Powder",
      "Erythritol Sweetener",
      "Flaxseed Meal",
      "Vanilla Extract",
      "Oat Flour",
    ],
    variants: ["500 g", "1 kg", "250 g", "Organic 500 g"],
    tags: ["baking", "flour", "sweetener", "pantry"],
    dietary: [
      ["vegan", "gluten-free"],
      ["vegan", "organic"],
      ["vegan", "gluten-free"],
      ["vegan", "organic"],
      ["vegan", "sugar-free", "keto"],
      ["vegan", "gluten-free"],
      ["vegan"],
      ["vegan", "gluten-free"],
    ],
    priceRange: [4, 22],
    describe: (n, b) => `${b} ${n}: pantry staple for healthier baking.`,
  },
  "personal-care": {
    names: [
      "Natural Deodorant",
      "Bamboo Toothbrush Set",
      "Collagen Face Cream",
      "Vegan Lip Balm",
      "Charcoal Toothpaste",
      "Shea Body Butter",
      "Aloe Vera Gel",
      "Mineral Sunscreen SPF 50",
    ],
    variants: ["Unscented", "Lavender", "Citrus", "Mint"],
    tags: ["personal care", "skincare", "cosmetics", "self-care"],
    dietary: [
      ["vegan"],
      ["vegan"],
      [],
      ["vegan", "organic"],
      ["vegan"],
      ["vegan", "organic"],
      ["vegan"],
      ["vegan"],
    ],
    priceRange: [4, 40],
    describe: (n, b) => `${b} ${n}: gentle, cruelty-free personal care.`,
  },
};

function mulberry32(seed: number) {
  return () => {
    seed |= 0;
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const rand = mulberry32(42);
const PER_CATEGORY = 25;
const products = [];

for (const category of CATEGORIES) {
  const t = TEMPLATES[category];
  const combos = t.names.flatMap((name, n) => t.variants.map((variant) => ({ name, n, variant })));
  for (let i = combos.length - 1; i > 0; i--) {
    const j = Math.floor(rand() * (i + 1));
    [combos[i], combos[j]] = [combos[j], combos[i]];
  }

  for (const { name, n, variant } of combos.slice(0, PER_CATEGORY)) {
    const brand = BRANDS[Math.floor(rand() * BRANDS.length)];
    const [lo, hi] = t.priceRange;
    const priceCents = Math.round(lo + rand() * (hi - lo)) * 100 - 1;
    const stockQty = rand() < 0.15 ? 0 : 1 + Math.floor(rand() * 120);

    products.push({
      id: `p${String(products.length + 1).padStart(3, "0")}`,
      name: `${name} (${variant})`,
      brand,
      category,
      description: t.describe(name, brand),
      tags: t.tags,
      dietary: t.dietary[n],
      price_cents: Math.max(priceCents, 99),
      currency: "USD",
      stock_qty: stockQty,
    });
  }
}

const out = join(process.cwd(), "data", "products.json");
writeFileSync(out, JSON.stringify(products, null, 2) + "\n");
console.log(`Wrote ${products.length} products to ${out}`);
