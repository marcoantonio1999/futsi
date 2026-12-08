import { test } from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import ts from "typescript";

const source = await readFile(new URL("../src/features/face-station/attendanceVisualReview.ts", import.meta.url), "utf8");
const compiled = ts.transpileModule(source, { compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.ESNext } }).outputText;
const { parseManualAttendanceReview, loadReviewedUnknownRows, loadDashboardUnknownAttendance } = await import(`data:text/javascript;base64,${Buffer.from(compiled).toString("base64")}`);
const review = {
  version: 1, scope: "consolidated", month: "2026-11", reviewed_on: "2026-11-11",
  known_reviewed: 2, unknown_reviewed: 10, probable_subject_keys: ["one", "two", "linked", "candidate"],
};

test("review only accepts distinct consolidated keys for the requested month", () => {
  assert.deepEqual(parseManualAttendanceReview(review, "2026-11"), review);
  assert.throws(() => parseManualAttendanceReview(review, "2026-10"), /no válida/);
  assert.throws(() => parseManualAttendanceReview({ ...review, scope: "all" }, "2026-11"), /no válida/);
  assert.throws(() => parseManualAttendanceReview({ ...review, probable_subject_keys: ["one", "one"] }, "2026-11"), /no válida/);
});

test("a consolidated subject cannot be classified in both age groups", () => {
  assert.throws(() => parseManualAttendanceReview({ ...review, adults: {
    known_subject_keys: ["staff"], unknown_subject_keys: ["one"],
  } }, "2026-11"), /adultos no válida/);
});

test("both directories share a page scan and exclude candidate, linked and unreviewed rows", async () => {
  const row = (subject_key, status = "consolidated") => ({ subject_key, status });
  const offsets = [];
  const one = row("one");
  const two = row("two");
  const adultOne = row("adult-one");
  const adultTwo = row("adult-two");
  const both = parseManualAttendanceReview({ ...review, adults: {
    known_subject_keys: ["staff"], unknown_subject_keys: [adultOne.subject_key, adultTwo.subject_key],
  } }, "2026-11");
  const result = await loadReviewedUnknownRows(both, async (path) => {
    const params = new URL(path, "http://local").searchParams;
    assert.equal(params.get("month"), "2026-11");
    const offset = Number(params.get("offset"));
    offsets.push(offset);
    return { total: 7, items: offset === 0 ? [one, row("candidate", "candidate"), row("unreviewed"), adultOne]
      : [one, two, adultTwo] };
  });
  assert.deepEqual(result, { minors: [one, two], adults: [adultOne, adultTwo], total: 7 });
  assert.deepEqual(offsets, [0, 4]);
});

test("an empty review does not query attendance, and no adult review is not a zero count", async () => {
  const empty = { ...review, probable_subject_keys: [] };
  const noRead = async () => assert.fail("unexpected request");
  assert.deepEqual(await loadReviewedUnknownRows(empty, noRead), { minors: [], adults: null, total: null });
  assert.deepEqual(await loadReviewedUnknownRows({ ...empty, adults: {
    known_subject_keys: [], unknown_subject_keys: [],
  } }, noRead), { minors: [], adults: [], total: null });
});

test("dashboard uses the total of the entire unknown directory, reusing the page scanned for children", async () => {
  const calls = [];
  const result = await loadDashboardUnknownAttendance("2026-11", { ...review, probable_subject_keys: ["one"] }, async (path) => {
    calls.push(path);
    return { total: 985, items: [{ subject_key: "one", status: "consolidated" }] };
  });
  assert.deepEqual(result, { total: 985, minors: 1 });
  assert.deepEqual(calls, ["/api/attendance/base?month=2026-11&months=1&limit=100&offset=0"]);
});

test("without a child review, the dashboard still requests a lightweight total", async () => {
  const read = async (path) => {
    assert.equal(path, "/api/attendance/base?month=2026-11&months=1&limit=1&offset=0");
    return { total: 0, items: [] };
  };
  assert.deepEqual(await loadDashboardUnknownAttendance("2026-11", null, read), { total: 0, minors: null });
  assert.deepEqual(await loadDashboardUnknownAttendance("2026-11", { ...review, probable_subject_keys: [] }, read), { total: 0, minors: 0 });
  await assert.rejects(loadDashboardUnknownAttendance("2026-11", null, async () => ({})), /no se pudo contar/i);
});
