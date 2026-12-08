// Test every attendance group in Chrome with isolated records and no camera or database writes.
import assert from "node:assert/strict";
import { createRequire } from "node:module";
import path from "node:path";

const require = createRequire(import.meta.url);
const { chromium } = require(process.env.FACEGUARD_TEST_PLAYWRIGHT || "playwright");
const origin = "http://127.0.0.1:8765";
const stage = process.env.FACEGUARD_TEST_STATIC_DIR;
const legacy = process.env.FACEGUARD_TEST_LEGACY_EVIDENCE === "1";
const month = "2026-11";
const row = (subject_key, name, status = "consolidated") => ({ subject_key, name, status, attendance_days: 3,
  first_date: "2026-11-01", last_date: "2026-11-09", detection_count: 6 });
const known = [
  { ...row("student", "Alumno de prueba", "known"), subject_kind: "known", person_type: "student" },
  { ...row("staff", "Colaborador de prueba", "known"), subject_kind: "known", person_type: "collaborator" },
  { ...row("unclassified-known", "Registro sin clasificar", "known"), subject_kind: "known", person_type: "other" },
];
const newcomer = { person_key: "new-student", name: "Alumno nuevo sin asistencia", person_type: "student" };
const roster = [...known.map((person) => ({ person_key: person.subject_key, name: person.name, person_type: person.person_type })), newcomer];
const unknown = [row("unknown-child", "Menor sin registrar"), row("unknown-adult", "Adulto sin registrar"),
  row("unclassified-unknown", "Desconocido sin revisar"), row("not-consolidated", "Candidato de prueba", "candidate")];
const review = { version: 1, scope: "consolidated", month, reviewed_on: "2026-11-11", known_reviewed: 3, unknown_reviewed: 4,
  probable_subject_keys: ["unknown-child", "not-consolidated"], adults: { known_subject_keys: ["staff"], unknown_subject_keys: ["unknown-adult"] } };
const evidenceDays = ["2026-11-09", "2026-11-06", "2026-11-01"].map((date, index) => ({
  date, sessions: 1, detections: 4, crops: index === 1 ? 0 : 1,
  first_seen_at: `${date}T10:00:00-06:00`, last_seen_at: `${date}T11:00:00-06:00`,
}));
const photos = evidenceDays.flatMap((day, index) => day.crops ? [{ id: index + 10, date: day.date, seen_at: day.first_seen_at, quality: 0.90, quality_pass: 1 }] : []);
const emptyThumbnail = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+aAh0AAAAASUVORK5CYII=", "base64");

const browser = await chromium.launch({ headless: true, chromiumSandbox: true,
  ...(process.env.FACEGUARD_TEST_CHROME ? { executablePath: process.env.FACEGUARD_TEST_CHROME } : { channel: "chrome" }),
  args: ["--disable-gpu", "--disable-background-networking"] });
try {
  const context = await browser.newContext({ viewport: { width: 1280, height: 800 }, reducedMotion: "reduce" });
  await context.route("**/*", (route) => {
    const request = route.request();
    const url = new URL(request.url());
    if (url.origin !== origin || request.method() !== "GET") return route.abort();
    if (url.pathname === "/api/status") return route.fulfill({ json: { running: true, online: true } });
    if (url.pathname === "/api/dashboard") return route.fulfill({ json: { people: roster, known: [], unknown: [], pending_sync: 0 } });
    if (url.pathname === "/api/attendance/monthly") return route.fulfill({ json: { items: known, total: known.length } });
    if (url.pathname === "/api/attendance/base") return route.fulfill({ json: { items: unknown, total: unknown.length } });
    if (url.pathname === "/api/academy/betis/monthly") return route.fulfill({ json: {
      known: [known[0]], confirmed_minors: url.searchParams.get("month") === month ? [unknown[0]] : [],
    } });
    if (url.pathname === "/api/match-analysis") return route.fulfill({ json: { items: [], total: 0, analysis: { minimum_unique_people: 10 } } });
    const person = [...known, ...unknown].find((item) => url.pathname.endsWith(`/${item.subject_key}`));
    if (url.pathname.startsWith("/api/detections/") && person) {
      const lastPage = url.searchParams.has("cursor");
      const days = legacy ? [{ ...evidenceDays[0], crops: 3 }, ...evidenceDays.slice(1)] : evidenceDays;
      const crops = !legacy ? photos : lastPage ? photos : [
        { ...photos[0], id: 81, quality: 0.60, quality_pass: 1 },
        { ...photos[0], id: 82, quality: 0.99, quality_pass: 1, evidence_reason: "manual_rejected" },
      ];
      return route.fulfill({ json: {
        subject: person, summary: { attendance_days: days.length }, days, crops,
        next_cursor: legacy && !lastPage ? "remaining-photos" : null,
        evidence_policy: legacy ? { daily_limit: 30 } : { one_photo_per_day: true },
      } });
    }
    if (/^\/api\/crops\/\d+\/image$/.test(url.pathname)) return route.fulfill({ body: emptyThumbnail, contentType: "image/png" });
    if (url.pathname === `/static/attendance-review/${month}.json`) return route.fulfill({ json: review });
    if (url.pathname.startsWith("/api/") || url.pathname.startsWith("/static/attendance-review/")) return route.fulfill({ status: 404, json: {} });
    if (stage && url.pathname === "/") return route.fulfill({ path: path.join(stage, "face-station", "index.html") });
    if (stage && /^\/static\/assets\/[\w.-]+$/.test(url.pathname)) return route.fulfill({ path: path.join(stage, "assets", path.basename(url.pathname)) });
    return route.continue();
  });
  const page = await context.newPage();
  page.setDefaultTimeout(9000);
  await page.goto(`${origin}/#base-asistencia?mes=${month}`, { waitUntil: "domcontentloaded" });
  const group = page.getByLabel("Grupo", { exact: true });
  const table = page.getByRole("table", { name: "Base de asistencia" });
  const buttons = table.getByRole("button", { name: /^Ver evidencia de / });
  const byName = (name) => table.getByRole("button", { name: `Ver evidencia de ${name}`, exact: true });
  async function expectNames(names) {
    for (const name of names) await byName(name).waitFor();
    assert.equal(await buttons.count(), names.length);
    assert.equal(await table.locator("tbody tr > td:nth-child(5):empty").count(), names.length);
  }

  assert.equal(await group.inputValue(), "unknown");
  await expectNames(unknown.map(({ name }) => name));
  const attendanceThumbnail = byName(unknown[0].name).locator('img[src="/api/crops/10/image"]');
  await attendanceThumbnail.waitFor();
  const thumbnailSrc = await attendanceThumbnail.getAttribute("src");
  await byName(unknown[0].name).click();
  const history = page.getByRole("table", { name: "Historial por fecha" });
  await history.waitFor();
  assert.equal(await history.locator("img").first().getAttribute("src"), thumbnailSrc);
  await page.goBack();
  await page.getByRole("dialog").waitFor({ state: "hidden" });
  assert.deepEqual(await table.getByRole("columnheader").allTextContents(), ["Persona", "Días asistidos", "Primera visita", "Última visita", "Comentarios"]);
  assert.deepEqual(await table.locator("tbody tr").first().locator("time").allTextContents(), ["domingo 1 de noviembre", "lunes 9 de noviembre"]);
  const compact = await table.evaluate((element) => {
    const cells = [...element.tHead.rows[0].cells];
    const left = cells[0].getBoundingClientRect().left;
    return { personWidth: cells[0].getBoundingClientRect().width,
      commentsOffset: cells[4].getBoundingClientRect().left - left,
      rowHeight: element.tBodies[0].rows[0].getBoundingClientRect().height };
  });
  assert.ok(compact.personWidth <= 300 && compact.commentsOffset <= 600 && compact.rowHeight <= 31, JSON.stringify(compact));
  await page.setViewportSize({ width: 390, height: 800 });
  const mobile = await table.evaluate((element) => ({ pageWidth: document.documentElement.scrollWidth,
    viewportWidth: innerWidth, listOverflows: element.parentElement.scrollWidth > element.parentElement.clientWidth }));
  assert.ok(mobile.pageWidth <= mobile.viewportWidth + 1 && mobile.listOverflows, JSON.stringify(mobile));
  await page.setViewportSize({ width: 1280, height: 800 });
  const expected = {
    known: [...known.map(({ name }) => name), newcomer.name],
    children: [known[0].name, unknown[0].name],
    students: [known[0].name, newcomer.name],
    "unrecognized-minors": [unknown[0].name],
    "known-adults": [known[1].name],
    "unrecognized-adults": [unknown[1].name],
    collaborators: [known[1].name],
    adults: [known[1].name, unknown[1].name],
  };
  for (const [value, names] of Object.entries(expected)) {
    await group.selectOption(value);
    await expectNames(names);
    if (value === "known" || value === "students") {
      const cells = byName(newcomer.name).locator("xpath=ancestor::tr").getByRole("cell");
      assert.equal((await cells.nth(1).innerText()).trim(), "0");
    }
    assert.equal(await page.locator('input[type="month"]').inputValue(), month);
  }
  for (const [kind, person] of [["known", known[1]], ["unknown", unknown[1]]]) {
    const request = page.waitForRequest(req => new URL(req.url()).pathname === `/api/detections/${kind}/${person.subject_key}`);
    await byName(person.name).click();
    const query = new URL((await request).url()).searchParams;
    assert.equal(query.get("attendance_only"), "1");
    assert.equal(query.has("include_all"), false);
    const history = page.getByRole("table", { name: "Historial por fecha" });
    await history.waitFor();
    await history.getByRole("columnheader", { name: "Evidencia", exact: true }).waitFor();
    assert.equal(await page.getByRole("columnheader", { name: "Fotos conservadas", exact: true }).count(), 0);
    assert.equal(await history.locator("tbody tr").count(), 3);
    await history.getByText("lunes 9 de noviembre de 2026", { exact: true }).waitFor();
    assert.equal(await history.getByText("Sin foto", { exact: true }).count(), 1);
    assert.deepEqual(await history.locator("img").evaluateAll((items) => items.map((item) => item.getAttribute("src"))), ["/api/crops/10/image", "/api/crops/12/image"]);
    assert.equal(await history.getByRole("button", { name: /^Rechazar foto/ }).count(), kind === "unknown" ? 2 : 0);
    const toggle = history.getByRole("button", { name: /^Ver foto/ }).first();
    await toggle.click();
    const preview = page.getByRole("dialog", { name: /^Evidencia del/ });
    await preview.getByRole("img", { name: /^Evidencia del/ }).waitFor();
    assert.equal(await history.locator("tbody tr").count(), 3);
    await preview.getByRole("button", { name: "Cerrar foto", exact: true }).click();
    assert.equal(await history.locator("tbody tr").count(), 3);
    await page.goBack();
    await page.getByRole("dialog").waitFor({ state: "hidden" });
    await expectNames(expected.adults);
  }
  await page.goBack();
  await expectNames(expected.collaborators);
  assert.equal(await group.inputValue(), "collaborators");
  await page.goForward();
  await expectNames(expected.adults);
  assert.equal(await group.inputValue(), "adults");

  await page.locator('input[type="month"]').fill("2026-10");
  await page.getByText("No hay revisión visual de este mes.", { exact: true }).waitFor();
  assert.equal(await buttons.count(), 0);
  assert.equal(await table.locator('tbody td[colspan="5"]').count(), 1);
  await group.selectOption("children");
  await expectNames([known[0].name]);
  console.log(`Base asistencia (${legacy ? "servicio anterior" : "servicio nuevo"}): tabla compacta, comentarios vacíos y detalle por día verificados.`);
} finally {
  await browser.close();
}
