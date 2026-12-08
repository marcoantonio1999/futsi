import { test } from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import ts from "typescript";

const source = await readFile(new URL("../src/features/face-station/attendanceBase.ts", import.meta.url), "utf8");
const compiled = ts.transpileModule(source, { compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.ESNext } }).outputText;
const { attendanceCurrentMonth, attendanceMonths, attendancePeriodLabel, pageAttendanceRows } = await import(`data:text/javascript;base64,${Buffer.from(compiled).toString("base64")}`);

test("six calendar months include the selected month and cross years", () => {
  assert.deepEqual(attendanceMonths("2026-01", 6), ["2025-08", "2025-09", "2025-10", "2025-11", "2025-12", "2026-01"]);
  assert.deepEqual(attendanceMonths("2026-11", 1), ["2026-11"]);
  assert.equal(attendanceMonths("2026-11", 6)[0], "2026-06");
});
test("invalid or empty periods never generate requests", () => {
  for (const month of ["", "2026-13", "2026-00", "2026-1", "bad", "0001-01"]) assert.deepEqual(attendanceMonths(month, 6), []);
});
test("default month uses Mexico City, not the browser's time zone", () => {
  assert.equal(attendanceCurrentMonth(new Date("2026-11-01T03:00:00Z")), "2026-10");
  assert.equal(attendanceCurrentMonth(new Date("2026-11-01T07:00:00Z")), "2026-11");
});
test("period labels cover both first and final month", () => {
  assert.match(attendancePeriodLabel("2026-11", 6), /junio.*2026.*noviembre.*2026/);
  assert.equal(attendancePeriodLabel("bad", 6), "Selecciona un mes");
});
test("the student list searches without accents and paginates the selected ordering", () => {
  const rows = [
    { subject_key: "ana", name: "Ana", attendance_days: 2, last_date: "2026-11-03" },
    { subject_key: "angel", name: "Ángel", attendance_days: 4, last_date: "2026-11-02" },
    { subject_key: "maria", name: "María", attendance_days: 3, last_date: "2026-11-04" },
  ];
  assert.deepEqual(pageAttendanceRows(rows, "angel", "attendance", 0, 50), { items: [rows[1]], total: 1 });
  assert.deepEqual(pageAttendanceRows(rows, "", "attendance", 1, 1), { items: [rows[2]], total: 3 });
  assert.deepEqual(pageAttendanceRows(rows, "", "recent", 0, 1), { items: [rows[2]], total: 3 });
  assert.deepEqual(pageAttendanceRows(rows, "", "name", 0, 1), { items: [rows[0]], total: 3 });
});
