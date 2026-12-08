import { test } from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import ts from "typescript";

const source = await readFile(new URL("../src/features/face-station/beverageReview.ts", import.meta.url), "utf8");
const compiled = ts.transpileModule(source, { compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.ESNext } }).outputText;
const { parseBeverageReport, parseBeverageVerdicts, beverageEvidenceView, summarizeBeverageReview, beverageBusinessDay, beverageCalendarDay,
  buildBeverageHistory, collectBeverageEvidence, collectBeverageEvents, beverageGroupVerdict, parseDailyBeverageGroups } = await import(`data:text/javascript;base64,${Buffer.from(compiled).toString("base64")}`);

const example = { id: "a".repeat(24), file: `${"b".repeat(24)}.jpg`, width: 1280, height: 720,
  camera: "tertiary", kind: "container", captured_at: "2026-11-09T18:55:15-06:00", box: [1, 3, 20, 45] };
const report = { version: 1, state: "analyzing", started_at: "2026-11-09T18:55:00-06:00", ended_at: "2026-11-10T00:30:00-06:00",
  analyzed: 15, target: 100, captured: 988, items: [example] };

test("progress is not a completed or zero-image sample", () => {
  assert.equal(parseBeverageReport(report).state, "analyzing");
  assert.throws(() => parseBeverageReport({ ...report, state: "completed" }), /inválido/);
  assert.equal(parseBeverageReport({ ...report, state: "completed", analyzed: 100, items: [] }).items.length, 0);
  assert.throws(() => parseBeverageReport({ ...report, analyzed: 0 }), /inválido/);
});

test("evidence must use local filenames, valid boxes, and distinct ids", () => {
  for (const variant of [{ file: "../private.jpg" }, { file: "https://example.invalid/image.jpg" }, { box: [0, 0, 1290, 100] }]) {
    assert.throws(() => parseBeverageReport({ ...report, items: [{ ...example, ...variant }] }), /inválido/);
  }
  assert.throws(() => parseBeverageReport({ ...report, items: [example, example] }), /inválido/);
});

test("zoom retains the complete detection inside the image bounds", () => {
  assert.deepEqual(beverageEvidenceView(example, false), [0, 0, 1280, 720]);
  const [x, y, w, h] = beverageEvidenceView(example, true);
  assert.ok(x >= 0 && y >= 0 && x + w <= example.width && y + h <= example.height);
  assert.ok(x <= example.box[0] && y <= example.box[1] && x + w >= example.box[2] && y + h >= example.box[3]);
});

test("frame-sized false candidates are not displayed", () => {
  const full = { ...example, id: "c".repeat(24), box: [2, 2, 1275, 714] };
  assert.deepEqual(parseBeverageReport({ ...report, items: [full, example] }).items, [example]);
});

test("only valid ids and user review decisions survive reloading", () => {
  const a = "a".repeat(24), b = "b".repeat(24), c = "c".repeat(24);
  assert.deepEqual(parseBeverageVerdicts(JSON.stringify({ [a]: "confirmed", [b]: "dismissed", [c]: "beer", other: "confirmed" })), { [a]: "confirmed", [b]: "dismissed" });
  assert.deepEqual(parseBeverageVerdicts("invalid"), {});
});

test("the monthly beverage card counts only published candidates and uses Mexico City dates", () => {
  const confirmed = { ...example, id: "b".repeat(24) };
  const dismissed = { ...example, id: "c".repeat(24) };
  const previousMonth = { ...example, id: "d".repeat(24), captured_at: "2026-11-01T04:30:00Z" };
  const stale = "e".repeat(24);
  const spanning = parseBeverageReport({ ...report, started_at: "2026-10-31T20:00:00-06:00",
    items: [example, confirmed, dismissed, previousMonth] });
  const verdicts = { [confirmed.id]: "confirmed", [dismissed.id]: "dismissed", [stale]: "confirmed" };
  assert.deepEqual(summarizeBeverageReview(spanning, "2026-11", verdicts), { pending: 1, confirmed: 1, dismissed: 1 });
  assert.deepEqual(summarizeBeverageReview(spanning, "2026-10", verdicts), { pending: 1, confirmed: 0, dismissed: 0 });
  assert.equal(summarizeBeverageReview(spanning, "2026-09", verdicts), null);
  assert.deepEqual(summarizeBeverageReview({ ...spanning, items: [] }, "2026-11", verdicts),
    { pending: 0, confirmed: 0, dismissed: 0 });
});

test("the capture lookup uses the operating day but gallery headers use the actual local date", () => {
  assert.equal(beverageBusinessDay(new Date("2026-11-13T06:29:59Z")), "2026-11-12");
  assert.equal(beverageBusinessDay(new Date("2026-11-13T06:30:00Z")), "2026-11-13");
  assert.equal(beverageCalendarDay(new Date("2026-11-13T06:29:59Z")), "2026-11-13");
});

test("the Dashboard counts the daily month index and the trial without duplicates", () => {
  const other = "d".repeat(24);
  const groups = parseDailyBeverageGroups({ version: 1, days: { "2026-11-12": [example.id], "2026-11-13": [other, other] } });
  assert.deepEqual(summarizeBeverageReview(report, "2026-11", { [other]: "confirmed" }, groups), { pending: 1, confirmed: 1, dismissed: 0 });
  assert.deepEqual(summarizeBeverageReview(null, "2026-11", {}, []), { pending: 0, confirmed: 0, dismissed: 0 });
  assert.throws(() => parseDailyBeverageGroups({ version: 1, days: { "../bad": [other] } }), /inválido/);
});

test("the gallery and monthly summary count a group once and keep opinions on any of its photos", () => {
  const first = { ...example, score: .75 };
  const second = { ...example, id: "c".repeat(24), captured_at: "2026-11-09T18:55:45-06:00", score: .9 };
  const monthly = parseDailyBeverageGroups({ version: 2, days: { "2026-11-09": [[first.id, second.id]] } });
  const parsed = parseBeverageReport({ ...report, items: [second, first], groups: [[first.id, second.id]] });
  const [event] = collectBeverageEvents({ report: parsed, base: "/static/beverages/daily/2026-11-09/" }, { report, base: "/static/beverages/" });
  assert.equal(event.id, first.id);
  assert.deepEqual(event.captures.map(({ item }) => item.id), [first.id, second.id]);
  assert.equal(event.captures[event.cover].item.id, second.id);
  assert.deepEqual(summarizeBeverageReview(null, "2026-11", { [second.id]: "confirmed" }, monthly), { pending: 0, confirmed: 1, dismissed: 0 });
  const conflicted = { [first.id]: "dismissed", [second.id]: "confirmed" };
  assert.equal(beverageGroupVerdict([first.id, second.id], conflicted), undefined);
  assert.deepEqual(summarizeBeverageReview(parsed, "2026-11", conflicted, monthly), { pending: 1, confirmed: 0, dismissed: 0 });
  assert.throws(() => parseBeverageReport({ ...report, items: [first, second], groups: [[first.id]] }), /inválido/);
});
test("the history covers live captures, the original trial and all indexed days in descending order", () => {
  const today = "2026-11-12";
  const history = buildBeverageHistory({ version: 1, days: ["2026-11-07", "2026-11-09", "2026-11-09", today] }, report, today);
  assert.deepEqual(history.days, [today, "2026-11-11", "2026-11-09", "2026-11-07"]);
  assert.equal(history.legacy, report);
  assert.deepEqual(buildBeverageHistory(null, report, today).days, [today, "2026-11-11", "2026-11-09"]);
  assert.throws(() => buildBeverageHistory({ version: 1, days: ["../bad"] }, report, today), /inválido/);
});

test("consolidation keeps the published source of each photo and sorts by instant, not timezone text", () => {
  const newest = { ...example, id: "d".repeat(24), captured_at: "2026-11-10T01:25:00-06:00" };
  const afterMidnight = { ...example, id: "e".repeat(24), captured_at: "2026-11-10T06:15:00Z" };
  const history = collectBeverageEvidence(
    { report: { ...report, items: [newest, afterMidnight] }, base: "/static/beverages/daily/2026-11-09/" },
    { report: { ...report, items: [example, afterMidnight] }, base: "/static/beverages/" },
  );
  assert.deepEqual(history.map(({ item }) => item.id), [newest.id, afterMidnight.id, example.id]);
  assert.deepEqual(history.map(({ base }) => base), ["/static/beverages/daily/2026-11-09/", "/static/beverages/daily/2026-11-09/", "/static/beverages/"]);
});
