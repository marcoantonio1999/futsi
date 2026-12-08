import { isAcademyMatchWindow, matchBillingMinute, matchBillingTimeZone } from "./matchRevenue";
import type { MatchAnalysisDay, MatchExpectedHours, MatchWindow } from "./types";

export const defaultMatchExpectedHours: MatchExpectedHours = {
  starts_at: "07:00", ends_at: "19:00", time_zone: matchBillingTimeZone,
};

export const ignoredMatchLabel = "Partido a ignorar";
export const ignoredMatchGroupLabel = "Partidos a ignorar";
export const ignoredMatchAppearance = "border-dashed border-zinc-600 bg-zinc-100 text-zinc-900";

export const isOutsideMatch = (window: MatchWindow) => !isAcademyMatchWindow(window) && window.window_type === "unscheduled" && window.window_status === "outside_schedule";
export const isExpectedByHours = (window: MatchWindow) => !isAcademyMatchWindow(window) && window.window_type === "unscheduled" && window.window_status === "expected_by_hours";

function clockMinute(value: string) {
  const [hours, minutes] = value.split(":").map(Number);
  return hours * 60 + minutes;
}

export function classifyMatchDays(days: MatchAnalysisDay[], hours = defaultMatchExpectedHours) {
  const start = clockMinute(hours.starts_at);
  const end = clockMinute(hours.ends_at);
  return days.map((day) => ({
    ...day,
    windows: (day.windows || []).map((window): MatchWindow => {
      if (!isOutsideMatch(window) && !isExpectedByHours(window)) return window;
      const minute = matchBillingMinute(window.starts_at);
      const expected = minute !== null && (start < end ? minute >= start && minute < end : minute >= start || minute < end);
      return { ...window, window_status: expected ? "expected_by_hours" : "outside_schedule" };
    }),
  }));
}
