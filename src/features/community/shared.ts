/** Shared (client + server) constants and types for Lane J (community). */
export const GUESTBOOK_MAX = 280;
export const NAME_MAX = 40;
export const NOTE_MAX = 140;
export const THANKS_MAX = 200;
export const CHAT_MAX = 240;
export const CHAT_HISTORY = 50;
export const STARTER_COINS = 100;
export const DONATE_PRESETS = [5, 10, 25] as const;
export const DONATE_MAX = 1000;
export const POLL_OPTIONS_MIN = 2;
export const POLL_OPTIONS_MAX = 5;
export const POLL_QUESTION_MAX = 140;
export const POLL_OPTION_MAX = 60;
/** Presence heartbeat cadence (client) and how long a viewer counts as "here". */
export const PRESENCE_EVERY_MS = 10_000;
export const PRESENCE_TTL_MS = 26_000;

export type GuestbookEntry = { id: string; name: string; message: string; createdAt: string; hidden: boolean; member: boolean };

export type Goal = { id: string; title: string; target: number; raised: number; status: "active" | "reached" | "closed"; reachedAt: string | null };

export type Summary = {
  goal: Goal | null;
  guestbook: Record<string, number>;
  raised: Record<string, number>;
  polls: Record<string, boolean>;
};

export type SupporterRow = { name: string; total: number; count: number };
export type DonationRow = {
  id: string;
  name: string;
  amount: number;
  note: string | null;
  thankYou: string | null;
  thankedAt: string | null;
  createdAt: string;
};
export type SupportersData = { roomName: string; total: number; count: number; top: SupporterRow[]; recent: DonationRow[]; canThank: boolean };

export type Poll = { id: string; question: string; options: string[]; status: "open" | "closed"; createdAt: string };
export type PollData = { poll: Poll | null; counts: number[]; total: number; myVote: number | null };

export type ChatMessage = { id: string; roomSlug: string; clientId: string | null; name: string; text: string; createdAt: string };

export type Wallet = { balance: number; simulated: true; canRefill: boolean };
