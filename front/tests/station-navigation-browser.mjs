// Run against the local built interface. All test data and writes are isolated from FaceGuard.
import assert from "node:assert/strict";
import { createRequire } from "node:module";

const require = createRequire(import.meta.url);
const { chromium } = require(process.env.FACEGUARD_TEST_PLAYWRIGHT || "playwright");
const origin = "http://127.0.0.1:8765";
const previousSite = "https://search.invalid/";
const candidate = { id: "a".repeat(24), file: `${"b".repeat(24)}.jpg`, camera: "secondary", kind: "bottle",
  width: 1280, height: 720, box: [10, 30, 50, 90], captured_at: "2026-01-10T18:05:00-06:00" };
const beverageReport = { version: 1, state: "completed", started_at: "2026-01-10T18:00:00-06:00", ended_at: "2026-01-11T00:30:00-06:00",
  analyzed: 1, captured: 1, target: 1, items: [candidate] };
const staff = { subject_key: "local-test-person", subject_kind: "known", person_type: "collaborator", name: "Colaborador de prueba",
  attendance_days: 2, detection_count: 5, first_date: "2026-10-01", last_date: "2026-10-09" };
const browser = await chromium.launch({ headless: true, chromiumSandbox: true,
  ...(process.env.FACEGUARD_TEST_CHROME ? { executablePath: process.env.FACEGUARD_TEST_CHROME } : { channel: "chrome" }),
  args: ["--disable-gpu", "--disable-background-networking"] });

try {
  const context = await browser.newContext({ viewport: { width: 1200, height: 800 } });
  await context.route("**/*", (route) => {
    const req = route.request();
    const url = new URL(req.url());
    if (req.url() === previousSite) return route.fulfill({ contentType: "text/html", body: "<h1>Buscador anterior</h1>" });
    if (url.origin !== origin || req.method() !== "GET") return route.abort();
    if (url.pathname === "/api/status") return route.fulfill({ json: { running: true, online: true } });
    if (url.pathname === "/api/attendance/monthly") return route.fulfill({ json: { items: [staff], total: 1,
      summary: { expected_payers: 0, expected_revenue: 0 }, revenue_policy: { monthly_fee_amount: 1000 } } });
    if (url.pathname === "/api/attendance/base" || url.pathname === "/api/match-schedule") return route.fulfill({ json: { items: [], total: 0 } });
    if (url.pathname === "/api/match-analysis") return route.fulfill({ json: { items: [], total: 0, analysis: { minimum_unique_people: 10 } } });
    if (url.pathname === "/static/beverages/index.json") return route.fulfill({ json: beverageReport });
    if (url.pathname === "/static/beverages/daily/history.json") return route.fulfill({ json: { version: 1, days: [] } });
    if (url.pathname.startsWith("/api/") || url.pathname.startsWith("/static/beverages/") || url.pathname.startsWith("/static/attendance-review/")) {
      return route.fulfill({ status: 404, json: {} });
    }
    return route.continue();
  });

  const page = await context.newPage();
  const tab = (id) => page.getByTestId(`tab-${id}`);
  const heading = (name) => page.getByRole("heading", { name, exact: true });
  const month = () => page.locator('input[type="month"]');
  const dialog = () => page.getByRole("dialog");
  const urlHash = () => new URL(page.url()).hash;
  page.setDefaultTimeout(9000);

  await page.goto(previousSite);
  await page.goto(`${origin}/?station-test`, { waitUntil: "domcontentloaded" });
  await heading("Dashboard").waitFor();
  await month().fill("2026-10");
  assert.equal(urlHash(), "#dashboard?mes=2026-10");
  await page.getByTestId("dashboard-details-collaborators").click();
  await heading("Colaboradores").waitFor();
  assert.equal(await month().inputValue(), "2026-10");
  await month().fill("2026-09");
  const attendanceHash = "#base-asistencia?lista=collaborators&mes=2026-09";
  assert.equal(urlHash(), attendanceHash);

  const faceRequest = page.waitForRequest((req) => new URL(req.url()).pathname === `/api/detections/known/${staff.subject_key}`);
  await page.getByRole("button", { name: `Ver evidencia de ${staff.name}` }).click();
  await faceRequest;
  await dialog().waitFor();
  assert.equal(urlHash(), attendanceHash); // Do not put personal identifiers in the address.
  await page.goBack();
  await dialog().waitFor({ state: "hidden" });
  await heading("Colaboradores").waitFor();

  await tab("beverages").click();
  await heading("Verificación de bebidas").waitFor();
  assert.equal(urlHash(), "#bebidas");
  const entries = await page.evaluate(() => history.length);
  await tab("beverages").click();
  assert.equal(await page.evaluate(() => history.length), entries);
  await page.getByLabel("Cámara").selectOption("secondary");
  await page.getByRole("button", { name: /^Ver evidencia:/ }).click();
  await dialog().getByText("Foto completa", { exact: true }).waitFor();
  await page.goBack();
  await dialog().waitFor({ state: "hidden" });
  assert.equal(await page.getByLabel("Cámara").inputValue(), "secondary");
  assert.equal(urlHash(), "#bebidas");

  await page.goForward();
  await dialog().getByText("Foto completa", { exact: true }).waitFor();
  await dialog().getByRole("button", { name: "Confirmar recipiente" }).click();
  await page.getByText("Confirmado", { exact: true }).waitFor();
  await page.waitForFunction(() => !history.state?.faceGuardEvidence);
  await page.goBack();
  await heading("Colaboradores").waitFor();
  assert.equal(await month().inputValue(), "2026-09");
  await page.reload({ waitUntil: "domcontentloaded" });
  await heading("Colaboradores").waitFor();
  assert.equal(await month().inputValue(), "2026-09");

  await page.goBack();
  await heading("Dashboard").waitFor();
  assert.equal(await month().inputValue(), "2026-10");
  await page.goForward();
  await heading("Colaboradores").waitFor();
  assert.equal(urlHash(), attendanceHash);
  assert.equal(new URL(page.url()).search, "?station-test");
  await page.goBack();
  await heading("Dashboard").waitFor();
  await page.goBack();
  await heading("Buscador anterior").waitFor();
  console.log("Chrome: Atrás/Adelante, mes/lista restaurados, detalle de foto, y salida solo desde la primera página.");
} finally {
  await browser.close();
}
