// Waits until the E2E stack answers /health (used by `npm run e2e:fresh`).
const url = `${process.env.E2E_BASE_URL ?? "http://localhost:8081"}/health`;
const deadline = Date.now() + 180_000;
while (Date.now() < deadline) {
  try {
    if ((await fetch(url)).ok) process.exit(0);
  } catch {
    /* not up yet */
  }
  await new Promise((r) => setTimeout(r, 2000));
}
console.error(`Timed out waiting for ${url}`);
process.exit(1);
