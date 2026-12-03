import { screen } from "@testing-library/react";
import { http, HttpResponse } from "msw";
import { describe, expect, it } from "vitest";
import { API, contract } from "@/test/fixtures";
import { renderApp } from "@/test/render";
import { apiError, server } from "@/test/server";

describe("register a contract (REG-01, REG-05)", () => {
  it("lists every missing required field before calling the API", async () => {
    let called = false;
    server.use(
      http.post(`${API}/contracts`, () => {
        called = true;
        return HttpResponse.json(contract, { status: 201 });
      }),
    );
    const { user } = renderApp("/contracts/new");
    await user.click(await screen.findByRole("button", { name: "Register contract" }));
    expect(screen.getByText("Contract ID is required")).toBeInTheDocument();
    expect(screen.getByText("A named contract owner is required")).toBeInTheDocument();
    expect(screen.getByText("Choose a supplier from the ERP list")).toBeInTheDocument();
    expect(called).toBe(false);
  });

  it("asks for the review lead when the tier is high", async () => {
    const { user } = renderApp("/contracts/new");
    await user.selectOptions(await screen.findByLabelText(/Tier/), "high");
    expect(screen.getByLabelText(/First review/)).toBeInTheDocument();
  });

  it("shows server-side field errors next to the fields", async () => {
    server.use(
      http.get(`${API}/contracts`, () => HttpResponse.json({ items: [], page: 1, size: 5, total: 0 })),
      http.post(`${API}/contracts`, () =>
        apiError(400, "validation_failed", "Some fields are missing or invalid", {
          erp_supplier_id: "Unknown ERP supplier ID; suppliers come from the ERP mirror",
        }),
      ),
    );
    const { user } = renderApp("/contracts/new");
    await user.type(await screen.findByLabelText(/Contract ID/), "NS-IT-0999");
    await user.type(screen.getByLabelText(/^Title/), "Managed WAN");
    await user.click(screen.getByLabelText(/^Supplier/));
    await user.click(await screen.findByRole("option", { name: /Corelink/ }));
    await user.selectOptions(screen.getByLabelText(/Division/), "IT");
    await user.selectOptions(screen.getByLabelText(/Contract owner/), "9");
    await user.type(screen.getByLabelText(/Start date/), "2025-01-01");
    await user.type(screen.getByLabelText(/End date/), "2027-01-01");
    await user.type(screen.getByLabelText(/Annual value/), "50000");
    expect(screen.getByText(/Notice deadline will be/)).toHaveTextContent("2 Nov 2026");

    await user.click(screen.getByRole("button", { name: "Register contract" }));
    expect(await screen.findByText(/Unknown ERP supplier ID/)).toBeInTheDocument();
  });

  it("sends only the changed fields when editing", async () => {
    let body: unknown;
    server.use(
      http.put(`${API}/contracts/1`, async ({ request }) => {
        body = await request.json();
        return HttpResponse.json({ ...contract, notice_days: 90 });
      }),
    );
    const { user } = renderApp("/contracts/1/edit");
    const notice = await screen.findByLabelText(/Notice period/);
    await user.clear(notice);
    await user.type(notice, "90");
    await user.click(screen.getByRole("button", { name: "Save changes" }));
    expect(await screen.findByText("Changes saved")).toBeInTheDocument();
    expect(body).toEqual({ notice_days: 90 });
  });
});
