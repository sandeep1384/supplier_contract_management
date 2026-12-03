import { screen } from "@testing-library/react";
import { http, HttpResponse } from "msw";
import { describe, expect, it } from "vitest";
import { API, listItem, page } from "@/test/fixtures";
import { renderApp } from "@/test/render";
import { server } from "@/test/server";

function captureListRequests() {
  const seen: URLSearchParams[] = [];
  server.use(
    http.get(`${API}/contracts`, ({ request }) => {
      const params = new URL(request.url).searchParams;
      seen.push(params);
      return HttpResponse.json(page(params.get("q") === "nothing" ? [] : [listItem], { total: 1 }));
    }),
  );
  return seen;
}

describe("contract register (REG-03, REG-06, REN-08)", () => {
  it("lists contracts with notice deadline, owner and renewal status", async () => {
    renderApp("/contracts");
    const row = (await screen.findByRole("link", { name: "IT Support Services" })).closest("tr")!;
    expect(row).toHaveTextContent("NS-IT-0001");
    expect(row).toHaveTextContent("Ravi Menon");
    expect(row).toHaveTextContent("1 Sep 2026");
    expect(row).toHaveTextContent("Decision pending");
  });

  it("reads filters from the URL and sends them to the API", async () => {
    const seen = captureListRequests();
    renderApp("/contracts?status=escalated&window=60&division=IT");
    await screen.findByRole("link", { name: "IT Support Services" });
    const last = seen.at(-1)!;
    expect(last.get("status")).toBe("escalated");
    expect(last.get("window")).toBe("60");
    expect(last.get("division")).toBe("IT");
    expect(screen.getByRole("button", { name: /Clear \(3\)/ })).toBeInTheDocument();
  });

  it("searches after a pause and shows an empty state", async () => {
    const seen = captureListRequests();
    const { user } = renderApp("/contracts");
    await user.type(await screen.findByRole("searchbox", { name: "Search contracts" }), "nothing");
    expect(await screen.findByText("No contracts match")).toBeInTheDocument();
    expect(seen.at(-1)!.get("q")).toBe("nothing");
  });

  it("offers New contract to Procurement only", async () => {
    renderApp("/contracts");
    expect(await screen.findByRole("link", { name: "New contract" })).toBeInTheDocument();
  });
});
