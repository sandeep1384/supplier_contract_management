import { screen } from "@testing-library/react";
import { http, HttpResponse } from "msw";
import { describe, expect, it } from "vitest";
import { API, listItem, page } from "@/test/fixtures";
import { renderApp } from "@/test/render";
import { server } from "@/test/server";

describe("dashboard (DASH-02, DASH-03)", () => {
  it("shows the headline counts and the contracts due in 90 days by default", async () => {
    const windows: (string | null)[] = [];
    server.use(
      http.get(`${API}/contracts`, ({ request }) => {
        windows.push(new URL(request.url).searchParams.get("window"));
        return HttpResponse.json(page([listItem]));
      }),
    );
    renderApp("/");
    expect(await screen.findByTestId("kpi-Escalated")).toHaveTextContent("1");
    expect(screen.getByTestId("kpi-Notice missed")).toHaveTextContent("1");
    expect(screen.getByTestId("kpi-Expired, undecided")).toHaveTextContent("0");
    expect(await screen.findAllByText("IT Support Services")).not.toHaveLength(0);
    expect(windows).toContain("90");
    expect(windows).toContain("180"); // high-value attention list
  });

  it("switches the window", async () => {
    const windows: (string | null)[] = [];
    server.use(
      http.get(`${API}/contracts`, ({ request }) => {
        windows.push(new URL(request.url).searchParams.get("window"));
        return HttpResponse.json(page([]));
      }),
    );
    const { user } = renderApp("/");
    await user.click(await screen.findByRole("radio", { name: "30d" }));
    expect(await screen.findByText("Nothing due in the next 30 days")).toBeInTheDocument();
    expect(windows).toContain("30");
  });
});
