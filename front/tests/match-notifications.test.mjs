import { test } from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import ts from "typescript";

const transpile = async (name) => ts.transpileModule(
  await readFile(new URL(`../src/features/face-station/${name}.ts`, import.meta.url), "utf8"),
  { compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.ESNext } },
).outputText;
const dataUrl = (code) => `data:text/javascript;base64,${Buffer.from(code).toString("base64")}`;
const revenueUrl = dataUrl(await transpile("matchRevenue"));
const policyUrl = dataUrl((await transpile("matchExpectedHours")).replace('"./matchRevenue"', JSON.stringify(revenueUrl)));
const { classifyMatchDays } = await import(policyUrl);
const { isBillableMatchWindow } = await import(revenueUrl);
const { collectMatchNotifications } = await import(dataUrl((await transpile("matchNotificationFeed")).replace('"./matchExpectedHours"', JSON.stringify(policyUrl))));

const now = new Date("2026-11-07T04:30:00Z"); // November 6, 22:30 in Mexico City.
const window = (id, starts_at, fields = {}) => ({
  id, starts_at, window_type: "unscheduled", window_status: "outside_schedule", participant_count: 10, ...fields,
});
const day = (analysis_date, windows, status = "complete") => ({ analysis_date, windows, status });
const feed = (items, minimum_unique_people = 10) => collectMatchNotifications({ items, analysis: { minimum_unique_people } }, now);

test("only windows starting strictly after 19:00 at the venue trigger notifications", () => {
  const alerts = feed([day("2026-11-06", [
    window(1, "2026-11-06T18:58:00-06:00", { ends_at: "2026-11-06T19:48:00-06:00" }),
    window(2, "2026-11-07T01:00:00Z"),
    window(3, "2026-11-07T01:00:01Z"),
    window(4, "2026-11-06T23:00:00-06:00"),
  ])]);
  assert.deepEqual(alerts.map((alert) => alert.window.id), [3]);
});

test("registered matches, incomplete days and insufficient attendance are excluded", () => {
  const alerts = feed([
    day("2026-11-06", [
      window(1, "2026-11-06T20:00:00-06:00", { window_type: "scheduled", window_status: "scheduled_with_evidence", participant_count: 14 }),
      window(2, "2026-11-06T20:50:00-06:00", { participant_count: 11 }),
      window(3, "2026-11-06T21:40:00-06:00", { participant_count: 12 }),
    ]),
    day("2026-11-05", [window(4, "2026-11-05T20:00:00-06:00", { participant_count: 20 })], "processing"),
  ], 12);
  assert.deepEqual(alerts.map((alert) => alert.window.id), [3]);
});

test("the feed covers the full current month using the last 31 venue dates", () => {
  const today = new Date("2026-12-01T02:30:00Z"); // November 30, 20:30 in Mexico City.
  const alerts = collectMatchNotifications({ items: [
    day("2026-10-30", [window(1, "2026-10-30T20:00:00-06:00")]),
    day("2026-10-31", [window(2, "2026-10-31T20:00:00-06:00")]),
    day("2026-11-04", [window(3, "2026-11-04T23:38:17-06:00")]),
    day("2026-11-01", [window(4, "2026-11-01T21:00:00-06:00")]),
  ], analysis: { minimum_unique_people: 10 } }, today);
  assert.deepEqual(alerts.map((alert) => alert.window.id), [3, 4, 2]);
});

test("reanalysis updates the linked evidence ID without generating a duplicate unread alert", () => {
  const original = day("2026-11-05", [window(5, "2026-11-05T21:00:00-06:00")]);
  const rebuilt = day("2026-11-05", [window(6, "2026-11-06T03:00:00Z")]);
  assert.equal(feed([original])[0].key, feed([rebuilt])[0].key);
  assert.deepEqual(feed([original, rebuilt]).map((alert) => alert.window.id), [6]);
});

test("outside games trigger alerts but do not count as revenue or registered games", () => {
  const expected_hours = { starts_at: "07:00", ends_at: "20:00" };
  const days = classifyMatchDays([day("2026-11-06", [
    window(1, "2026-11-06T07:00:00-06:00"),
    window(2, "2026-11-06T19:35:00-06:00"),
    window(3, "2026-11-06T20:00:00-06:00"),
    window(4, "2026-11-06T20:30:00-06:00"),
    window(5, "2026-11-06T21:00:00-06:00", { window_type: "scheduled", window_status: "scheduled_with_evidence", max_unique_people: 10 }),
  ])], expected_hours);
  assert.deepEqual(days[0].windows.map(({ window_status }) => window_status), ["expected_by_hours", "expected_by_hours", "outside_schedule", "outside_schedule", "scheduled_with_evidence"]);
  assert.deepEqual(days[0].windows.filter((item) => isBillableMatchWindow(item, 10)).map(({ id }) => id), [5]);
  assert.equal(days[0].windows[1].window_type, "unscheduled");
  assert.deepEqual(collectMatchNotifications({ items: days, expected_hours, analysis: { minimum_unique_people: 10 } }, now).map(({ window }) => window.id), [4]);
});
