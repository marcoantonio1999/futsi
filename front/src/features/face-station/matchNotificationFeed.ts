import type { MatchAnalysisDay, MatchAnalysisResponse, MatchWindow } from "./types";
import { defaultMatchExpectedHours, isOutsideMatch } from "./matchExpectedHours";

export const MATCH_NOTIFICATION_DAYS = 31;

export interface MatchNotification {
  key: string;
  startTime: number;
  day: MatchAnalysisDay;
  window: MatchWindow;
}

const stationTimeZone = "America/Mexico_City";
const stationDate = new Intl.DateTimeFormat("sv-SE", {
  timeZone: stationTimeZone, year: "numeric", month: "2-digit", day: "2-digit",
});
const stationClock = new Intl.DateTimeFormat("en-GB", {
  timeZone: stationTimeZone, hourCycle: "h23", hour: "2-digit", minute: "2-digit", second: "2-digit",
});
const labelClock = new Intl.DateTimeFormat("es-MX", {
  timeZone: stationTimeZone, hour: "numeric", minute: "2-digit", hour12: true,
});

export const matchNotificationTime = (timestamp: number) => labelClock.format(timestamp);

export function collectMatchNotifications(payload: Pick<MatchAnalysisResponse, "items" | "analysis" | "expected_hours">, now = new Date()) {
  const today = stationDate.format(now);
  const firstDay = new Date(`${today}T00:00:00Z`);
  firstDay.setUTCDate(firstDay.getUTCDate() - MATCH_NOTIFICATION_DAYS + 1);
  const since = firstDay.toISOString().slice(0, 10);
  const minimumPeople = payload.analysis?.minimum_unique_people ?? 10;
  const closingTime = `${payload.expected_hours?.ends_at ?? defaultMatchExpectedHours.ends_at}:00`;
  const alerts = new Map<string, MatchNotification>();
  for (const day of payload.items ?? []) {
    if (day.status !== "complete" || day.analysis_date < since || day.analysis_date > today) continue;
    for (const window of day.windows ?? []) {
      if (!isOutsideMatch(window) || window.participant_count < minimumPeople) continue;
      const startTime = Date.parse(window.starts_at);
      if (!Number.isFinite(startTime) || startTime > now.getTime()) continue;
      const time = stationClock.format(startTime);
      if (time < closingTime || (time === closingTime && startTime % 1000 === 0)) continue;
      // A historical reanalysis can assign a new database ID to the same window.
      const key = `${day.analysis_date}:${startTime}`;
      alerts.set(key, { key, startTime, day, window });
    }
  }
  return Array.from(alerts.values()).sort((a, b) => b.startTime - a.startTime);
}
