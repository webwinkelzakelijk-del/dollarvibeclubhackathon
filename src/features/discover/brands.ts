/**
 * The brief's ten brands (src/db/seed-data.ts) + the guided tour's caption copy for them.
 * Honesty rule (same as the seed): only facts from the brief / their seed profiles, nothing invented.
 * Client-safe (no imports).
 */
export const BRIEF_ORDER = [
  "dollarvibeclub",
  "tommyyipxyz",
  "breezedeploy",
  "colateral",
  "hey-quad",
  "novafront",
  "yiplabs",
  "vital",
  "b2g-pomodoro",
  "vestige",
] as const;

export const BRIEF_SLUGS: ReadonlySet<string> = new Set(BRIEF_ORDER);

/** "why visit" line per brand (what they do = the profile tagline) */
export const TOUR_WHY: Record<string, string> = {
  dollarvibeclub: "The home square of the Vibe Club community: builders meet here, share launches and run buildathons like this one.",
  tommyyipxyz: "Watch a build go from first prompt to working app on a channel with 305K subscribers, fixes included.",
  breezedeploy: "Ask your agent to ship it: a web app built and deployed straight from a chat command.",
  colateral: "A shared canvas for AI-built tools by Nic Vandewetering: 10 licences sold so far, CA$139 one-time.",
  "hey-quad": "Call a business line where an AI receptionist answers, routes and takes the message.",
  novafront: "Freelancers get a portfolio site that also takes bookings: the work and the calendar in one place.",
  yiplabs: "Hunter designs and builds custom WordPress websites for businesses.",
  vital: "Workouts, meals and water tracked side by side: one app for the whole routine.",
  "b2g-pomodoro": "A focus timer that drops you into painted scenery while you work.",
  vestige: "History and mythology turned into stories you can read or listen to.",
};
