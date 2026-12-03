import { fileURLToPath } from "node:url";
import { expect, test } from "@playwright/test";
import { openContract, signInAs } from "./helpers";

const SAMPLE_CSV = fileURLToPath(new URL("../../backend/sample_data/tracker_sample.csv", import.meta.url));

/** REG-01, REG-04, REG-05, REN-01: register by form and by CSV import; every key change is logged. */
test.describe.serial("contract register", () => {
  test("Procurement registers a contract; the notice deadline is computed (REG-01, REN-01)", async ({ page }) => {
    await signInAs(page, "Priya Shah");
    await page.getByRole("navigation", { name: "Main" }).getByRole("link", { name: "Contract register" }).click();
    await page.getByRole("link", { name: "New contract" }).click();

    // Every required field is enforced before anything is sent.
    await page.getByRole("button", { name: "Register contract" }).click();
    await expect(page.getByText("A named contract owner is required")).toBeVisible();

    await page.getByLabel(/Contract ID/).fill("NS-IT-E2E-01");
    await page.getByLabel(/^Title/).fill("Managed WAN Service");
    await page.getByLabel(/^Supplier/).click();
    await page.getByLabel(/^Supplier/).fill("Brightwave");
    await page.getByRole("option", { name: /Brightwave Networks/ }).click();
    await page.getByLabel(/Division/).selectOption("IT");
    await page.getByLabel(/Contract owner/).selectOption({ label: "Sara Kim · IT" });
    await page.getByLabel(/Start date/).fill("2025-03-01");
    await page.getByLabel(/End date/).fill("2027-02-28");
    await page.getByLabel(/Notice period/).fill("90");
    await page.getByLabel(/Annual value/).fill("72000");
    await expect(page.getByText(/Notice deadline will be/)).toContainText("30 Nov 2026");
    await page.getByRole("button", { name: "Register contract" }).click();

    await expect(page.getByRole("heading", { name: "Managed WAN Service" })).toBeVisible();
    await expect(page.getByTestId("notice-deadline")).toHaveText("30 Nov 2026");
    await expect(page.getByTestId("end-date")).toHaveText("28 Feb 2027");
  });

  test("a duplicate contract ID is rejected", async ({ page }) => {
    await signInAs(page, "Priya Shah");
    await page.goto("/contracts/new");
    await page.getByLabel(/Contract ID/).fill("NS-IT-0001");
    await page.getByLabel(/^Title/).fill("Duplicate");
    await page.getByLabel(/^Supplier/).click();
    await page.getByRole("option").first().click();
    await page.getByLabel(/Division/).selectOption("IT");
    await page.getByLabel(/Contract owner/).selectOption({ label: "Sara Kim · IT" });
    await page.getByLabel(/Start date/).fill("2025-01-01");
    await page.getByLabel(/End date/).fill("2026-12-31");
    await page.getByLabel(/Annual value/).fill("1000");
    // DUP-01 style hint: other contracts with the chosen supplier are shown before saving.
    await expect(page.getByText(/existing contract\(s\) with this supplier/)).toBeVisible();
    await page.getByRole("button", { name: "Register contract" }).click();
    await expect(page.getByText("The contract was not saved")).toBeVisible();
    await expect(page.getByText(/NS-IT-0001 already exists/).first()).toBeVisible();
  });

  test("editing a key field is logged with old and new value (REG-05)", async ({ page }) => {
    await signInAs(page, "Priya Shah");
    await openContract(page, "NS-IT-E2E-01");
    await page.getByRole("link", { name: "Edit contract" }).click();
    await page.getByLabel(/Annual value/).fill("81000");
    await page.getByRole("button", { name: "Save changes" }).click();
    await expect(page.getByText("Changes saved")).toBeVisible();

    await page.getByRole("tab", { name: "Audit history" }).click();
    const history = page.getByRole("list", { name: "Audit history" });
    await expect(history.getByText("Contract updated")).toBeVisible();
    await expect(history.getByText("72000.00")).toBeVisible();
    await expect(history.getByText("81000.00")).toBeVisible();
    await expect(history.getByText("by Priya Shah").first()).toBeVisible();
  });

  test("CSV import creates good rows and flags bad ones, never dropping them (REG-04)", async ({ page }) => {
    await signInAs(page, "Priya Shah");
    await page.getByRole("navigation", { name: "Main" }).getByRole("link", { name: "Import tracker" }).click();
    await page.getByTestId("import-file-input").setInputFiles(SAMPLE_CSV);

    await expect(page.getByTestId("import-Rows read")).toHaveText("6");
    await expect(page.getByTestId("import-Contracts created")).toHaveText("3");
    await expect(page.getByTestId("import-Rows flagged")).toHaveText("3");

    const flagged = page.getByRole("list", { name: "Flagged rows" });
    await expect(flagged.getByRole("listitem").filter({ has: page.getByText(/^Row \d+$/) })).toHaveCount(3);
    await expect(flagged).toContainText("NS-FAC-1001");
    await expect(flagged).toContainText("NS-HR-1001");
    await expect(flagged).toContainText("NS-IT-1002");

    // Dismiss one after "fixing" it; the dismissal is audited.
    await flagged.getByRole("button", { name: "Dismiss" }).first().click();
    await expect(page.getByText(/dismissed/).first()).toBeVisible();
    await expect(page.getByText("2 open")).toBeVisible();

    // The good rows are now in the register.
    await openContract(page, "NS-OPS-1001");
    await expect(page.getByRole("heading", { name: "Forklift Leasing" })).toBeVisible();
  });
});
