/**
 * F-3 DISCOVERY + RETURN LOOPS — shared DTOs (client + server). No runtime imports.
 *   #6 guided city tour · #9 follow + alerts · #10 weekly Tribe Charts
 */

export type ChartKey = "votes" | "growing" | "visited" | "newest";

export type ChartRow = {
  slug: string;
  name: string;
  category: string;
  /** brand primary colour (accent only) */
  brand: string | null;
  /** the number the board ranks by */
  value: number;
  /** what to print next to it, e.g. "+12", "+40%", "2d ago" */
  label: string;
  /** a fictional DEMO brand (not one of the brief's ten / a member room) */
  demo: boolean;
};

export type ChartBoard = {
  key: ChartKey;
  title: string;
  /** short line under the title ("votes cast in the last 7 days") */
  blurb: string;
  rows: ChartRow[];
  /** the board fell back to all-time numbers (nothing happened this week yet) */
  fallback: "all-time" | null;
};

export type ChartsDTO = {
  /** ISO time the numbers were computed (cached up to CHARTS_TTL_MS) */
  at: string;
  /** ISO start of the window (now - 7 days) */
  since: string;
  /** demo brands / demo analytics included? */
  demo: boolean;
  boards: ChartBoard[];
};

/** launch alerts the server emits on the SSE stream (persisted `events`, deduped per launch) */
export type LaunchAlertType = "launch.reminder" | "launch.live";
export type LaunchAlertPayload = { launchId: string; slug: string; roomName: string; title: string; startsAt: string };

/** one entry in the personal alert inbox (client, localStorage) */
export type AlertKind = "reminder" | "live" | "update" | "refresh" | "launch";
export type AlertItem = {
  /** dedupe key, e.g. "reminder:<launchId>" */
  key: string;
  kind: AlertKind;
  slug: string;
  name: string;
  title: string;
  body?: string;
  at: number;
  read: boolean;
};

export const REMINDER_LEAD_MS = 10 * 60_000;
/** a launch counts as "just opened" (live alert) for this long after its start */
export const LIVE_ALERT_WINDOW_MS = 15 * 60_000;
export const CHARTS_TTL_MS = 60_000;
