import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { test } from "node:test";
import ts from "typescript";

const source = await readFile(new URL("../src/features/face-station/format.ts", import.meta.url), "utf8");
const { outputText } = ts.transpileModule(source, { compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.ESNext } });
const { dateLabel, dateTimeDateLabel, monthLabel } = await import(`data:text/javascript;base64,${Buffer.from(outputText).toString("base64")}`);

test("summary dates show the weekday, with an optional year", () => {
  assert.equal(dateLabel("2026-11-13", { includeYear: false }), "viernes 13 de noviembre");
  assert.equal(dateLabel("2026-11-13"), "viernes 13 de noviembre de 2026");
  assert.equal(dateLabel("2025-12-31"), "miércoles 31 de diciembre de 2025");
  assert.equal(monthLabel("2026-11"), "noviembre de 2026");
});

test("timestamps follow the local date in Mexico City while date-only values do not shift", () => {
  const options = { includeYear: false };
  assert.equal(dateTimeDateLabel("2026-11-14T05:59:59Z", options), "viernes 13 de noviembre");
  assert.equal(dateTimeDateLabel("2026-11-14T06:00:00Z", options), "sábado 14 de noviembre");
  assert.equal(dateTimeDateLabel("2026-11-14", options), "sábado 14 de noviembre");
  assert.equal(dateTimeDateLabel(""), "—");
  assert.equal(dateTimeDateLabel("not-a-date"), "—");
});
