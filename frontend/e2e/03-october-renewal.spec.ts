import { expect, test, type Page } from "@playwright/test";
import { advanceDays, openContract, signInAs } from "./helpers";

/**
 * UAT end-to-end scenario: replay of the October IT support renewal (NS-IT-0001), in the MVP's
 * scope. End 31 Oct 2026, 60 days' notice (deadline 1 Sep), auto-renews, high tier (150-day review).
 * Business date starts at 1 May 2026.
 */
test.describe.serial("October IT support renewal, end to end", () => {
  const contractStatus = (page: Page) => page.locator("main").getByTitle(/./).filter({ hasText: /^(Upcoming|Decision pending|Escalated|Decided|Notice missed)$/ }).first();

  test("1. Register: one record with owner, supplier, dates and notice deadline (REG-01, REN-01)", async ({ page }) => {
    await signInAs(page, "Priya Shah");
    await expect(page.getByTestId("business-date")).toHaveText("Fri, 1 May 2026");
    await openContract(page, "NS-IT-0001");
    await expect(page.getByRole("heading", { name: "IT Support Services" })).toBeVisible();
    await expect(page.getByTestId("notice-deadline")).toHaveText("1 Sep 2026");
    await expect(page.getByTestId("end-date")).toHaveText("31 Oct 2026");
    await expect(page.getByText("Auto-renews", { exact: true })).toBeVisible();
    await expect(page.getByText("SUP-10001")).toBeVisible();
    await expect(contractStatus(page)).toHaveText("Upcoming");
  });

  test("2. Early alert: 150 days out, owner and Procurement are alerted; it is on the dashboard (REN-04, DASH-02)", async ({ page }) => {
    await signInAs(page, "Priya Shah");
    await advanceDays(page, 33); // 3 Jun 2026 = 31 Oct - 150 days
    await expect(page.getByTestId("business-date")).toHaveText("Wed, 3 Jun 2026");

    await openContract(page, "NS-IT-0001");
    await expect(contractStatus(page)).toHaveText("Decision pending");
    const alerts = page.getByRole("list", { name: "Alerts" });
    const early = alerts.getByRole("listitem").filter({ hasText: "Early review (high tier)" });
    await expect(early).toContainText("Sent");
    await expect(early).toContainText("ravi.menon@northstar.example");
    await expect(early).toContainText("procurement@northstar.example");

    // DASH-02: in the 180-day window on the dashboard pipeline / due-soon list.
    await page.getByRole("link", { name: "Dashboard" }).click();
    await page.getByRole("radio", { name: "180d" }).click();
    await expect(page.getByRole("link", { name: "IT Support Services" }).first()).toBeVisible();
  });

  test("2b. The owner has a decision task and a simulated email (REN-02)", async ({ page }) => {
    await signInAs(page, "Ravi Menon");
    await page.getByRole("navigation", { name: "Main" }).getByRole("link", { name: /My tasks/ }).click();
    await expect(page.getByRole("list", { name: "Tasks" })).toContainText("Decide: IT Support Services");

    await page.getByRole("navigation", { name: "Main" }).getByRole("link", { name: "Outbox" }).click();
    await expect(page.getByRole("list", { name: "Messages" })).toContainText("IT Support Services");
  });

  test("2c. The owner goes out of office and names a delegate (REN-09)", async ({ page }) => {
    await signInAs(page, "Ravi Menon");
    await page.getByRole("link", { name: "Out of office" }).click();
    await page.getByRole("switch", { name: /I am out of office/ }).click();
    await page.getByLabel(/Delegate/).selectOption({ label: "Sara Kim · Contract owner · IT" });
    await page.getByRole("button", { name: "Save" }).click();
    await expect(page.getByText(/Out of office: Sara Kim covers for you/)).toBeVisible();
  });

  test("3. Escalation: no decision by 18 Aug, the manager is alerted; nothing renews (REN-05, REN-06)", async ({ page }) => {
    await signInAs(page, "Priya Shah");
    await advanceDays(page, 76); // 18 Aug 2026 = notice deadline - 14 days
    await expect(page.getByTestId("business-date")).toHaveText("Tue, 18 Aug 2026");

    await openContract(page, "NS-IT-0001");
    await expect(contractStatus(page)).toHaveText("Escalated");
    await expect(page.getByRole("list", { name: "Alerts" }).getByRole("listitem").filter({ hasText: "Escalation to manager" })).toContainText(
      "grace.liu@northstar.example",
    );
    await expect(page.getByTestId("decision-card")).toHaveCount(0); // still undecided: nothing auto-renewed

    await signInAs(page, "Grace Liu");
    await page.getByRole("navigation", { name: "Main" }).getByRole("link", { name: /My tasks/ }).click();
    const task = page.getByRole("list", { name: "Tasks" }).getByRole("listitem").filter({ hasText: "IT Support Services" });
    await expect(task).toContainText("Escalated to you");
    await expect(task).toContainText("Overdue");
  });

  test("4. Decision: the delegate records Renegotiate with a reason (REN-07, REN-09)", async ({ page }) => {
    await signInAs(page, "Sara Kim");
    await page.getByRole("navigation", { name: "Main" }).getByRole("link", { name: /My tasks/ }).click();
    const task = page.getByRole("list", { name: "Tasks" }).getByRole("listitem").filter({ hasText: "IT Support Services" });
    await expect(task).toContainText("As delegate");
    await task.getByRole("link").click();

    await expect(page.getByText(/You are deciding as delegate for/)).toContainText("Ravi Menon");
    await page.getByRole("radio", { name: /Renegotiate/ }).check({ force: true });
    await page.getByLabel(/Reason/).fill("Pricing is 12% above market; re-tender the support scope.");
    await page.getByRole("button", { name: "Record decision" }).click();
    await page.getByRole("button", { name: "Confirm decision" }).click();

    const card = page.getByTestId("decision-card");
    await expect(card).toContainText("Renegotiate");
    await expect(card).toContainText("Sara Kim as delegate for Ravi Menon");
    await expect(card).toContainText("Procurement opens the renewal request");
    await expect(contractStatus(page)).toHaveText("Decided");
  });

  test("5. Audit: the full history is there, append-only (NFR-05)", async ({ page }) => {
    await signInAs(page, "Priya Shah");
    await openContract(page, "NS-IT-0001");
    await page.getByRole("tab", { name: "Audit history" }).click();
    const history = page.getByRole("list", { name: "Audit history" });
    await expect(history.getByText("Decision recorded", { exact: true })).toBeVisible();
    await expect(history.getByText(/Renegotiate/)).toBeVisible();
    await expect(history.getByText("Task escalated", { exact: true })).toBeVisible();
    await expect(history.getByText("Alert sent", { exact: true }).first()).toBeVisible();

    // The global audit log (Procurement only) can filter by action and shows the delegation change.
    await page.getByRole("navigation", { name: "Main" }).getByRole("link", { name: "Audit log" }).click();
    await page.getByLabel("Action").selectOption("user.delegation_changed");
    await expect(page.getByRole("table", { name: "Audit entries" })).toContainText("Ravi Menon");
  });

  test("6. Dashboard counts the decision; the owner's reminders have stopped", async ({ page }) => {
    await signInAs(page, "Ravi Menon");
    // Back in the office.
    await page.getByRole("link", { name: "Out of office" }).click();
    await page.getByRole("switch", { name: /I am out of office/ }).click();
    await page.getByRole("button", { name: "Save" }).click();
    await expect(page.getByText("Delegation saved")).toBeVisible();

    await page.goto("/contracts?status=decided");
    await expect(page.getByRole("row").filter({ hasText: "NS-IT-0001" })).toContainText("Decided");
    await page.getByRole("navigation", { name: "Main" }).getByRole("link", { name: /My tasks/ }).click();
    await expect(page.getByRole("list", { name: "Tasks" }).filter({ hasText: "IT Support Services" })).toHaveCount(0);
  });
});
