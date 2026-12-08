import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { test } from "node:test";
import ts from "typescript";

const source = await readFile(new URL("../src/features/face-station/stationNavigation.ts", import.meta.url), "utf8");
const compiled = ts.transpileModule(source, { compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.ESNext } }).outputText;
const { attendanceDirectoryMode, readStationRoute, stationAttendanceRoute, stationDashboardRoute, stationRouteHash, stationTabRoute } =
  await import(`data:text/javascript;base64,${Buffer.from(compiled).toString("base64")}`);

test("every menu section has a restorable URL and the existing Bebidas link still works", () => {
  for (const [tab, hash] of [["dashboard", ""], ["attendance-base", "#base-asistencia"], ["beverages", "#bebidas"],
    ["matches", "#partidos"], ["live", "#operacion-en-vivo"], ["duplicates", "#revision-duplicados"]]) {
    assert.equal(stationRouteHash(stationTabRoute(tab)), hash);
    assert.equal(readStationRoute(hash).tab, tab);
  }
});

test("the Dashboard month and the selected attendance list survive a URL round trip", () => {
  const month = "2026-10";
  assert.equal(stationRouteHash(stationTabRoute("dashboard", month)), "#dashboard?mes=2026-10");
  assert.deepEqual(readStationRoute("#dashboard?mes=2026-10"), { tab: "dashboard", month });
  const route = stationDashboardRoute("collaborators", month);
  assert.deepEqual(readStationRoute(stationRouteHash(route)), route);
  assert.equal(attendanceDirectoryMode(route), "collaborators");
  assert.equal(attendanceDirectoryMode(stationDashboardRoute("known-students", month)), "academy-students");
  assert.equal(stationRouteHash(stationDashboardRoute("matches", month)), "#partidos?mes=2026-10");
  assert.equal(stationRouteHash(stationDashboardRoute("beverages", month)), "#bebidas");
});

test("the two dashboard match links preserve their own filters and the selected month", () => {
  for (const [group, slug] of [["unregistered-matches", "fuera-de-horario"], ["registered-matches", "registrados"]]) {
    const route = stationDashboardRoute(group, "2026-11");
    assert.deepEqual(route, { tab: "matches", group, month: "2026-11" });
    assert.equal(stationRouteHash(route), `#partidos?mes=2026-11&grupo=${slug}`);
    assert.deepEqual(readStationRoute(stationRouteHash(route)), route);
  }
  assert.deepEqual(readStationRoute("#partidos?mes=2026-11&grupo=otro"), { tab: "matches", month: "2026-11" });
});

test("match summary details preserve their selected month in the URL", () => {
  for (const detail of ["en-horario", "sin-evidencia", "pendientes", "fuera-de-horario"]) {
    const route = { tab: "matches", month: "2026-11", detail };
    assert.equal(stationRouteHash(route), `#partidos?mes=2026-11&detalle=${detail}`);
    assert.deepEqual(readStationRoute(stationRouteHash(route)), route);
  }
  assert.deepEqual(readStationRoute("#partidos?mes=2026-11&detalle=ingreso-estimado"), { tab: "dashboard", month: "2026-11" });
  assert.deepEqual(readStationRoute("#partidos?mes=2026-11&detalle=constructor"), { tab: "matches", month: "2026-11" });
});

test("unrecognized fragments, list names and invalid months use safe defaults", () => {
  assert.deepEqual(readStationRoute("#nonexistent"), { tab: "dashboard" });
  for (const month of ["0000-12", "9999-11", "2026-00", "2026-13", "2026-1"]) {
    const route = readStationRoute(`#base-asistencia?lista=constructor&mes=${month}`);
    assert.equal(stationRouteHash(route), "#base-asistencia");
    assert.equal(attendanceDirectoryMode(route), "unknown");
  }
});

test("every attendance group retains its month when using Back or reloading", () => {
  for (const mode of ["unknown", "known", "children", "students", "unrecognized-minors", "adults", "known-adults", "unrecognized-adults", "collaborators"]) {
    const expected = stationAttendanceRoute(mode, "2026-11");
    const actual = readStationRoute(stationRouteHash(expected));
    assert.deepEqual(actual, expected);
    assert.equal(attendanceDirectoryMode(actual), mode);
  }
});
