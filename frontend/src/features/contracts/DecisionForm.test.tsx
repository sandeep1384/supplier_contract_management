import { screen } from "@testing-library/react";
import { http, HttpResponse } from "msw";
import { describe, expect, it } from "vitest";
import { API, contract } from "@/test/fixtures";
import { renderApp } from "@/test/render";
import { apiError, server } from "@/test/server";

describe("record a decision (REN-07)", () => {
  it("requires a decision and a reason", async () => {
    const { user } = renderApp("/contracts/1");
    await user.click(await screen.findByRole("button", { name: "Record decision" }));
    expect(screen.getByText("Choose Renew, Renegotiate or Exit")).toBeInTheDocument();
    expect(screen.getByText("Give a reason; it is kept in the audit trail")).toBeInTheDocument();
  });

  it("asks for confirmation, then posts the decision", async () => {
    let posted: unknown;
    server.use(
      http.post(`${API}/contracts/1/decision`, async ({ request }) => {
        posted = await request.json();
        return HttpResponse.json(
          {
            id: 7,
            contract_id: 1,
            term_end_date: "2026-10-31",
            decision: "renegotiate",
            reason: "Pricing 12% above market",
            decided_by: { id: 9, name: "Ravi Menon", on_behalf_of: null },
            decided_at: "2026-08-21T10:42:00Z",
            next_step: "Procurement opens the renewal request in the approval workflow",
          },
          { status: 201 },
        );
      }),
    );
    const { user } = renderApp("/contracts/1");
    await user.click(await screen.findByRole("radio", { name: /Renegotiate/ }));
    await user.type(screen.getByLabelText(/Reason/), "  Pricing 12% above market ");
    await user.click(screen.getByRole("button", { name: "Record decision" }));
    expect(screen.getByText('Record "Renegotiate"?')).toBeInTheDocument();
    expect(posted).toBeUndefined();

    await user.click(screen.getByRole("button", { name: "Confirm decision" }));
    expect(await screen.findByText("Decision recorded: Renegotiate")).toBeInTheDocument();
    expect(posted).toEqual({ decision: "renegotiate", reason: "Pricing 12% above market" });
  });

  it("explains a decision that someone else recorded first", async () => {
    server.use(
      http.post(`${API}/contracts/1/decision`, () => apiError(409, "conflict", "A decision is already recorded for this term")),
    );
    const { user } = renderApp("/contracts/1");
    await user.click(await screen.findByRole("radio", { name: /Exit/ }));
    await user.type(screen.getByLabelText(/Reason/), "Service no longer needed");
    await user.click(screen.getByRole("button", { name: "Record decision" }));
    await user.click(screen.getByRole("button", { name: "Confirm decision" }));
    expect(await screen.findByText(/already recorded for this term/)).toBeInTheDocument();
    expect(contract.id).toBe(1);
  });
});
