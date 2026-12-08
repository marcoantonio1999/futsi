// Synthetic reports and images only. No test request reaches FaceGuard.
import assert from "node:assert/strict";
import path from "node:path";
import { createRequire } from "node:module";

const require = createRequire(import.meta.url);
const { chromium } = require(process.env.FACEGUARD_TEST_PLAYWRIGHT || "playwright");
const stage = process.env.FACEGUARD_TEST_STATIC_DIR;
assert.ok(stage, "Set FACEGUARD_TEST_STATIC_DIR to a staged build");
const origin = "http://127.0.0.1:8765";
const day = "2026-11-17";
const daily = `/static/beverages/daily/${day}/`;
const reviewKey = "faceguard.beverages.reviews.v1";
const keys = ["a", "b", "c", "d"].map((letter) => letter.repeat(24));
const photo = Buffer.from("R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7", "base64");
const items = keys.map((id, index) => ({ id, file: `${id}.jpg`, camera: index === 3 ? "tertiary" : "primary",
  captured_at: `${day}T18:0${index}:00-06:00`, kind: "bottle", score: index === 1 ? .95 : .7, width: 640, height: 480, box: [15, 20, 50, 100] }));

const browser = await chromium.launch({ headless: true, chromiumSandbox: true,
  ...(process.env.FACEGUARD_TEST_CHROME ? { executablePath: process.env.FACEGUARD_TEST_CHROME } : { channel: "chrome" }),
  args: ["--disable-gpu", "--disable-background-networking"] });

try {
  const context = await browser.newContext({ viewport: { width: 1280, height: 820 }, reducedMotion: "reduce" });
  await context.addInitScript(({ key, id }) => {
    if (!sessionStorage.getItem("beverage-groups-test")) {
      localStorage.setItem(key, JSON.stringify({ [id]: "confirmed" }));
      sessionStorage.setItem("beverage-groups-test", "1");
    }
  }, { key: reviewKey, id: keys[0] });
  const downloaded = new Set();
  await context.route("**/*", (route) => {
    const request = route.request();
    const url = new URL(request.url());
    if (url.origin !== origin || request.method() !== "GET") return route.abort();
    if (url.pathname === "/api/status") return route.fulfill({ json: { running: true } });
    if (url.pathname === "/static/beverages/daily/history.json") return route.fulfill({ json: { version: 1, days: [day] } });
    if (url.pathname === `${daily}index.json`) return route.fulfill({ json: {
      version: 1, state: "completed", started_at: `${day}T17:00:00-06:00`, ended_at: `${day}T19:00:00-06:00`,
      target: 5, captured: 5, analyzed: 5, items, groups: [keys.slice(0, 3), [keys[3]]],
    } });
    if (url.pathname.startsWith(`${daily}frames/`)) {
      downloaded.add(path.basename(url.pathname));
      return route.fulfill({ contentType: "image/gif", body: photo });
    }
    if (url.pathname === "/") return route.fulfill({ path: path.join(stage, "face-station", "index.html") });
    if (/^\/static\/assets\/[\w.-]+$/.test(url.pathname)) return route.fulfill({ path: path.join(stage, "assets", path.basename(url.pathname)) });
    return route.fulfill({ status: 404 });
  });

  const page = await context.newPage();
  page.setDefaultTimeout(9000);
  await page.clock.setFixedTime(new Date("2026-11-18T20:00:00Z"));
  await page.goto(`${origin}/#bebidas`, { waitUntil: "domcontentloaded" });
  const cards = page.getByRole("button", { name: /^Ver evidencia:/ });
  const primary = cards.filter({ has: page.getByRole("img", { name: /ELP 1/ }) });
  const group = primary.locator("..");
  await group.getByText("Confirmado", { exact: true }).waitFor();
  assert.equal(await cards.count(), 2);
  assert.match(await group.innerText(), /18:00–18:02 · 3 capturas/);
  await page.waitForFunction(() => document.querySelector('button[aria-label*="ELP 1"] image'));
  assert.equal(await primary.locator("image").getAttribute("href"), `${daily}frames/${keys[1]}.jpg`);
  assert.ok(!downloaded.has(`${keys[0]}.jpg`) && !downloaded.has(`${keys[2]}.jpg`));

  await primary.click();
  const dialog = page.getByRole("dialog");
  const capture = dialog.getByLabel("Captura de evidencia");
  assert.equal(await capture.locator("option").count(), 3);
  assert.equal(await capture.inputValue(), "1");
  assert.match(await capture.locator("option").nth(1).textContent(), /martes 17 de noviembre · 18:01/);
  await dialog.getByRole("button", { name: "Captura siguiente" }).click();
  assert.equal(await dialog.locator("image").first().getAttribute("href"), `${daily}frames/${keys[2]}.jpg`);
  await page.goBack();
  await dialog.waitFor({ state: "hidden" });

  await primary.click();
  await dialog.getByRole("button", { name: "Descartar", exact: true }).click();
  await page.getByLabel("Estado de revisión").selectOption("dismissed");
  await group.getByText("Descartado", { exact: true }).waitFor();
  assert.equal(await cards.count(), 1);
  assert.deepEqual(JSON.parse(await page.evaluate((key) => localStorage.getItem(key), reviewKey)),
    Object.fromEntries(keys.slice(0, 3).map((id) => [id, "dismissed"])));
  console.log("Bebidas: un grupo por tarjeta, portada, todas las fotos, revisión y volver verificados.");
} finally {
  await browser.close();
}
