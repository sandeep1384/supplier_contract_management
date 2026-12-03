import { expect, test } from "@playwright/test";
import { openContract, signInAs } from "./helpers";

/** ACC-01 / ACC-02: each role sees and does only what it should; confidential contracts stay hidden. */
test.describe("access control", () => {
  test("Procurement sees the confidential HR contract, flagged as confidential", async ({ page }) => {
    await signInAs(page, "Priya Shah");
    await openContract(page, "NS-HR-0001");
    await expect(page.getByText("Confidential", { exact: true })).toBeVisible();
    await expect(page.getByRole("link", { name: "Edit contract" })).toBeVisible();
  });

  test("leadership cannot find the confidential contract, by search or by URL", async ({ page }) => {
    await signInAs(page, "Helen Carter");
    const nav = page.getByRole("navigation", { name: "Main" });
    await expect(nav.getByRole("link", { name: "Import tracker" })).toHaveCount(0);
    await expect(nav.getByRole("link", { name: "Audit log" })).toHaveCount(0);

    await nav.getByRole("link", { name: "Contract register" }).click();
    await page.getByRole("searchbox", { name: "Search contracts" }).fill("NS-HR-0001");
    await expect(page.getByText("No contracts match")).toBeVisible();

    // Leadership can read other contracts, but not edit or decide (read-only).
    await page.getByRole("searchbox", { name: "Search contracts" }).fill("NS-IT-0001");
    await page.getByRole("row").filter({ hasText: "NS-IT-0001" }).getByRole("link").first().click();
    await expect(page.getByText(/Waiting for Ravi Menon/)).toBeVisible();
    await expect(page.getByRole("link", { name: "Edit contract" })).toHaveCount(0);

    // A direct link to the hidden contract gives no hint it exists.
    await page.goto("/contracts/4"); // NS-HR-0001 is the fourth seeded contract
    await expect(page.getByText("Contract not found")).toBeVisible();
  });

  test("an owner from another division cannot see it; its owner can", async ({ page }) => {
    await signInAs(page, "Ravi Menon");
    await page.goto("/contracts?q=NS-HR-0001");
    await expect(page.getByText("No contracts match")).toBeVisible();

    await signInAs(page, "Owen Hughes");
    await openContract(page, "NS-HR-0001");
    await expect(page.getByRole("heading", { name: /Employee Assistance Programme/ })).toBeVisible();
  });

  test("Procurement-only pages are blocked for owners", async ({ page }) => {
    await signInAs(page, "Ravi Menon");
    await page.goto("/audit");
    await expect(page.getByText("You don't have access to this page")).toBeVisible();
  });
});
