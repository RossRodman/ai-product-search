import { expect, test, type Page } from "@playwright/test";
import type { SearchResponse } from "../src/lib/search-response";

async function search(page: Page, query: string) {
  await page.goto("/");
  await page.getByLabel("Search products").fill(query);
  const [response] = await Promise.all([
    page.waitForResponse((r) => r.url().includes("/api/search")),
    page.getByRole("button", { name: "Search" }).click(),
  ]);
  return (await response.json()) as SearchResponse;
}

const summary = (page: Page) => page.getByRole("complementary", { name: "AI summary" });

test("shows the AI summary with prices filled in from the search results", async ({ page }) => {
  const requests: { query: string; ids: string[] }[] = [];
  await page.route("**/api/explain", async (route) => {
    const body = route.request().postDataJSON() as { query: string; ids: string[] };
    requests.push(body);
    await route.fulfill({
      json: {
        explanation: {
          summary: "Plant-based protein powders that fit the request.",
          picks: [
            { id: body.ids[1], reason: "Hemp or pea protein, vegan." },
            { id: "p999", reason: "A product the search did not return." },
            { id: body.ids[0], reason: "Vegan and in stock." },
          ],
        },
        cached: false,
      },
    });
  });

  const results = (await search(page, "vegan protein under $40")).results;

  await expect(summary(page)).toContainText("Plant-based protein powders that fit the request.");
  expect(requests).toHaveLength(1);
  expect(requests[0].ids).toEqual(results.slice(0, 5).map((p) => p.id));
  expect(requests[0].query).not.toContain("$");

  const picks = page.getByTestId("ai-pick");
  await expect(picks).toHaveCount(2);
  for (const [i, product] of [results[1], results[0]].entries()) {
    await expect(picks.nth(i)).toContainText(product.name);
    await expect(picks.nth(i).getByTestId("pick-price")).toHaveText(product.price.formatted);
  }
});

test("shows nothing when there is no explanation", async ({ page }) => {
  await page.route("**/api/explain", (route) =>
    route.fulfill({ json: { explanation: null, cached: false } }),
  );

  await search(page, "vegan protein under $40");

  await expect(page.getByTestId("product-card").first()).toBeVisible();
  await expect(page.getByText("Writing an AI summary…")).toHaveCount(0);
  await expect(summary(page)).toHaveCount(0);
});

test("shows nothing when the explanation request fails", async ({ page }) => {
  await page.route("**/api/explain", (route) =>
    route.fulfill({ status: 500, json: { error: "Explanation failed" } }),
  );

  await search(page, "cheapest keto snacks");

  await expect(page.getByTestId("product-card").first()).toBeVisible();
  await expect(page.getByText("Writing an AI summary…")).toHaveCount(0);
  await expect(summary(page)).toHaveCount(0);
});

test("without an LLM the real API returns no summary and the results stay", async ({ page }) => {
  const [explain] = await Promise.all([
    page.waitForResponse((r) => r.url().includes("/api/explain")),
    search(page, "chocolate protein bar"),
  ]);

  expect(await explain.json()).toEqual({ explanation: null, cached: false });
  await expect(page.getByTestId("product-card").first()).toBeVisible();
  await expect(summary(page)).toHaveCount(0);
});
