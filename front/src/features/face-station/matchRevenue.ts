import type { MatchWindow } from "./types";

export const matchBillingTimeZone = "America/Mexico_City";

const billingClock = new Intl.DateTimeFormat("en-GB", {
  timeZone: matchBillingTimeZone,
  hourCycle: "h23",
  hour: "2-digit",
  minute: "2-digit",
});

export function isFeeAmount(value: unknown): value is number {
  return typeof value === "number" && Number.isFinite(value) && value >= 0 && value <= 1_000_000;
}

export function readMatchFee(config?: { match_fee_amount?: number }): number | null {
  return isFeeAmount(config?.match_fee_amount) ? config.match_fee_amount : null;
}

export function isAcademyMatchWindow(window: MatchWindow) {
  return window.category === "academy" || /academia|curso/i.test(window.tournament || "");
}

export function isCountableMatchWindow(window: MatchWindow, minimumPeople = 0) {
  if (isAcademyMatchWindow(window)) return false;
  return window.window_type === "scheduled"
    ? window.window_status === "scheduled_with_evidence" && window.max_unique_people >= minimumPeople
    : window.window_type === "unscheduled"
      && ["expected_by_hours", "outside_schedule"].includes(window.window_status)
      && window.participant_count >= minimumPeople;
}

export function isBillableMatchWindow(window: MatchWindow, minimumPeople = 0) {
  return window.window_type === "scheduled" && isCountableMatchWindow(window, minimumPeople);
}

export function countableMatchWindows(windows: MatchWindow[], minimumPeople: number) {
  const unique = new Map<string, MatchWindow>();
  for (const window of windows) {
    if (!isCountableMatchWindow(window, minimumPeople)) continue;
    // A scheduled game can come with more than one record for the same slot.
    // An unscheduled game is already a distinct detected window from the station.
    const key = window.window_type === "scheduled"
      ? `scheduled:${window.schedule_id ?? (window.scheduled_starts_at || window.starts_at)}`
      : `unscheduled:${window.id ?? window.starts_at}`;
    if (!unique.has(key)) unique.set(key, window);
  }
  return Array.from(unique.values());
}

export function billableMatchWindows(windows: MatchWindow[], minimumPeople: number) {
  return countableMatchWindows(windows, minimumPeople).filter((window) => isBillableMatchWindow(window, minimumPeople));
}

export function matchBillingMinute(value: string) {
  const time = new Date(value);
  if (Number.isNaN(time.getTime())) return null;
  const parts = billingClock.formatToParts(time);
  return Number(parts.find((part) => part.type === "hour")?.value) * 60
    + Number(parts.find((part) => part.type === "minute")?.value);
}

export function matchFeeForWindow(window: MatchWindow, fee: number, minimumPeople = 0) {
  return isBillableMatchWindow(window, minimumPeople) ? fee : null;
}

export function feeCents(fee: number) {
  return Math.round(fee * 100);
}
