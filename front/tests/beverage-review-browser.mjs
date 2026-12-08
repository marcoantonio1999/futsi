// Optional local smoke test. Uses an isolated browser profile and never changes FaceGuard data.
import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { mkdir } from "node:fs/promises";
import { fileURLToPath } from "node:url";

const require = createRequire(import.meta.url);
const { chromium } = require(process.env.FACEGUARD_TEST_PLAYWRIGHT || "playwright");
const origin = "http://127.0.0.1:8765";
const output = new URL("../../qa/artifacts/", import.meta.url);
await mkdir(output, { recursive: true });
const browser = await chromium.launch({ headless: true, chromiumSandbox: true, executablePath: process.env.FACEGUARD_TEST_EDGE,
  args: ["--disable-gpu", "--disable-background-networking"] });

try {
  const context = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  await context.route("**/*", (route) => {
    const url = new URL(route.request().url());
    if (url.origin !== origin) return route.abort();
    // This smoke test checks a real trial JPEG and its review controls, not the full archive.
    if (url.pathname.startsWith("/static/beverages/daily/")) return route.fulfill({ status: 404 });
    return route.continue();
  });
  const page = await context.newPage();
  const open = () => page.goto(`${origin}/#bebidas`, { waitUntil: "domcontentloaded" });
  const visible = (locator) => locator.waitFor({ state: "visible", timeout: 15000 });
  const heading = page.getByRole("heading", { name: "Verificación de bebidas" });
  const candidates = page.getByRole("button", { name: /^Ver evidencia:/ });
  const state = page.getByLabel("Estado de revisión");
  const dialog = page.getByRole("dialog");
  const response = await context.request.get(`${origin}/static/beverages/index.json`);
  assert.equal(response.status(), 200);
  const legacy = await response.json();
  const dateParts = Object.fromEntries(new Intl.DateTimeFormat("en-CA", { timeZone: "America/Mexico_City", year: "numeric", month: "2-digit", day: "2-digit" })
    .formatToParts(new Date(legacy.items[0].captured_at)).map(({ type, value }) => [type, value]));
  const legacyGroup = page.locator(`[data-beverage-day="${dateParts.year}-${dateParts.month}-${dateParts.day}"]`);
  await open();
  await visible(heading);
  assert.equal(await page.locator('input[type="date"]').count(), 0);
  await visible(page.getByTestId("beverage-candidates"));
  await visible(legacyGroup);
  assert.ok(await page.getByTestId("tab-beverages").isVisible());
  const firstLegacy = legacyGroup.getByRole("button", { name: /^Ver evidencia:/ }).first();
  await firstLegacy.scrollIntoViewIfNeeded();
  const imagePath = await firstLegacy.locator("image").getAttribute("href");
  assert.ok(imagePath?.startsWith("/static/beverages/frames/"));
  const evidenceResponse = await context.request.get(`${origin}${imagePath}`);
  assert.equal(evidenceResponse.status(), 200);
  assert.match(evidenceResponse.headers()["content-type"], /image\/jpeg/);

  await firstLegacy.click();
  await visible(dialog.getByText("Foto completa", { exact: true }));
  await visible(dialog.getByText("Acercamiento", { exact: true }));
  await dialog.getByRole("button", { name: "Confirmar recipiente" }).click();
  await state.selectOption("confirmed");
  await visible(candidates.first());
  assert.equal(await candidates.count(), 1);

  await page.reload({ waitUntil: "domcontentloaded" });
  await visible(page.getByTestId("beverage-candidates"));
  await state.selectOption("confirmed");
  await visible(legacyGroup);
  await visible(candidates.first());
  assert.equal(await candidates.count(), 1);
  await candidates.first().click();
  await dialog.getByRole("button", { name: "Descartar", exact: true }).click();
  await state.selectOption("dismissed");
  await visible(candidates.first());
  assert.equal(await candidates.count(), 1);
  await candidates.first().click();
  await dialog.getByRole("button", { name: "Volver a revisión" }).click();
  await state.selectOption("all");
  await visible(candidates.first());
  assert.deepEqual(JSON.parse(await page.evaluate(() => localStorage.getItem("faceguard.beverages.reviews.v1"))), {});
  await page.screenshot({ path: fileURLToPath(new URL("verificacion-bebidas.png", output)), animations: "disabled" });
  await candidates.first().click();
  await visible(dialog.getByText("Foto completa", { exact: true }));
  await page.screenshot({ path: fileURLToPath(new URL("detalle-bebidas.png", output)), animations: "disabled" });
  await dialog.getByRole("button", { name: "Cerrar evidencia" }).click();
  await page.getByTestId("tab-dashboard").click();
  assert.equal(await page.getByTestId("beverage-review").count(), 0);
  console.log("Beverages: gallery, real JPEG, zoom, confirm, reload, dismiss, reset, tab navigation, screenshots OK");
} finally {
  await browser.close();
}
