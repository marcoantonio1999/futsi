import type { MatchVideoEvidence } from "./types";

export type Fixture = { day: string; starts_at: string; ends_at: string; home: string; away: string; played: boolean };
export type TeamCount = { roster_size: number; detected_count: number | null };
export type DetectionEntry = { name: string; first: string; last: string; crop_id: number | null; profile_person_key?: string | null };
type UnassignedPlayer = DetectionEntry & { registered_team: string; historical_teams: string[] };
export type UnknownPlayer = DetectionEntry & { subject_id: string; queue_crop_id?: number | null; reference_crop_id?: number | null };
type PendingPlayer = { key: string; detection: DetectionEntry; unknown?: UnknownPlayer; reason: string };
export type Review = {
  starts_at: string;
  ends_at: string;
  detection_margin_minutes?: number;
  coverage: "recorded" | "capture_only" | "pending" | "missing" | "future";
  known_count: number;
  unknown_count: number;
  teams: { team: string; roster_size: number; players: DetectionEntry[] }[];
  known_names_normalized?: boolean;
  other_known?: UnassignedPlayer[];
  unknowns?: UnknownPlayer[];
  pending_overlap?: PendingPlayer[];
  ambiguous_count: number;
  videos: (MatchVideoEvidence & { window_id: number })[];
};


export type AttendanceSummary = {
  coverage: Review["coverage"];
  total: number;
  teams: TeamCount[];
};

export type RoundSummary = {
  version: 1;
  groups: Record<string, { generated_at: string; matches: Record<string, AttendanceSummary> }>;
};

export function reviewGroupKey(fixtures: Fixture[]) {
  return JSON.stringify(fixtures.map(matchKey).sort());
}

export function summarizeAttendance(report: Review): AttendanceSummary {
  return {
    coverage: report.coverage,
    total: report.known_count + report.unknown_count,
    teams: report.teams.map((team) => ({
      roster_size: team.roster_size,
      detected_count: report.coverage === "future" ? null : team.players.length,
    })),
  };
}

function normalizedPlayerKey(name: string) {
  return name.normalize("NFKD").toLocaleLowerCase("es-MX").replace(/\p{M}/gu, "")
    .replace(/[^\p{L}\p{N}]+/gu, " ").trim();
}

function displayPlayerName(name: string) {
  return name.normalize("NFC").trim().replace(/\s+/g, " ").toLocaleLowerCase("es-MX")
    .replace(/(^|[^\p{L}\p{N}])(\p{L})/gu, (_, separator, initial) => separator + initial.toLocaleUpperCase("es-MX"));
}

function mergePlayerEvidence(firstRow: DetectionEntry, nextRow: DetectionEntry) {
  return {
    first: Date.parse(nextRow.first) < Date.parse(firstRow.first) ? nextRow.first : firstRow.first,
    last: Date.parse(nextRow.last) > Date.parse(firstRow.last) ? nextRow.last : firstRow.last,
    crop_id: firstRow.crop_id ?? nextRow.crop_id,
    profile_person_key: firstRow.profile_person_key ?? nextRow.profile_person_key,
  };
}

export function normalizeLegacyReview(report: Review): Review {
  if (report.known_names_normalized) return report;

  const assigned = new Map<string, DetectionEntry>();
  const teams = report.teams.map((team) => {
    const players = [];
    for (const player of team.players) {
      const key = normalizedPlayerKey(player.name);
      const existing = assigned.get(key);
      if (existing) {
        Object.assign(existing, mergePlayerEvidence(existing, player));
      } else {
        const entry = { ...player, name: displayPlayerName(player.name) };
        assigned.set(key, entry);
        players.push(entry);
      }
    }
    return { ...team, players };
  });

  const unassigned = new Map<string, UnassignedPlayer>();
  for (const player of report.other_known ?? []) {
    const key = normalizedPlayerKey(player.name);
    const match = assigned.get(key);
    if (match) {
      Object.assign(match, mergePlayerEvidence(match, player));
      continue;
    }
    const existing = unassigned.get(key);
    if (!existing) {
      unassigned.set(key, { ...player, name: displayPlayerName(player.name) });
      continue;
    }
    Object.assign(existing, mergePlayerEvidence(existing, player));
    existing.registered_team = [...new Set(
      [...existing.registered_team.split(", "), player.registered_team].filter(Boolean),
    )].sort().join(", ");
    existing.historical_teams = [...new Set([...existing.historical_teams, ...player.historical_teams])].sort();
  }
  return {
    ...report, teams, other_known: [...unassigned.values()], known_count: assigned.size + unassigned.size,
  };
}

export function matchKey(match: Fixture) {
  return JSON.stringify([match.day, match.starts_at, match.ends_at, match.home, match.away]);
}

function overlappingFixtures(match: Fixture, fixtures: Fixture[]) {
  const margin = 25 * 60_000;
  const start = (fixture: Fixture) => Date.parse(`${fixture.day}T${fixture.starts_at}Z`);
  const end = (fixture: Fixture) => Date.parse(`${fixture.day}T${fixture.ends_at}Z`);
  return fixtures.filter((other) => matchKey(match) !== matchKey(other)
    && start(other) < end(match) + 2 * margin && start(match) < end(other) + 2 * margin);
}

export function reviewGroups(fixtures: Fixture[]) {
  const groups: Fixture[][] = [];
  const visited = new Set<string>();
  for (const fixture of fixtures) {
    if (visited.has(matchKey(fixture))) continue;
    const group = [fixture];
    visited.add(matchKey(fixture));
    for (const match of group) {
      for (const other of overlappingFixtures(match, fixtures)) {
        const key = matchKey(other);
        if (visited.has(key)) continue;
        visited.add(key);
        group.push(other);
      }
    }
    groups.push(group);
  }
  return groups;
}

function knownPlayerKey(player: DetectionEntry) {
  return `known:${normalizedPlayerKey(player.name)}`;
}

function unknownPlayerKey(player: UnknownPlayer) {
  return `unknown:${player.subject_id}`;
}

function reportPlayers(report: Review) {
  const rows = new Map<string, { detection: DetectionEntry; onRoster: boolean; unknown?: UnknownPlayer }>();
  for (const team of report.teams) {
    for (const detection of team.players) rows.set(knownPlayerKey(detection), { detection, onRoster: true });
  }
  for (const detection of report.other_known ?? []) rows.set(knownPlayerKey(detection), { detection, onRoster: false });
  for (const unknown of report.unknowns ?? []) {
    rows.set(unknownPlayerKey(unknown), { detection: unknown, onRoster: false, unknown });
  }
  return rows;
}

export function resolveOverlaps(reports: Map<string, Review>) {
  const candidates = [...reports].sort(([, first], [, second]) =>
    Date.parse(first.starts_at) - Date.parse(second.starts_at));
  const rows = new Map(candidates.map(([match, report]) => [match, reportPlayers(report)]));
  const decisions = new Map<string, Set<string | null>>();
  const conflicts = new Map<string, Set<string>>();
  const pendingEvidence = new Map<string, DetectionEntry>();

  for (const [index, [earlier, previous]] of candidates.entries()) {
    for (const [later, next] of candidates.slice(index + 1)) {
      if (Date.parse(next.starts_at) >= Date.parse(previous.ends_at)) break;
      for (const [key, first] of rows.get(earlier)!) {
        const second = rows.get(later)!.get(key);
        if (!second) continue;
        const combined = { ...first.detection, ...mergePlayerEvidence(first.detection, second.detection) };
        const evidence = pendingEvidence.get(key);
        pendingEvidence.set(key, evidence ? { ...evidence, ...mergePlayerEvidence(evidence, combined) } : combined);
        const cameEarlier = Date.parse(combined.first) < Date.parse(next.starts_at);
        const stayedLater = Date.parse(combined.last) >= Date.parse(previous.ends_at);
        let owner: string | null = null;
        if (cameEarlier && !stayedLater && !second.onRoster) owner = earlier;
        if (stayedLater && !cameEarlier && !first.onRoster) owner = later;
        if (!cameEarlier && !stayedLater && first.onRoster !== second.onRoster) {
          owner = first.onRoster ? earlier : later;
        }
        const votes = decisions.get(key) ?? new Set();
        votes.add(owner);
        decisions.set(key, votes);
        const matches = conflicts.get(key) ?? new Set();
        matches.add(earlier);
        matches.add(later);
        conflicts.set(key, matches);
      }
    }
  }

  return new Map(candidates.map(([match, report]) => {
    const pending: PendingPlayer[] = [];
    const exclude = new Set<string>();
    for (const [key, row] of rows.get(match)!) {
      if (!conflicts.get(key)?.has(match)) continue;
      const votes = decisions.get(key)!;
      if (votes.size === 1 && votes.has(match)) continue;
      exclude.add(key);
      if (votes.size !== 1 || votes.has(null)) pending.push({
        key,
        detection: pendingEvidence.get(key)!,
        unknown: row.unknown,
        reason: "Detectado en ventanas consecutivas con evidencia insuficiente para asignarlo.",
      });
    }
    const teams = report.teams.map((team) => ({
      ...team, players: team.players.filter((player) => !exclude.has(knownPlayerKey(player))),
    }));
    const other_known = (report.other_known ?? []).filter((player) => !exclude.has(knownPlayerKey(player)));
    const unknowns = (report.unknowns ?? []).filter((player) => !exclude.has(unknownPlayerKey(player)));
    return [match, {
      ...report, teams, other_known, unknowns, pending_overlap: pending,
      known_count: teams.reduce((total, team) => total + team.players.length, other_known.length),
      unknown_count: unknowns.length,
    }];
  }));
}

export function isReviewFixture(match: Fixture) {
  // Ávila is a test team. The imported role itself remains the source snapshot.
  return [match.home, match.away].every((team) =>
    team.normalize("NFD").replace(/[\u0300-\u036f]/g, "").trim().toLowerCase() !== "avila");
}
