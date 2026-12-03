import { screen } from "@testing-library/react";
import { http, HttpResponse } from "msw";
import { describe, expect, it } from "vitest";
import { tokenStore } from "@/api/client";
import { API, priya } from "@/test/fixtures";
import { renderApp } from "@/test/render";
import { apiError, server } from "@/test/server";

describe("sign-in (ACC-01, NFR-03)", () => {
  it("redirects to sign-in when there is no session", async () => {
    renderApp("/contracts", { signedIn: false });
    expect(await screen.findByRole("heading", { name: "Sign in" })).toBeInTheDocument();
  });

  it("signs in with a demo persona and lands on the dashboard", async () => {
    let body: unknown;
    server.use(
      http.post(`${API}/auth/login`, async ({ request }) => {
        body = await request.json();
        return HttpResponse.json({ access_token: "jwt-123", token_type: "bearer", user: priya });
      }),
    );
    const { user } = renderApp("/", { signedIn: false });
    await user.click(await screen.findByRole("button", { name: /Sign in as Priya Shah/ }));
    expect(await screen.findByRole("heading", { name: "Hello, Priya" })).toBeInTheDocument();
    expect(body).toEqual({ email: "priya.shah@northstar.example" });
    expect(tokenStore.get()).toBe("jwt-123");
  });

  it("explains an unknown email", async () => {
    server.use(http.post(`${API}/auth/login`, () => apiError(401, "not_authenticated", "Unknown user")));
    const { user } = renderApp("/", { signedIn: false });
    await user.type(await screen.findByLabelText("Work email"), "nobody@northstar.example");
    await user.click(screen.getByRole("button", { name: "Continue" }));
    expect(await screen.findByText("No account uses that email address.")).toBeInTheDocument();
  });

  it("signs out when the token has expired", async () => {
    server.use(http.get(`${API}/auth/me`, () => apiError(401, "not_authenticated", "Token expired")));
    renderApp("/");
    expect(await screen.findByRole("heading", { name: "Sign in" })).toBeInTheDocument();
    expect(tokenStore.get()).toBeNull();
  });
});
