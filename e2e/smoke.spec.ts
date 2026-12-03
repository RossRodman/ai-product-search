import { expect, test } from "@playwright/test";

test("home page renders the search form", async ({ page }) => {
  await page.goto("/");
  await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
  await expect(page.getByRole("textbox")).toBeVisible();
  await expect(page.getByRole("button", { name: "Search" })).toBeVisible();
});
