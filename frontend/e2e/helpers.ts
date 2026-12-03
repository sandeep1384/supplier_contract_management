import { expect, type Page } from "@playwright/test";

export type Persona = "Priya Shah" | "Ravi Menon" | "Sara Kim" | "Grace Liu" | "Helen Carter" | "Owen Hughes" | "Tom Okafor";

/** Sign in through the real sign-in page, as a demo persona. */
export async function signInAs(page: Page, name: Persona): Promise<void> {
  await page.goto("/login");
  await page.evaluate(() => localStorage.clear());
  await page.goto("/login");
  await page.getByRole("button", { name: new RegExp(`^Sign in as ${name}`) }).click();
  await expect(page.getByRole("heading", { name: `Hello, ${name.split(" ")[0]}` })).toBeVisible();
}

/** Procurement moves the demo clock forward through the header control. */
export async function advanceDays(page: Page, days: number): Promise<void> {
  await page.getByRole("button", { name: /Demo date/ }).click();
  const dialog = page.getByRole("dialog", { name: "Demo clock" });
  await dialog.getByLabel("Days to advance").fill(String(days));
  await dialog.getByRole("button", { name: "Advance" }).click();
  await expect(page.getByText(/^Business date is now/)).toBeVisible({ timeout: 60_000 });
  await page.keyboard.press("Escape");
}

/** Open a contract from the register by searching for its ID (REG-03: find it in a few clicks). */
export async function openContract(page: Page, ref: string): Promise<void> {
  await page.getByRole("navigation", { name: "Main" }).getByRole("link", { name: "Contract register" }).click();
  await page.getByRole("searchbox", { name: "Search contracts" }).fill(ref);
  const row = page.getByRole("row").filter({ hasText: ref });
  await expect(row).toHaveCount(1);
  await row.getByRole("link").first().click();
  await expect(page.getByRole("navigation", { name: "Breadcrumb" })).toContainText(ref);
}
