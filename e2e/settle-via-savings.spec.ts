import { test, expect } from "@playwright/test";

test("Admin settles a defaulted loan via savings and sees it marked repaid", async ({ page }) => {
  await page.goto("http://localhost:5173/auth", { waitUntil: "domcontentloaded" });
  await expect(page.locator("input[type='email']")).toBeVisible();
  await page.locator("input[type='email']").fill("${ADMIN_EMAIL}");
  await expect(page.locator("input[type='password']")).toBeVisible();
  await page.locator("input[type='password']").fill("${ADMIN_PASSWORD}");
  await expect(page.locator("button[type='submit']")).toBeVisible();
  await page.locator("button[type='submit']").click();
  await page.goto("http://localhost:5173/admin/personal-loans", { waitUntil: "domcontentloaded" });
  await expect(page.getByText("Settle")).toBeVisible();
  await page.getByText("Settle").click();
  await expect(page.getByText("Settle via Savings")).toBeVisible();
  await page.getByText("Settle via Savings").click();
  await expect(page.getByText("Settle")).toBeVisible();
  await page.getByText("Settle").click();
  await expect(page.locator("body")).toContainText("Settlement complete");
});
