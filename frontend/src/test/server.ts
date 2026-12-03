import { http, HttpResponse } from "msw";
import { setupServer } from "msw/node";
import { API, contract, listItem, page, priya, summary, task, users } from "./fixtures";

/** Default happy-path handlers; tests override individual endpoints with server.use(...). */
export const handlers = [
  http.get(`${API}/auth/me`, () => HttpResponse.json(priya)),
  http.get(`${API}/admin/clock`, () => HttpResponse.json({ business_date: "2026-06-03", demo_mode: true })),
  http.get(`${API}/users`, () => HttpResponse.json(users)),
  http.get(`${API}/dashboard/summary`, () => HttpResponse.json(summary)),
  http.get(`${API}/tasks`, () => HttpResponse.json([task])),
  http.get(`${API}/contracts`, () => HttpResponse.json(page([listItem]))),
  http.get(`${API}/contracts/:id`, () => HttpResponse.json(contract)),
  http.get(`${API}/suppliers`, () => HttpResponse.json([contract.supplier])),
  http.get(`${API}/outbox`, () => HttpResponse.json(page([]))),
];

export const server = setupServer(...handlers);

export function apiError(status: number, code: string, message: string, fields?: Record<string, string>) {
  return HttpResponse.json({ error: { code, message, ...(fields ? { fields } : {}) } }, { status });
}
