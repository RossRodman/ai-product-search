// Shared vocabulary: the seed generator, the DB and the query parser all use
// these lists, so the LLM can only pick filter values that exist in the data.

export const CATEGORIES = [
  "protein",
  "snacks",
  "vitamins",
  "pre-workout",
  "drinks",
  "breakfast",
  "baking",
  "personal-care",
] as const;
export type Category = (typeof CATEGORIES)[number];

export const DIETARY_TAGS = [
  "vegan",
  "vegetarian",
  "gluten-free",
  "lactose-free",
  "sugar-free",
  "keto",
  "organic",
  "non-gmo",
] as const;
export type DietaryTag = (typeof DIETARY_TAGS)[number];

export const SORT_OPTIONS = ["relevance", "price_asc", "price_desc"] as const;
export type SortOption = (typeof SORT_OPTIONS)[number];
