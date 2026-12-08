import { spawnSync } from "node:child_process";
import { existsSync, mkdirSync, readFileSync, renameSync, unlinkSync, writeFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import {
  isReviewFixture, matchKey, normalizeLegacyReview, resolveOverlaps, reviewGroupKey, reviewGroups, summarizeAttendance,
} from "../../front/src/features/face-station/nocturnoAttendance.ts";

const root = fileURLToPath(new URL("../../", import.meta.url));
const data = resolve(process.env.FUTSI_FACE_DATA_DIR ?? resolve(root, "../futsi-face-station-data"));
const python = fileURLToPath(new URL("../.venv/Scripts/python.exe", import.meta.url));
const output = resolve(root, "face_station/app/static-react/nocturno-review/round-totals.json");
const directory = resolve(data, "nocturno-review");

function readJson(path, fallback) {
  return existsSync(path) ? JSON.parse(readFileSync(path, "utf8").replace(/^\uFEFF/, "")) : fallback;
}

function publish(summary) {
  mkdirSync(dirname(output), { recursive: true });
  const temp = output + "." + process.pid + ".tmp";
  try {
    writeFileSync(temp, JSON.stringify(summary), "utf8");
    renameSync(temp, output);
  } finally {
    if (existsSync(temp)) unlinkSync(temp);
  }
}

const roles = readJson(resolve(directory, "roles.json"), { roles: [] }).roles;
const legacy = readJson(resolve(directory, "jornada-1.json"), null);
if (legacy && roles.every((role) => role.number !== (legacy.number ?? 1))) roles.push(legacy);

const now = new Date();
const stationClock = new Intl.DateTimeFormat("sv-SE", {
  timeZone: "America/Mexico_City", dateStyle: "short", timeStyle: "short",
});
const localNow = Date.parse(stationClock.format(now).replace(" ", "T") + "Z");
const minute = 60_000;
const previous = readJson(output, { version: 1, groups: {} });
const summary = { version: 1, groups: {} };

for (const role of roles) {
  for (const group of reviewGroups(role.matches.filter(isReviewFixture))) {
    const end = Math.max(...group.map((match) => Date.parse(match.day + "T" + match.ends_at + "Z"))) + 25 * minute;
    if (end > localNow) continue;

    const key = reviewGroupKey(group);
    const old = previous.version === 1 ? previous.groups[key] : undefined;
    const provisional = old && Object.values(old.matches).some((match) => match.coverage !== "recorded");
    const interval = provisional || localNow - end < 48 * 60 * minute ? 25 * minute : 120 * minute;
    if (old && now.getTime() - Date.parse(old.generated_at) < interval) {
      summary.groups[key] = old;
      continue;
    }
    const task = spawnSync(python, ["-B", "-X", "utf8", "-m", "face_station.app.nocturno_summary", data], {
      cwd: root, input: JSON.stringify(group), encoding: "utf8", windowsHide: true,
      timeout: 90_000, maxBuffer: 2 * 1024 * 1024,
    });
    if (task.status !== 0) {
      if (old) summary.groups[key] = old;
      console.error("No se pudo actualizar", group[0].day, task.error?.message ?? task.stderr.trim());
      process.exitCode = 1;
      continue;
    }
    const reports = JSON.parse(task.stdout);
    const resolved = resolveOverlaps(new Map(group.map((match, index) =>
      [matchKey(match), normalizeLegacyReview(reports[index])])));
    summary.groups[key] = {
      generated_at: new Date().toISOString(),
      matches: Object.fromEntries([...resolved].map(([match, report]) => [match, summarizeAttendance(report)])),
    };
    console.log("Resumen actualizado", group[0].day, group.length);
  }
}

publish(summary);
console.log(Object.keys(summary.groups).length, "grupos publicados");
