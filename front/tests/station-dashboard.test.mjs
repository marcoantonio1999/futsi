import { test } from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import ts from "typescript";

const dataUrl = (code) => `data:text/javascript;base64,${Buffer.from(code).toString("base64")}`;
const transpile = async (name) => ts.transpileModule(
  await readFile(new URL(`../src/features/face-station/${name}.ts`, import.meta.url), "utf8"),
  { compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.ESNext } },
).outputText;
const matchRevenueUrl = dataUrl(await transpile("matchRevenue"));
const expectedHoursUrl = dataUrl((await transpile("matchExpectedHours")).replace('"./matchRevenue"', JSON.stringify(matchRevenueUrl)));
const { matchFeeForWindow } = await import(matchRevenueUrl);
const compiled = (await transpile("dashboardSummary"))
  .replace('"./matchRevenue"', JSON.stringify(matchRevenueUrl))
  .replace('"./matchExpectedHours"', JSON.stringify(expectedHoursUrl));
const { calculateMonthlyExpectedIncome, loadKnownAttendance, loadKnownDirectory, loadStationDashboard, matchesDashboardGroup, mergeKnownAttendance } = await import(dataUrl(compiled));

const student = (key, person_type = "student") => ({ subject_key: key, subject_kind: "known", person_type });

test("known directory includes the active roster without attendance or reference photos", async () => {
  const people = Array.from({ length: 2300 }, (_, i) => ({ person_key: `student_${i}`, name: `Alumno ${i}`, person_type: "student" }));
  people.push({ person_key: "staff", name: "Colaborador", person_type: "collaborator" });
  const get = async (path) => {
    if (path.startsWith("/api/dashboard?")) return { people };
    return { items: [
      { ...student("student_0"), attendance_days: 2, detection_count: 7, first_date: "2026-11-02", last_date: "2026-11-03" },
      { ...student("inactive"), attendance_days: 1 },
    ], total: 2 };
  };
  const rows = await loadKnownDirectory(["2026-11"], get);
  assert.equal(rows.length, 2301);
  assert.equal(rows.find((row) => row.subject_key === "student_0").attendance_days, 2);
  assert.deepEqual(rows.find((row) => row.subject_key === "student_2299"), {
    subject_key: "student_2299", name: "Alumno 2299", status: "known", attendance_days: 0,
    detection_count: 0, first_date: "", last_date: "",
  });
  assert.ok(!rows.some((row) => row.subject_key === "inactive"));
  assert.equal((await loadKnownDirectory(["2026-11"], get, "student")).length, 2300);
  assert.equal((await loadKnownDirectory(["2026-11"], get, "collaborator")).length, 1);
});

test("known directory combines period attendance once per active registration", async () => {
  const rows = await loadKnownDirectory(["2026-11", "2026-10"], async (path) => {
    if (path.startsWith("/api/dashboard?")) return { people: [{ person_key: "one", name: "Nombre actual", person_type: "student" }] };
    const month = new URL(path, "http://local").searchParams.get("month");
    return { items: [{ ...student("one"), name: "Nombre anterior", attendance_days: 3, detection_count: 4, first_date: `${month}-02`, last_date: `${month}-03` }], total: 1 };
  });
  assert.deepEqual(rows, [{ subject_key: "one", name: "Nombre actual", status: "known", attendance_days: 6, detection_count: 8, first_date: "2026-10-02", last_date: "2026-11-03" }]);
});
const outside = (starts_at = "2026-11-04T17:00:00-06:00", count = 10, unknown = 1) => ({
  starts_at, window_type: "unscheduled", window_status: "outside_schedule",
  participant_count: count, known_count: count - unknown, unknown_count: unknown,
});
const registered = (overrides = {}) => ({
  ...outside(), window_type: "scheduled", window_status: "scheduled_with_evidence",
  max_unique_people: 10, category: "registered", ...overrides,
});
const day = (analysis_date, windows, status = "complete") => ({ analysis_date, windows, status });
const matchPage = (items, total = items.length) => ({ items, total, analysis: { minimum_unique_people: 10 } });
const fees = { match_day_fee_amount: 600, match_evening_fee_amount: 900, match_fee_amount: 500 };

function dashboardApi(items, days, monthlyFee = 1000.5) {
  return async (path) => {
    if (path.startsWith("/api/academy/betis/monthly?")) return { known: [student("one"), student("two")], confirmed_minors: ["a", "b", "c"] };
    if (path.startsWith("/api/attendance/monthly?")) {
      assert.equal(new URL(path, "http://local").searchParams.get("kind"), "known");
      return { items, total: items.length, summary: { expected_payers: 900, expected_revenue: 900000 },
        revenue_policy: { monthly_fee_amount: monthlyFee } };
    }
    return { ...matchPage(days), revenue_policy: fees };
  };
}

test("academy tuition and the scheduled match estimate are independent", async () => {
  const matchWith80Players = registered({ id: 7, schedule_id: 50, participant_count: 80, max_unique_people: 80, known_count: 0, unknown_count: 80, fee_band: "evening" });
  const summary = await loadStationDashboard("2026-11", dashboardApi(
    [{ ...student("one"), attendance_days: 1 }, { ...student("two"), attendance_days: 12 },
      student("two"), student("staff", "collaborator"), student("adult-player", "player")],
    [
      day("2026-11-04", [
        matchWith80Players, { ...matchWith80Players, id: 8 },
        registered({ id: 9, schedule_id: 51, fee_band: "day" }),
        { ...outside("2026-11-04T23:05:00-06:00", 48, 0), id: 10, fee_band: "" },
        { ...outside("2026-11-04T13:05:00-06:00", 27), id: 11, fee_band: "day" },
        { ...outside("2026-11-04T13:05:00-06:00", 27), id: 11, fee_band: "day" },
        registered({ id: 12, category: "academy" }),
        registered({ id: 13, window_status: "scheduled_no_evidence" }),
        outside("2026-11-04T18:00:00-06:00", 9),
      ]),
      day("2026-11-03", [outside(), registered()], "processing"),
      day("2026-10-31", [outside(), registered()]),
    ],
  ));
  assert.deepEqual(calculateMonthlyExpectedIncome(summary), {
    known: { count: 2, amount: 2001 },
    unknown: { count: 3, amount: 3001.5 },
    registered: { count: 2, amount: 1000 },
    tuitionTotal: 5002.5,
  });
});

test("an empty academy month shows zero and missing rates stay unavailable", async () => {
  const summary = await loadStationDashboard("2026-11", async (path) => {
    if (path.startsWith("/api/academy/betis/monthly?")) return { known: [], confirmed_minors: [] };
    return dashboardApi([], [])(path);
  });
  assert.equal(calculateMonthlyExpectedIncome(summary).tuitionTotal, 0);
  assert.equal(calculateMonthlyExpectedIncome(summary).registered.amount, 0);
  const missing = calculateMonthlyExpectedIncome({ ...summary, monthlyFee: null, matchFee: null });
  assert.equal(missing.unknown.amount, null);
  assert.equal(missing.registered.amount, null);
  assert.equal(missing.tuitionTotal, null);
});

test("the same reference rate applies to scheduled games with evidence only", () => {
  assert.equal(matchFeeForWindow(registered({ starts_at: "2026-11-04T20:00:00-06:00" }), 500), 500);
  assert.equal(matchFeeForWindow(registered({ starts_at: "2026-11-04T22:30:00-06:00" }), 500), 500);
  assert.equal(matchFeeForWindow(registered({ category: "academy" }), 500), null);
  assert.equal(matchFeeForWindow(outside(), 500), null);
});

test("dashboard counts students and collaborators separately, without duplicate or unregistered rows", async () => {
  const rows = [
    student("one"), student("one"), student("two"), student("staff", "collaborator"),
    student("staff", "collaborator"), student("other-staff", "collaborator"),
    student("coach", "coach"), student("player", "player"),
    { ...student("unknown"), subject_kind: "unknown" },
    { ...student("unknown-staff", "collaborator"), subject_kind: "unknown" },
  ];
  const summary = await loadStationDashboard("2026-11", async (path) => {
    if (path.startsWith("/api/academy/betis/monthly?")) return { known: [student("one")], confirmed_minors: ["child"] };
    if (path.startsWith("/api/attendance/monthly?")) return { items: rows, total: rows.length };
    return matchPage([]);
  });
  assert.equal(summary.knownStudents, 1);
  assert.equal(summary.confirmedMinors, 1);
  assert.equal(summary.collaborators, 2);
});

test("the dashboard includes all registered games with evidence using only metadata", async () => {
  const calls = [];
  const summary = await loadStationDashboard("2026-11", async (path) => {
    calls.push(path);
    if (path.startsWith("/api/academy/betis/monthly?")) return { known: [student("one")], confirmed_minors: ["child"] };
    if (path.startsWith("/api/attendance/monthly?")) return { items: [student("one"), student("staff", "collaborator")], total: 2 };
    return matchPage([
      day("2026-11-04", [
        outside(), outside("2026-11-04T21:00:00-06:00"), outside(undefined, 9), outside("2026-11-04T18:45:00-06:00", 10, 0),
        registered(), registered({ schedule_id: 2, known_count: 0, unknown_count: 10 }),
        registered({ category: "academy" }), registered({ tournament: "Curso de verano" }),
        registered({ window_status: "scheduled_insufficient_evidence" }), registered({ max_unique_people: 9 }),
      ]),
      day("2026-11-03", [outside(), registered()], "processing"),
      day("2026-10-31", [outside(), registered()]),
    ]);
  });
  assert.equal(summary.knownStudents, 1);
  assert.equal(summary.collaborators, 1);
  assert.equal(summary.unregisteredMatches, 1);
  assert.equal(summary.registeredMatches, 2);
  assert.equal(calculateMonthlyExpectedIncome(summary).registered.count, 2);
  assert.equal(calls.length, 3);
  assert.ok(calls.includes("/api/match-analysis?status=detected&limit=31&offset=0"));
  assert.ok(calls.every((path) => !/participants|image|video|run|schedule/.test(path)));
});

test("the Dashboard counts outside games separately from revenue and respects the saved hours", async () => {
  const detectedAt18 = outside("2026-11-04T18:00:00-06:00");
  const expectedAt21 = { ...outside("2026-11-04T21:10:00-06:00"), window_status: "expected_by_hours" };
  const summary = await loadStationDashboard("2026-11", async (path) => {
    if (path.startsWith("/api/academy/betis/monthly?")) return { known: [student("one")], confirmed_minors: ["child"] };
    if (path.startsWith("/api/attendance/monthly?")) return { items: [], total: 0 };
    return { ...matchPage([day("2026-11-04", [detectedAt18, expectedAt21])]),
      expected_hours: { starts_at: "20:00", ends_at: "23:00", time_zone: "America/Mexico_City" } };
  });
  assert.equal(summary.unregisteredMatches, 1);
  assert.equal(calculateMonthlyExpectedIncome(summary).registered.count, 0);
  assert.equal(matchesDashboardGroup(detectedAt18, "unregistered-matches", 10), true);
  assert.equal(matchesDashboardGroup(expectedAt21, "unregistered-matches", 10), false);
});

test("students and collaborators are counted across every page, not just the first 100", async () => {
  const knownCalls = [];
  const summary = await loadStationDashboard("2026-11", async (path) => {
    if (path.startsWith("/api/match-analysis?")) return matchPage([]);
    if (path.startsWith("/api/academy/betis/monthly?")) return { known: [student("student-last")], confirmed_minors: [] };
    const offset = Number(new URL(path, "http://local").searchParams.get("offset"));
    knownCalls.push(offset);
    return { items: offset === 0 ? Array.from({ length: 100 }, (_, i) => student(`student-${i}`)) : [student("student-last"), student("staff", "collaborator")], total: 102 };
  });
  assert.deepEqual(knownCalls, [0, 100]);
  assert.equal(summary.knownStudents, 1);
  assert.equal(summary.collaborators, 1);
});

test("known directories reuse the same pagination and omit unregistered rows", async () => {
  const first = student("one");
  const second = student("two");
  const staff = student("staff", "collaborator");
  const offsets = [];
  const result = await loadKnownAttendance("2026-11", async (path) => {
    const params = new URL(path, "http://local").searchParams;
    assert.equal(params.get("kind"), "known");
    assert.equal(params.get("month"), "2026-11");
    const offset = Number(params.get("offset"));
    offsets.push(offset);
    return { total: 5, items: offset === 0 ? [staff, first]
      : [first, { ...student("unregistered"), subject_kind: "unknown" }, second] };
  });
  assert.deepEqual(result, [staff, first, second]);
  assert.deepEqual(offsets, [0, 2]);
});

test("multi-month directories merge attendance by person and keep roles separate", () => {
  const row = (key, date, days, name, role) => ({
    ...student(key, role), name, first_date: date, last_date: date, attendance_days: days, detection_count: days * 2,
  });
  const november = row("one", "2026-11-02", 3, "Nombre actual");
  const october = row("one", "2026-10-12", 2, "Nombre anterior");
  const different = row("two", "2026-10-14", 1, "Otro alumno");
  const staff = row("staff", "2026-11-03", 9, "Personal", "collaborator");
  const priorStaff = row("staff", "2026-10-21", 3, "Nombre anterior", "collaborator");
  const months = [[november, november, staff], [october, different, priorStaff, priorStaff]];
  const result = mergeKnownAttendance(months, "student");
  assert.deepEqual(result, [
    { subject_key: "one", name: "Nombre actual", status: "known", first_date: "2026-10-12",
      last_date: "2026-11-02", attendance_days: 5, detection_count: 10 },
    { subject_key: "two", name: "Otro alumno", status: "known", first_date: "2026-10-14",
      last_date: "2026-10-14", attendance_days: 1, detection_count: 2 },
  ]);
  assert.deepEqual(mergeKnownAttendance(months, "collaborator"), [
    { subject_key: "staff", name: "Personal", status: "known", first_date: "2026-10-21",
      last_date: "2026-11-03", attendance_days: 12, detection_count: 24 },
  ]);
  const other = row("visitor", "2026-11-09", 1, "Otra persona registrada", "other");
  const notKnown = { ...row("unregistered", "2026-11-09", 1, "No registrado"), subject_kind: "unknown" };
  assert.deepEqual(mergeKnownAttendance([[...months[0], other, notKnown], months[1]]).map((row) => row.subject_key),
    ["one", "staff", "visitor", "two"]);
});

test("historical match pages continue until the selected month is covered and stop before older history", async () => {
  const offsets = [];
  const summary = await loadStationDashboard("2026-09", async (path) => {
    if (path.startsWith("/api/attendance/monthly?")) return { items: [], total: 0 };
    if (path.startsWith("/api/academy/betis/monthly?")) return { known: [], confirmed_minors: [] };
    const offset = Number(new URL(path, "http://local").searchParams.get("offset"));
    offsets.push(offset);
    return matchPage(offset === 0
      ? [day("2026-11-04", [outside()]), day("2026-10-31", [outside()])]
      : [day("2026-09-30", [outside("2026-09-30T17:00:00-06:00"), outside("2026-09-30T21:00:00-06:00"), registered()]), day("2026-08-31", [outside(), registered()])], 90);
  });
  assert.deepEqual(offsets, [0, 2]);
  assert.equal(summary.unregisteredMatches, 1);
  assert.equal(summary.registeredMatches, 1);
});

test("errors do not silently turn missing data into zero, and invalid months never query", async () => {
  await assert.rejects(loadStationDashboard("2026-11", async () => { throw new Error("Sin conexión"); }), /Sin conexión/);
  for (const month of ["", "2026-13", "2026-00", "0000-01", "2026-1", "9999-12"]) {
    await assert.rejects(loadStationDashboard(month, async () => assert.fail("Unexpected request")), /mes válido/);
  }
});
