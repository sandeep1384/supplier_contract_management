import { screen, within } from "@testing-library/react";
import { http, HttpResponse } from "msw";
import { describe, expect, it } from "vitest";
import { API, helen } from "@/test/fixtures";
import { renderApp } from "@/test/render";
import { server } from "@/test/server";

describe("role-based navigation (ACC-01)", () => {
  it("gives Procurement the register tools, imports, audit and the demo clock", async () => {
    renderApp("/");
    const nav = await screen.findByRole("navigation", { name: "Main" });
    expect(within(nav).getByRole("link", { name: /Import tracker/ })).toBeInTheDocument();
    expect(within(nav).getByRole("link", { name: /Audit log/ })).toBeInTheDocument();
    expect(await screen.findByRole("button", { name: /Demo date/ })).toBeInTheDocument();
  });

  it("hides Procurement tools from leadership and blocks direct URLs", async () => {
    server.use(http.get(`${API}/auth/me`, () => HttpResponse.json(helen)));
    renderApp("/imports");
    expect(await screen.findByText("You don't have access to this page")).toBeInTheDocument();
    const nav = screen.getByRole("navigation", { name: "Main" });
    expect(within(nav).queryByRole("link", { name: /Import tracker/ })).not.toBeInTheDocument();
    expect(within(nav).queryByRole("link", { name: /Audit log/ })).not.toBeInTheDocument();
    // Leadership sees the business date but cannot move it.
    expect(screen.queryByRole("button", { name: /Demo date/ })).not.toBeInTheDocument();
  });
});
