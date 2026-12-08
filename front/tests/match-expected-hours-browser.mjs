// Uses staged assets and synthetic results. No writes reach FaceGuard.
import assert from "node:assert/strict";
import path from "node:path";
import { createRequire } from "node:module";

const require = createRequire(import.meta.url);
const { chromium } = require(process.env.FACEGUARD_TEST_PLAYWRIGHT || "playwright");
const stage = process.env.FACEGUARD_TEST_STATIC_DIR;
const legacy = process.env.FACEGUARD_TEST_LEGACY_HOURS === "1";
const origin = "http://127.0.0.1:8765";
const date = "2026-11-17";
let policy = { starts_at: "07:00", ends_at: "19:00", time_zone: "America/Mexico_City" };
let saves = 0;
let weeklySaves = 0;
const weekly = { site_name: "Cancha de prueba", items: [{ weekday: 1, starts_at: "16:00", ends_at: "16:50", duration_minutes: 50, category: "registered", label: "Reserva semanal" }] };
const game = (id, start, end, scheduled = false) => ({
  id, analysis_date: date, starts_at: `${date}T${start}:00-06:00`, ends_at: `${date}T${end}:00-06:00`,
  participants: [], participant_count: 12, known_count: 5, unknown_count: 7, max_unique_people: 12,
  window_type: scheduled ? "scheduled" : "unscheduled", schedule_id: scheduled ? 45 : undefined,
  window_status: scheduled ? "scheduled_with_evidence" : !legacy && start < policy.ends_at ? "expected_by_hours" : "outside_schedule",
});
const scheduled = game(3, "22:00", "22:50", true);
const testImage = Buffer.from("R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7", "base64");
const booking = (id, day) => ({
  id, match_date: day, starts_at: `${day}T16:00:00-06:00`, ends_at: `${day}T16:50:00-06:00`,
  analysis_status: "pending_analysis", expected_duration_minutes: 50, tolerance_minutes: 15,
  category: "registered", participant_count: 0,
});
const browser = await chromium.launch({ headless: true, chromiumSandbox: true,
  ...(process.env.FACEGUARD_TEST_CHROME ? { executablePath: process.env.FACEGUARD_TEST_CHROME } : { channel: "chrome" }),
  args: ["--disable-gpu", "--disable-background-networking"] });
try {
  const context = await browser.newContext({ viewport: { width: 1280, height: 820 }, reducedMotion: "reduce", timezoneId: "America/Los_Angeles" });
  await context.route("**/*", (route) => {
    const request = route.request();
    const url = new URL(request.url());
    if (url.origin !== origin) return route.abort();
    if (url.pathname === "/api/match-analysis/expected-hours" && request.method() === "PUT" && !legacy) {
      const requested = request.postDataJSON();
      assert.deepEqual(requested, { starts_at: "07:00", ends_at: "21:00" });
      policy = { ...policy, ...requested };
      saves++;
      return route.fulfill({ json: policy });
    }
    if (url.pathname === "/api/match-schedule/template") {
      if (request.method() === "GET") return route.fulfill({ json: weekly });
      if (request.method() === "PUT") {
        weeklySaves++;
        assert.equal(request.postDataJSON().items[0].label, "Reserva nueva");
        return route.fulfill({ json: weekly });
      }
    }
    if (request.method() !== "GET") return route.abort();
    if (url.pathname === "/api/status") return route.fulfill({ json: { running: true, online: true } });
    if (url.pathname === "/api/match-analysis" && url.searchParams.get("status") === "outside") {
      const day = "2026-11-04";
      return route.fulfill({ json: {
        analysis: { minimum_unique_people: 10 },
        items: Number(url.searchParams.get("limit")) < 15 ? [] : [{ analysis_date: day, status: "complete", windows: [{
          ...game(4, "23:38", "23:59"), analysis_date: day, window_status: "outside_schedule",
          starts_at: `${day}T23:38:17-06:00`, ends_at: `${day}T23:59:00-06:00`,
        }] }],
      } });
    }
    if (url.pathname === "/api/match-analysis") return route.fulfill({ json: {
      summary: { first_date: date, last_date: date }, total: 1, analysis: { minimum_unique_people: 10 },
      revenue_policy: { match_fee_amount: 50, match_day_fee_amount: 80, match_evening_fee_amount: 100 },
      ...(legacy ? {} : { expected_hours: policy }),
      items: [{ analysis_date: date, status: "complete", scheduled_count: 1, scheduled_confirmed_count: 1,
        unscheduled_count: 2, windows: [game(1,"07:10","08:00"), game(2,"19:30","20:20"), scheduled] }],
    } });
    if (url.pathname === "/api/match-schedule") return route.fulfill({ json: { items: [{
      ...scheduled, id: 45, match_date: date, analysis_window_id: 3, analysis_status: "scheduled_with_evidence",
      expected_duration_minutes: 50, tolerance_minutes: 15, category: "registered", tournament: "Reserva nocturna",
    }, { ...booking(46, "2026-11-01"), analysis_status: "scheduled_no_evidence" },
      booking(47, "2026-11-18"), booking(48, "2026-11-30"),
      { ...booking(49, "2026-11-17"), category: "academy", tournament: "Academia Betis" },
      { ...booking(50, date), starts_at: `${date}T21:00:00-06:00`, ends_at: `${date}T21:50:00-06:00`,
        analysis_status: "scheduled_insufficient_evidence", participant_count: 4 }] } });
    const participants = /^\/api\/match-analysis\/windows\/(\d+)\/participants$/.exec(url.pathname);
    if (participants) {
      const ids = participants[1] === "3" ? [...Array.from({ length: 8 }, (_, index) => 301 + index), 303] : participants[1] === "2" ? [201, 202] : [];
      return route.fulfill({ json: { items: ids.map((id, index) => ({ key: String(id), kind: "unknown", name: `Prueba ${id}`,
        best_crop_id: id, best_quality: 1 - index / 10, first_seen_at: `${date}T19:30:00-06:00`, detection_count: 1 })), videos: [] } });
    }
    const evidence = /^\/api\/match-analysis\/evidence\/(\d+)$/.exec(url.pathname);
    if (evidence) {
      if ([201, 202, 301, 304].includes(Number(evidence[1]))) return route.fulfill({ status: 404, json: {} });
      if (request.headers().range === "bytes=0-0") {
        return route.fulfill({ status: 206, contentType: "image/gif", headers: { "Content-Range": `bytes 0-0/${testImage.length}` }, body: testImage.subarray(0, 1) });
      }
      return route.fulfill({ contentType: "image/gif", body: testImage });
    }
    if (url.pathname.startsWith("/api/")) return route.fulfill({ status: 404, json: {} });
    if (stage && url.pathname === "/") return route.fulfill({ path: path.join(stage, "face-station", "index.html") });
    if (stage && /^\/static\/assets\/[\w.-]+$/.test(url.pathname)) return route.fulfill({ path: path.join(stage, "assets", path.basename(url.pathname)) });
    return route.continue();
  });
  const page = await context.newPage();
  page.setDefaultTimeout(9000);
  // In Mexico City it's already November 18, even though the browser is still on the 17th.
  await page.clock.setFixedTime(new Date("2026-11-18T06:30:00Z"));
  await page.goto(`${origin}/#partidos?mes=2026-11`, { waitUntil: "domcontentloaded" });
  const expected = page.locator("section").filter({ has: page.getByRole("heading", { name: "Partidos programados", exact: true }) }).last();
  await expected.getByRole("button", { name: /^Con evidencia, 1/ }).waitFor();
  await expected.getByLabel(/^Partidos de miércoles 18 de noviembre/i).waitFor();
  await expected.getByText("miércoles 18 de noviembre", { exact: true }).waitFor();
  assert.equal(await expected.getByLabel(/^Partidos de domingo 1 de noviembre/i).count(), 1);
  assert.equal(await expected.getByLabel(/^Partidos de lunes 30 de noviembre/i).count(), 0);
  assert.equal(await expected.locator("header strong").innerText(), "4");
  assert.equal(await page.getByText("Control de uso de cancha", { exact: true }).count(), 0);
  assert.equal(await page.getByText(/^Revisa cuántos partidos/).count(), 0);
  assert.equal(await page.getByRole("region", { name: "Regla de detección" }).count(), 0);
  assert.equal(await page.getByText("Regla activa", { exact: true }).count(), 0);
  assert.equal(await page.getByRole("link", { name: /^Fuera de horario/ }).locator("strong").innerText(), "1");
  assert.equal(await page.getByRole("link", { name: /^Ingreso estimado/ }).count(), 0);
  assert.equal(await page.getByRole("spinbutton", { name: "Partido en otros horarios" }).count(), 0);
  assert.equal(await expected.getByRole("button", { name: /^Partido a ignorar/ }).count(), 0);
  assert.equal(await expected.getByRole("button", { name: /^Con evidencia, 1/ }).count(), 1);
  await expected.getByRole("button", { name: /^Evidencia insuficiente, 1/ }).click();
  const matchTimeline = page.getByRole("dialog", { name: /^Detalle de martes 17 de noviembre/i });
  const timeline = matchTimeline.getByRole("region", { name: "Línea de tiempo del día" });
  await timeline.getByRole("button", { name: /^Evidencia insuficiente/, pressed: true }).waitFor();
  assert.equal(await timeline.getByRole("button", { name: /^Partido a ignorar/ }).count(), 0);
  assert.equal(await timeline.getByRole("button", { name: /^Con evidencia/, pressed: false }).count(), 1);
  const outsideBlock = timeline.getByRole("button", { name: /^Fuera de horario/ });
  await outsideBlock.click();
  assert.equal(await outsideBlock.getAttribute("aria-pressed"), "true");
  await matchTimeline.getByRole("button", { name: "Cerrar detalle" }).click();
  await page.getByText("Horario a ignorar · 07:00–19:00", { exact: true }).waitFor();
  assert.equal(await page.getByRole("button", { name: "Editar horario esperado" }).count(), 0);
  const headingBar = page.locator("header").filter({ has: page.getByRole("heading", { name: "Control de partidos", exact: true }) });
  const editTemplate = headingBar.getByRole("button", { name: "Editar plantilla", exact: true });
  const template = page.getByRole("dialog", { name: "Editar plantilla semanal" });
  await page.getByRole("tabpanel", { name: "Resumen", exact: true }).waitFor();
  await editTemplate.click();
  await template.getByRole("button", { name: "Cerrar plantilla" }).click();
  const bell = page.getByRole("button", { name: "Notificaciones: 1 sin leer" });
  await bell.click();
  await page.getByRole("button", { name: /Posible partido fuera de horario.*miércoles 4 de noviembre/i }).waitFor();
  await bell.click();
  for (const [label, slug, total] of [
    ["Con evidencia", "en-horario", 1],
    ["Sin evidencia suficiente", "sin-evidencia", 2], ["Pendientes", "pendientes", 1],
    ["Fuera de horario", "fuera-de-horario", 1],
  ]) {
    await page.getByRole("link", { name: new RegExp(`^${label}`) }).click();
    const heading = page.getByRole("heading", { name: label, exact: true });
    await heading.waitFor();
    assert.equal(new URL(page.url()).hash, `#partidos?mes=2026-11&detalle=${slug}`);
    const detail = page.locator("section").filter({ has: heading }).last();
    const matches = detail.locator('button[title^="Abrir detalle de"]');
    assert.equal(await detail.locator("header strong").innerText(), String(total));
    assert.equal(await matches.count(), total);
    assert.deepEqual((await detail.getByRole("columnheader").allTextContents()).slice(0, 5), ["Día", "Hora", "Partido", "Jugadores", "Fotos"]);
    assert.equal(await detail.getByRole("columnheader", { name: "Estimado" }).count(), 0);
    if (slug === "sin-evidencia") {
      assert.equal(await detail.getByRole("row").filter({ hasText: /domingo 1 de noviembre/i }).count(), 1);
    } else if (slug === "pendientes") {
      assert.equal(await detail.getByRole("row").filter({ hasText: /miércoles 18 de noviembre/i }).count(), 1);
    } else if (slug === "fuera-de-horario") {
      assert.equal(await detail.getByRole("row").filter({ hasText: /martes 17 de noviembre/i }).count(), 1);
      await matches.click();
      await timeline.getByRole("button", { name: /^Fuera de horario/, pressed: true }).waitFor();
      await matchTimeline.getByRole("button", { name: "Cerrar detalle" }).click();
    }
    if (slug === "en-horario") await page.goBack();
    else await page.getByRole("button", { name: "Volver al resumen" }).click();
    await expected.getByRole("heading", { name: "Partidos programados", exact: true }).waitFor();
  }
  await page.getByRole("tab", { name: "Calendario" }).click();
  const calendar = page.getByRole("tabpanel", { name: "Calendario" });
  await calendar.getByLabel("Leyenda del calendario").getByText("Partidos a ignorar", { exact: true }).waitFor();
  await calendar.getByRole("heading", { name: "lunes 16 de noviembre — domingo 22 de noviembre de 2026", exact: true }).waitFor();
  const ignored = calendar.getByRole("button", { name: /^Partido a ignorar/ }).first();
  await ignored.waitFor();
  assert.equal(await ignored.evaluate((el) => getComputedStyle(el).borderTopStyle), "dashed");
  await ignored.click();
  const ignoredTimeline = page.getByRole("dialog", { name: /^Detalle de martes 17 de noviembre/i });
  const ignoredDetail = ignoredTimeline.getByRole("button", { name: /^Partido a ignorar/ });
  assert.equal(await ignoredDetail.evaluate((el) => getComputedStyle(el).borderTopStyle), "dashed");
  await page.setViewportSize({ width: 390, height: 800 });
  const dayTitle = ignoredTimeline.getByRole("heading", { name: "martes 17 de noviembre de 2026", exact: true });
  assert.equal(await dayTitle.evaluate((el) => el.scrollWidth <= el.clientWidth + 1), true);
  await page.setViewportSize({ width: 1280, height: 900 });
  await ignoredTimeline.getByRole("button", { name: "Cerrar detalle" }).click();
  assert.equal(await page.getByRole("button", { name: "Editar plantilla", exact: true }).count(), 1);
  assert.equal(await calendar.getByRole("button", { name: "Editar plantilla", exact: true }).count(), 0);
  await editTemplate.click();
  const expectedHours = template.getByRole("group", { name: "Partidos a ignorar" });
  const start = expectedHours.getByLabel("Hora de inicio");
  const end = expectedHours.getByLabel("Hora de cierre");
  const saveHours = expectedHours.getByRole("button", { name: "Guardar franja" });
  assert.equal(await start.inputValue(), "07:00");
  assert.equal(await end.inputValue(), "19:00");
  const weeklyName = template.getByLabel("Nombre del bloque");
  await weeklyName.fill("Reserva nueva");
  if (legacy) {
    assert.ok(await start.isDisabled());
    assert.ok(await end.isDisabled());
    assert.ok(await saveHours.isDisabled());
    await template.getByRole("button", { name: "Guardar plantilla" }).click();
    await template.waitFor({ state: "hidden" });
    assert.equal(weeklySaves, 1);
    assert.equal(saves, 0);
  } else {
    await end.fill("07:00");
    await saveHours.click();
    await template.getByText("La hora de inicio y la de cierre deben ser distintas.", { exact: true }).waitFor();
    assert.equal(saves, 0);
    await end.fill("21:00");
    await saveHours.click();
    await page.getByText("Horario a ignorar · 07:00–21:00", { exact: true }).waitFor();
    assert.equal(await weeklyName.inputValue(), "Reserva nueva");
    assert.equal(weeklySaves, 0);
    assert.equal(saves, 1);
    await template.getByRole("button", { name: "Cerrar plantilla" }).click();
    await page.getByRole("tab", { name: "Resumen" }).click();
    await expected.getByRole("button", { name: /^Con evidencia, 1/ }).waitFor();
    assert.equal(await expected.getByRole("button", { name: /^Partido a ignorar/ }).count(), 0);
    assert.equal(await expected.getByRole("button", { name: /^Con evidencia, 1/ }).count(), 1);
    await page.getByRole("tab", { name: "Calendario" }).click();
  }
  await calendar.getByRole("button", { name: "Mes", exact: true }).click();
  const monthlyIgnored = calendar.getByRole("button", { name: /^Abrir martes 17 de noviembre/i }).getByText(/en partidos a ignorar/);
  assert.equal(await monthlyIgnored.evaluate((el) => getComputedStyle(el).borderTopStyle), "dashed");
  await calendar.getByRole("button", { name: /^Abrir lunes 30 de noviembre/i }).getByText("0 registrados", { exact: true }).waitFor();
  if (legacy) {
    await page.goto(`${origin}/#partidos?mes=2026-11&grupo=no-registrados`, { waitUntil: "domcontentloaded" });
    const unregistered = page.getByRole("table", { name: /Detecciones fuera de horario/ });
    await unregistered.getByRole("cell", { name: "0", exact: true }).waitFor();
    assert.equal(await unregistered.locator("img").count(), 0);
    await page.goto(`${origin}/#partidos?mes=2026-11&grupo=registrados`, { waitUntil: "domcontentloaded" });
    const registered = page.getByRole("table", { name: /Partidos registrados/ });
    const row = registered.getByRole("row").filter({ hasText: /martes 17 de noviembre/i });
    await row.getByRole("cell", { name: "6", exact: true }).waitFor();
    assert.equal(await row.locator("img").count(), 5);
    assert.deepEqual(await row.locator("img").evaluateAll((images) => images.map((img) => +img.getAttribute("src").split("/").at(-1))), [302, 303, 305, 306, 307]);
    await row.locator("img").first().click();
    await page.getByRole("dialog", { name: /^Detalle de martes 17 de noviembre/i }).waitFor();
  }
  console.log(`Partidos (${legacy ? "servicio anterior" : "servicio nuevo"}): plantillas, franja, tablas y calendario verificados.`);
} finally {
  await browser.close();
}
