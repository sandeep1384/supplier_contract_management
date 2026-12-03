import type { FullConfig } from "@playwright/test";

const FRESH_DATE = "2026-05-01";

/** The scenario replays the October renewal from the seeded start date, so refuse stale data. */
export default async function globalSetup(config: FullConfig): Promise<void> {
  const baseURL = config.projects[0]!.use.baseURL!;
  const hint =
    "Start a fresh stack from the repo root:\n" +
    "  docker compose -f docker-compose.e2e.yml -p northstar-e2e down\n" +
    "  docker compose -f docker-compose.e2e.yml -p northstar-e2e up -d --build";

  let health: Response;
  try {
    health = await fetch(`${baseURL}/health`);
  } catch {
    throw new Error(`The app is not reachable at ${baseURL}.\n${hint}`);
  }
  if (!health.ok) throw new Error(`${baseURL}/health answered ${health.status}.\n${hint}`);

  const login = await fetch(`${baseURL}/api/v1/auth/login`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ email: "priya.shah@northstar.example" }),
  });
  const { access_token } = (await login.json()) as { access_token: string };
  const clock = (await (
    await fetch(`${baseURL}/api/v1/admin/clock`, { headers: { Authorization: `Bearer ${access_token}` } })
  ).json()) as { business_date: string };

  if (clock.business_date !== FRESH_DATE) {
    throw new Error(`The business date is ${clock.business_date}, not the seeded ${FRESH_DATE}: the data is not fresh.\n${hint}`);
  }
}
