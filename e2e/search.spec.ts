import { expect, test, type Page } from "@playwright/test";
import type { SearchResponse } from "../src/lib/search-response";

async function search(page: Page, query: string) {
  await page.goto("/");
  await page.getByLabel("Search products").fill(query);
  return submit(page, () => page.getByRole("button", { name: "Search" }).click());
}

async function submit(page: Page, action: () => Promise<void>) {
  const [response] = await Promise.all([
    page.waitForResponse((r) => r.url().includes("/api/search")),
    action(),
  ]);
  const body = (await response.json()) as SearchResponse;
  await expect(page.locator("section[aria-busy='false']")).toBeVisible();
  return body;
}

const prices = async (page: Page) =>
  (await page.getByTestId("price").allTextContents()).map((t) => Number(t.replace(/[$,]/g, "")));

test("shows product cards with prices exactly as the API returned them from the DB", async ({ page }) => {
  const body = await search(page, "vegan protein under $40");

  const cards = page.getByTestId("product-card");
  await expect(cards).toHaveCount(body.results.length);
  expect(body.results.length).toBeGreaterThan(0);
  expect(await page.getByTestId("price").allTextContents()).toEqual(
    body.results.map((r) => r.price.formatted),
  );
  expect((await prices(page)).every((p) => p <= 40)).toBe(true);
  for (const card of await cards.all()) {
    await expect(card).toContainText("vegan");
    await expect(card).toContainText("In stock");
  }
});

test("shows the applied filters as chips", async ({ page }) => {
  await search(page, "vegan protein under $40");

  const chips = page.getByRole("list", { name: "Applied filters" });
  await expect(chips.getByLabel("Category")).toHaveValue("protein");
  await expect(chips.getByRole("button", { name: "Remove vegan" })).toBeVisible();
  await expect(chips.getByLabel("Max price", { exact: true })).toHaveValue("40");
  await expect(chips.getByRole("button", { name: "In stock only" })).toHaveAttribute("aria-pressed", "true");
});

test("removing a chip re-runs the search without that filter", async ({ page }) => {
  const before = await search(page, "vegan protein under $40");

  const after = await submit(page, () => page.getByRole("button", { name: "Remove vegan" }).click());

  expect(after.parser).toBe("user");
  expect(after.filters.dietary).toEqual([]);
  expect(after.results.length).toBeGreaterThan(before.results.length);
  await expect(page.getByRole("button", { name: "Remove vegan" })).toHaveCount(0);
});

test("editing the price chip narrows the results", async ({ page }) => {
  await search(page, "vegan protein under $40");

  const body = await submit(page, async () => {
    await page.getByLabel("Max price", { exact: true }).fill("30");
    await page.getByLabel("Max price", { exact: true }).press("Enter");
  });

  expect(body.filters.max_price_usd).toBe(30);
  expect((await prices(page)).every((p) => p <= 30)).toBe(true);
});

test("adding a diet, changing the category and sorting by price", async ({ page }) => {
  await search(page, "protein");

  await submit(page, () =>
    page
      .getByLabel("Add dietary filter")
      .selectOption("vegan")
      .then(() => {}),
  );
  await expect(page.getByRole("button", { name: "Remove vegan" })).toBeVisible();

  const sorted = await submit(page, () =>
    page
      .getByLabel("Sort")
      .selectOption("price_asc")
      .then(() => {}),
  );
  const shown = await prices(page);
  expect(sorted.filters.sort).toBe("price_asc");
  expect(shown).toEqual([...shown].sort((a, b) => a - b));

  const snacks = await submit(page, () =>
    page
      .getByLabel("Category")
      .selectOption("snacks")
      .then(() => {}),
  );
  expect(snacks.results.every((r) => r.category === "snacks")).toBe(true);
});

test("empty state offers to clear the filters", async ({ page }) => {
  await search(page, "vegan protein under $1");

  await expect(page.getByTestId("product-card")).toHaveCount(0);
  await expect(page.getByRole("heading", { name: /No products match/ })).toBeVisible();

  const body = await submit(page, () => page.getByRole("button", { name: "Clear filters" }).click());

  expect(body.results.length).toBeGreaterThan(0);
  await expect(page.getByTestId("product-card").first()).toBeVisible();
});

test("example queries run a search", async ({ page }) => {
  await page.goto("/");

  const body = await submit(page, () =>
    page.getByRole("button", { name: "веганський протеїн до 40$" }).click(),
  );

  await expect(page.getByLabel("Search products")).toHaveValue("веганський протеїн до 40$");
  expect(body.filters).toMatchObject({ category: "protein", dietary: ["vegan"], max_price_usd: 40 });
  await expect(page.getByTestId("product-card").first()).toBeVisible();
});
