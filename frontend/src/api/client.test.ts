import { http, HttpResponse } from "msw";
import { describe, expect, it, vi } from "vitest";
import { apiError, server } from "@/test/server";
import { API } from "@/test/fixtures";
import { ApiError, buildUrl, errorMessage, onUnauthorized, request, tokenStore } from "./client";

describe("buildUrl", () => {
  it("drops empty values and encodes the rest", () => {
    expect(buildUrl("/contracts", { q: "IT support", division: "", status: undefined, window: 90, owner_id: null })).toBe(
      `${API}/contracts?q=IT+support&window=90`,
    );
  });
});

describe("request", () => {
  it("sends the bearer token and returns JSON", async () => {
    tokenStore.set("abc");
    let auth: string | null = null;
    server.use(
      http.get(`${API}/ping`, ({ request }) => {
        auth = request.headers.get("Authorization");
        return HttpResponse.json({ ok: true });
      }),
    );
    await expect(request("/ping")).resolves.toEqual({ ok: true });
    expect(auth).toBe("Bearer abc");
  });

  it("turns the shared error envelope into ApiError with field messages", async () => {
    server.use(
      http.post(`${API}/contracts`, () =>
        apiError(400, "validation_failed", "Some fields are missing or invalid", { owner_id: "Contract owner is required" }),
      ),
    );
    const error = await request("/contracts", { method: "POST", body: {} }).catch((e: unknown) => e);
    expect(error).toBeInstanceOf(ApiError);
    expect(error).toMatchObject({ status: 400, code: "validation_failed", fields: { owner_id: "Contract owner is required" } });
    expect(errorMessage(error)).toBe("Some fields are missing or invalid: Contract owner is required");
  });

  it("returns undefined for 204 No Content", async () => {
    server.use(http.delete(`${API}/thing`, () => new HttpResponse(null, { status: 204 })));
    await expect(request("/thing", { method: "DELETE" })).resolves.toBeUndefined();
  });

  it("calls the unauthorized handler on 401 when signed in", async () => {
    tokenStore.set("expired");
    const handler = vi.fn();
    onUnauthorized(handler);
    server.use(http.get(`${API}/auth/me`, () => apiError(401, "not_authenticated", "Token expired")));
    await expect(request("/auth/me")).rejects.toMatchObject({ status: 401 });
    expect(handler).toHaveBeenCalledOnce();
    onUnauthorized(null);
  });

  it("reports an unreachable server as a network error", async () => {
    server.use(http.get(`${API}/down`, () => HttpResponse.error()));
    await expect(request("/down")).rejects.toMatchObject({ code: "network_error", status: 0 });
  });
});
