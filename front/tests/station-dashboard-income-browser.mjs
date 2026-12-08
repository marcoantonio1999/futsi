// Exercises the built UI with synthetic reports. All API calls, including saves, are intercepted.
import assert from "node:assert/strict";
import path from "node:path";
import { createRequire } from "node:module";

const require = createRequire(import.meta.url);
const { chromium } = require(process.env.FACEGUARD_TEST_PLAYWRIGHT || "playwright");
const origin = "http://127.0.0.1:8765";
const stage = process.env.FACEGUARD_TEST_STATIC_DIR;
const month = "2026-11";
const weekday = `${month}-10`;
const known = (key, person_type = "student") => ({ subject_key: key, subject_kind: "known", person_type });
const games = [{
  id: 12, schedule_id: 50, category: "registered", starts_at: `${weekday}T18:00:00-06:00`,
  window_type: "scheduled", window_status: "scheduled_with_evidence", fee_band: "evening",
  participant_count: 80, max_unique_people: 80, known_count: 40, unknown_count: 40,
}, {
  id: 13, category: "registered", starts_at: `${weekday}T14:05:00-06:00`,
  window_type: "unscheduled", window_status: "outside_schedule", fee_band: "",
  participant_count: 12, max_unique_people: 12, known_count: 0, unknown_count: 12,
}, {
  id: 14, schedule_id: 51, category: "registered", starts_at: `${weekday}T13:00:00-06:00`,
  window_type: "scheduled", window_status: "scheduled_with_evidence", fee_band: "day",
  participant_count: 10, max_unique_people: 10, known_count: 0, unknown_count: 10,
}, {
  id: 16, category: "registered", starts_at: `${weekday}T20:15:00-06:00`,
  window_type: "unscheduled", window_status: "outside_schedule", fee_band: "evening",
  participant_count: 12, max_unique_people: 12, known_count: 0, unknown_count: 12,
}];
const rates = { monthly_fee_amount: 1000, match_fee_amount: 300, match_day_fee_amount: 100, match_evening_fee_amount: 200 };
const patches = [];
const currency = (amount) => amount.toLocaleString("es-MX", { style: "currency", currency: "MXN", minimumFractionDigits: 2 });
const browser = await chromium.launch({ headless: true, chromiumSandbox: true,
  ...(process.env.FACEGUARD_TEST_CHROME ? { executablePath: process.env.FACEGUARD_TEST_CHROME } : { channel: "chrome" }),
  args: ["--disable-gpu", "--disable-background-networking"] });

try {
  let legacyReviewRequests = 0;
  const context = await browser.newContext({ viewport: { width: 1366, height: 768 }, reducedMotion: "reduce" });
  await context.route("**/*", async (route) => {
    const request = route.request();
    const url = new URL(request.url());
    if (url.origin !== origin) return route.abort();
    if (url.pathname === "/api/config" && request.method() === "PATCH") {
      const patch = request.postDataJSON();
      patches.push(patch);
      Object.assign(rates, patch);
      return route.fulfill({ json: { saved: true, restarting: false, config: rates } });
    }
    if (request.method() !== "GET") return route.abort();
    if (url.pathname === "/api/status") return route.fulfill({ json: { running: true, online: true } });
    if (url.pathname === "/api/attendance/monthly") {
      const items = [known("kid-one"), known("kid-two"), known("collaborator", "collaborator")];
      return route.fulfill({ json: { items, total: items.length, revenue_policy: { monthly_fee_amount: rates.monthly_fee_amount } } });
    }
    if (url.pathname === "/api/academy/betis/monthly") {
      const row = (key, status) => ({ subject_key: key, name: key, status, attendance_days: 1, first_date: weekday, last_date: weekday });
      return route.fulfill({ json: { month, known: [row("alumno-uno", "known"), row("alumno-dos", "known")],
        confirmed_minors: [row("menor-validado", "consolidated")] } });
    }
    if (url.pathname === "/api/match-analysis") {
      return route.fulfill({ json: { items: [{ analysis_date: weekday, status: "complete", windows: [...games, { ...games[0], id: 15 }] }], total: 1,
        analysis: { minimum_unique_people: 10 }, revenue_policy: rates } });
    }
    if (url.pathname === `/static/attendance-review/${month}.json`) legacyReviewRequests++;
    if (url.pathname === "/api/attendance/base") {
      const items = ["child", "adult"].map((subject_key, i) => ({
        subject_key, status: "consolidated", name: `Desconocido prueba ${i + 1}`,
        attendance_days: 1, first_date: weekday, last_date: weekday, detection_count: 5,
      }));
      return route.fulfill({ json: { items, total: 2, month, months: 1, offset: 0, limit: 100, summary: { people: 2, attendance_days: 2 } } });
    }
    if (url.pathname.startsWith("/api/") || url.pathname.startsWith("/static/attendance-review/") || url.pathname.startsWith("/static/beverages/")) {
      return route.fulfill({ status: 404, json: {} });
    }
    if (stage && url.pathname === "/") return route.fulfill({ path: path.join(stage, "face-station", "index.html") });
    if (stage && /^\/static\/assets\/[\w.-]+\.(js|css)$/.test(url.pathname)) {
      return route.fulfill({ path: path.join(stage, "assets", path.basename(url.pathname)) });
    }
    return route.continue();
  });
  const page = await context.newPage();
  page.setDefaultTimeout(9000);
  const amount = (id) => page.getByTestId(id);
  const total = amount("dashboard-expected-income");
  const save = page.getByRole("button", { name: "Guardar tarifas", exact: true });
  const edit = page.getByRole("button", { name: "Editar tarifas", exact: true });
  const dialog = page.getByRole("dialog");
  const assertTotal = async (value) => {
    await page.waitForFunction((expected) => document.querySelector('[data-testid="dashboard-expected-income"]')?.textContent === expected, currency(value));
    assert.equal(await total.textContent(), currency(value));
  };

  await page.goto(`${origin}/?dashboard-income-test#dashboard?mes=${month}`, { waitUntil: "domcontentloaded" });
  await assertTotal(3000);
  assert.equal(await amount("dashboard-income-known").textContent(), currency(2000));
  assert.equal(await amount("dashboard-income-unknown").textContent(), currency(1000));
  assert.equal(await amount("dashboard-count-registered-matches").textContent(), "2");
  assert.equal(await amount("dashboard-count-unregistered-matches").textContent(), "1");
  assert.equal(await amount("dashboard-income-registered").textContent(), currency(600));
  assert.equal(await amount("dashboard-income-basis-registered").count(), 0);
  assert.equal(await amount("dashboard-income-outside").textContent(), "—");
  assert.equal(legacyReviewRequests, 0);
  assert.equal(await amount("dashboard-count-attendance-base").textContent(), "2");
  await edit.click();
  assert.equal(await dialog.getByRole("spinbutton").count(), 2);
  assert.equal(await save.isEnabled(), false);
  await dialog.getByLabel("Partido en otros horarios").fill("-1");
  assert.equal(await save.isEnabled(), false);
  await dialog.getByLabel("Partido en otros horarios").fill("550.25");
  await save.click();
  await dialog.waitFor({ state: "hidden" });
  assert.deepEqual(patches, [{ match_fee_amount: 550.25 }]);
  await assertTotal(3000);
  assert.equal(await amount("dashboard-income-registered").textContent(), currency(1100.5));

  await edit.click();
  await dialog.getByLabel("Mensualidad por niño").fill("1200");
  await save.click();
  await assertTotal(3600);
  assert.deepEqual(patches[1], { monthly_fee_amount: 1200 });
  await page.reload({ waitUntil: "domcontentloaded" });
  await assertTotal(3600);
  const sections = [["known-students", "known"], ["unrecognized-minors", "unknown"],
    ["registered-matches", "registered"], ["unregistered-matches", "outside"]];
  const other = ["collaborators", "attendance-base", "beverages"];
  for (const viewport of [{ width: 1366, height: 768 }, { width: 390, height: 844 }, { width: 320, height: 640 }]) {
    await page.setViewportSize(viewport);
    await page.evaluate(() => document.fonts.ready.then(() => undefined));
    await page.evaluate(() => new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve))));
    const { scrollHeight, scrollWidth, rows, totalBox, otherRows, measurements, grid } = await page.evaluate(({ sections, other }) => {
      const rect = (id) => {
        const { top, right, bottom, left } = document.querySelector(`[data-testid="${id}"]`).getBoundingClientRect();
        return { top, right, bottom, left };
      };
      return {
        scrollHeight: document.documentElement.scrollHeight, scrollWidth: document.documentElement.scrollWidth,
        rows: sections.map(([section, key]) => ({
          row: rect(`dashboard-details-${section}`), count: rect(`dashboard-count-${section}`), money: rect(`dashboard-income-${key}`),
        })),
        totalBox: rect("dashboard-expected-income"), otherRows: other.map((section) => rect(`dashboard-details-${section}`)),
        measurements: [...document.querySelectorAll(".station-shell-dashboard > header, .station-shell-dashboard > nav, .station-dashboard, .station-dashboard > header, .station-dashboard-income, .station-dashboard-row")].map((element) => [
          element.getAttribute("data-testid") || element.className.split(" ")[0] || element.tagName,
          Math.round(element.getBoundingClientRect().height),
        ]),
        grid: [...document.querySelectorAll(".station-dashboard-income-columns")].map((el) => {
          const style = getComputedStyle(el);
          const { width, right } = el.getBoundingClientRect();
          return [el.tagName, style.display, style.gridTemplateColumns, style.columnGap, style.paddingRight, width, right];
        }),
      };
    }, { sections, other });
    assert.ok(scrollHeight <= viewport.height + 1, `Dashboard content is ${scrollHeight}px tall at ${viewport.width}x${viewport.height}: ${JSON.stringify(measurements)}`);
    assert.ok(scrollWidth <= viewport.width + 1, `Dashboard content is ${scrollWidth}px wide at ${viewport.width}x${viewport.height}`);
    let lastRowEnd = 0;
    for (const { row, count, money } of rows) {
      assert.ok(row.top >= lastRowEnd && money.left > count.right, `Unexpected row geometry at ${viewport.width}: ${JSON.stringify({ row, count, money, lastRowEnd })}`);
      assert.ok(Math.abs(totalBox.right - money.right) < 2, `Money columns misalign at ${viewport.width}: ${totalBox.right} vs ${money.right}; ${JSON.stringify(grid)}`);
      lastRowEnd = row.bottom;
    }
    assert.ok(totalBox.top >= rows[1].row.bottom && totalBox.bottom <= rows[2].row.top);
    for (const row of otherRows) {
      assert.ok(row.top >= lastRowEnd && row.top > totalBox.bottom);
      lastRowEnd = row.bottom;
    }
  }
  await amount("dashboard-details-registered-matches").click();
  const registered = page.getByRole("table", { name: "Partidos registrados con evidencia", exact: true });
  await registered.getByText("0 conocidos · 10 desconocidos", { exact: true }).waitFor();
  assert.equal(await registered.locator("tbody tr").count(), 2);
  await page.goBack();
  await assertTotal(3600);
  await amount("dashboard-details-unregistered-matches").click();
  await page.getByRole("heading", { name: "Detecciones fuera de horario", exact: true }).waitFor();
  const outsideDetails = page.locator('button[title$="fuera de horario"]');
  await outsideDetails.waitFor();
  assert.equal(await outsideDetails.count(), 1);
  assert.equal(await page.getByRole("button", { name: /^Partido a ignorar/ }).count(), 0);
  assert.equal(await page.getByText("Total estimado", { exact: true }).count(), 0);
  await page.goBack();
  await assertTotal(3600);
  await amount("dashboard-details-known-students").click();
  await page.getByRole("button", { name: "Ver evidencia de alumno-uno" }).waitFor();
  assert.equal(await page.getByRole("button", { name: "Ver evidencia de menor-validado" }).count(), 0);
  await page.goBack();
  await assertTotal(3600);
  await amount("dashboard-details-unrecognized-minors").click();
  await page.getByRole("button", { name: "Ver evidencia de menor-validado" }).waitFor();
  await page.goBack();
  await assertTotal(3600);
  assert.equal(legacyReviewRequests, 0);
  await amount("dashboard-details-attendance-base").click();
  await page.getByTestId("attendance-base-view").waitFor();
  assert.equal(new URL(page.url()).hash, `#base-asistencia?mes=${month}`);
  console.log("Dashboard: aligned subtotals and total, unknowns in the correct order, working navigation, saved rates, and no overflow at desktop/mobile sizes.");
} finally {
  await browser.close();
}
