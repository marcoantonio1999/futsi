// Verify real browser scrolling against a bounded fixture, without opening production photos.
import assert from "node:assert/strict";
import { createRequire } from "node:module";

const require = createRequire(import.meta.url);
const { chromium } = require(process.env.FACEGUARD_TEST_PLAYWRIGHT || "playwright");
const origin = "http://127.0.0.1:8765";
const beveragePath = "/static/beverages/";
const days = ["2026-11-13", "2026-11-12", "2026-11-11", "2026-11-10", "2026-11-09", "2026-11-08"];
const counts = [30, 10, 3, 3, 3, 1];
const browser = await chromium.launch({ headless: true, chromiumSandbox: true,
  ...(process.env.FACEGUARD_TEST_CHROME ? { executablePath: process.env.FACEGUARD_TEST_CHROME } : { channel: "chrome" }),
  args: ["--disable-gpu", "--disable-background-networking"] });

try {
  const context = await browser.newContext({ viewport: { width: 1200, height: 750 }, reducedMotion: "reduce" });
  const requests = new Set();
  const photos = new Set();
  await context.route("**/*", (route) => {
    const req = route.request();
    const url = new URL(req.url());
    if (url.origin !== origin || req.method() !== "GET") return route.abort();
    if (url.pathname === "/api/status") return route.fulfill({ json: { running: true, online: true } });
    if (url.pathname === beveragePath + "daily/history.json") return route.fulfill({ json: { version: 1, days } });
    const index = days.findIndex((day) => url.pathname === `${beveragePath}daily/${day}/index.json`);
    if (index >= 0) {
      const day = days[index];
      const count = counts[index];
      requests.add(day);
      const items = Array.from({ length: count }, (_, i) => {
        const id = (index * 100 + i).toString(16).padStart(24, "0");
        return { id, file: `${id}.jpg`, camera: index === 5 ? "tertiary" : "primary", kind: "bottle", box: [10, 20, 40, 70],
          width: 1280, height: 720, captured_at: `${day}T18:${String(count - i).padStart(2, "0")}:00-06:00` };
      });
      return route.fulfill({ json: { version: 1, state: "completed", started_at: `${day}T18:00:00-06:00`, ended_at: `${day}T19:00:00-06:00`,
        captured: count, analyzed: count, target: count, items } });
    }
    if (url.pathname.includes("/frames/")) photos.add(url.pathname);
    if (url.pathname.startsWith(beveragePath) || url.pathname.startsWith("/api/")) return route.fulfill({ status: 404 });
    return route.continue();
  });

  const page = await context.newPage();
  await page.clock.setFixedTime(new Date("2026-11-13T19:00:00Z"));
  const open = () => page.goto(`${origin}/#bebidas`, { waitUntil: "domcontentloaded" });
  const candidates = page.getByRole("button", { name: /^Ver evidencia:/ });
  const day = (value) => page.locator(`[data-beverage-day="${value}"]`);
  const bottom = () => page.evaluate(() => window.scrollTo(0, document.scrollingElement.scrollHeight));
  const waitForCount = (count) => page.waitForFunction((n) => document.querySelectorAll('button[aria-label^="Ver evidencia:"]').length >= n, count);
  page.setDefaultTimeout(9000);

  await open();
  await waitForCount(12);
  assert.equal(await candidates.count(), 12);
  assert.deepEqual([...requests].sort(), days.slice(0, 4).sort());
  assert.ok(photos.size <= 12);
  assert.equal(await page.getByRole("button", { name: /Ver más (días|evidencias)/ }).count(), 0);

  await bottom();
  await waitForCount(24);
  assert.equal(await day(days[0]).getByRole("button", { name: /^Ver evidencia:/ }).count(), 24);
  assert.equal(await day(days[1]).count(), 0);
  assert.ok(!requests.has(days[4]));
  await bottom();
  await waitForCount(36);
  await day(days[1]).waitFor();
  assert.ok(!requests.has(days[4]));

  for (const count of [46, 48, 50]) {
    await bottom();
    await waitForCount(count);
  }
  await page.getByTestId("beverage-scroll-end").waitFor({ state: "detached" });
  assert.deepEqual(await page.locator("[data-beverage-day]").evaluateAll(nodes => nodes.map(node => node.dataset.beverageDay)), days);
  assert.equal(await candidates.count(), 50);

  requests.clear();
  await page.reload({ waitUntil: "domcontentloaded" });
  await waitForCount(12);
  await page.getByLabel("Cámara").selectOption("tertiary");
  await day(days[5]).getByRole("button", { name: /ELP 2/ }).waitFor();
  assert.equal(await candidates.count(), 1);
  assert.ok(requests.has(days[5]));
  console.log("Bebidas: carga de fotos y fechas al desplazarse, orden conservado y filtros sin pulsar botones.");
} finally {
  await browser.close();
}
