import { screen, within } from "@testing-library/react";
import { http, HttpResponse } from "msw";
import { describe, expect, it } from "vitest";
import { API, contract, helen, ravi } from "@/test/fixtures";
import { renderApp } from "@/test/render";
import { apiError, server } from "@/test/server";

describe("contract detail", () => {
  it("shows the notice deadline next to the end date (REN-01) and the alert timeline", async () => {
    renderApp("/contracts/1");
    expect(await screen.findByRole("heading", { name: "IT Support Services" })).toBeInTheDocument();
    expect(screen.getByTestId("notice-deadline")).toHaveTextContent("1 Sep 2026");
    expect(screen.getByTestId("end-date")).toHaveTextContent("31 Oct 2026");
    const alerts = screen.getByRole("list", { name: "Alerts" });
    expect(within(alerts).getByText("Early review (high tier)")).toBeInTheDocument();
    expect(within(alerts).getByText("90 days to expiry")).toBeInTheDocument();
  });

  it("gives no hint that a hidden contract exists (ACC-02)", async () => {
    server.use(http.get(`${API}/contracts/:id`, () => apiError(404, "not_found", "Contract not found")));
    renderApp("/contracts/4");
    expect(await screen.findByText("Contract not found")).toBeInTheDocument();
    expect(screen.getByText("It does not exist, or you do not have access to it.")).toBeInTheDocument();
  });

  it("shows read-only users that a decision is pending, without a form (REN-06)", async () => {
    server.use(
      http.get(`${API}/auth/me`, () => HttpResponse.json(helen)),
      http.get(`${API}/contracts/:id`, () =>
        HttpResponse.json({ ...contract, permissions: { can_edit: false, can_decide: false } }),
      ),
    );
    renderApp("/contracts/1");
    expect(await screen.findByText(/Waiting for Ravi Menon/)).toBeInTheDocument();
    expect(screen.queryByRole("form", { name: "Record renewal decision" })).not.toBeInTheDocument();
    expect(screen.queryByRole("link", { name: "Edit contract" })).not.toBeInTheDocument();
  });

  it("shows a recorded decision with who decided and the next step", async () => {
    server.use(
      http.get(`${API}/contracts/:id`, () =>
        HttpResponse.json({
          ...contract,
          renewal: {
            ...contract.renewal,
            status: "decided",
            decision: {
              id: 7,
              contract_id: 1,
              term_end_date: "2026-10-31",
              decision: "renegotiate",
              reason: "Pricing is 12% above market",
              decided_by: { id: 10, name: "Sara Kim", on_behalf_of: { id: 9, name: "Ravi Menon" } },
              decided_at: "2026-08-21T10:42:00Z",
              next_step: "Procurement opens the renewal request in the approval workflow",
            },
          },
        }),
      ),
    );
    renderApp("/contracts/1");
    const card = await screen.findByTestId("decision-card");
    expect(card).toHaveTextContent("Renegotiate");
    expect(card).toHaveTextContent("Sara Kim as delegate for Ravi Menon");
    expect(card).toHaveTextContent("Procurement opens the renewal request");
  });

  it("tells a delegate they are acting for the owner (REN-09)", async () => {
    server.use(http.get(`${API}/auth/me`, () => HttpResponse.json({ ...ravi, id: 10, name: "Sara Kim" })));
    renderApp("/contracts/1");
    expect(await screen.findByText(/You are deciding as delegate for/)).toHaveTextContent("Ravi Menon");
  });
});
