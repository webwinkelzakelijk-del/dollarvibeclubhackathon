import "server-only";
import { and, desc, eq, gte, sql } from "drizzle-orm";
import { getDb, schema } from "@/db";
import * as t from "@/db/schema-community";
import type { User } from "@/db/schema";
import { HttpError } from "@/lib/auth";
import { newId } from "@/lib/crypto";
import { emitEvent } from "@/lib/events";
import { DONATE_MAX, NOTE_MAX, STARTER_COINS, THANKS_MAX, type DonationRow, type SupportersData, type Wallet } from "../shared";
import { cleanText, isModerator, maskProfanity, type RoomRef } from "./util";

type Tx = Parameters<Parameters<Awaited<ReturnType<typeof getDb>>["transaction"]>[0]>[0];
type Exec = Awaited<ReturnType<typeof getDb>> | Tx;

/** Creates the wallet with 100 simulated demo coins on first use. Idempotent. */
export async function ensureWallet(userId: string, db?: Exec): Promise<number> {
  const d = db ?? (await getDb());
  const created = await d.insert(t.wallets).values({ userId, balance: STARTER_COINS }).onConflictDoNothing().returning();
  if (created.length) {
    await d.insert(t.ledger).values({ id: newId("led"), userId, delta: STARTER_COINS, kind: "grant" });
    return STARTER_COINS;
  }
  const [w] = await d.select().from(t.wallets).where(eq(t.wallets.userId, userId)).limit(1);
  return w?.balance ?? 0;
}

export async function getWallet(user: User): Promise<Wallet> {
  const balance = await ensureWallet(user.id);
  return { balance, simulated: true, canRefill: balance < 10 };
}

/** Top up to keep the demo playable: +50 when the balance is under 10 (simulated, free). */
export async function refillWallet(user: User): Promise<Wallet> {
  const db = await getDb();
  await ensureWallet(user.id);
  return db.transaction(async (tx) => {
    const [w] = await tx
      .update(t.wallets)
      .set({ balance: sql`${t.wallets.balance} + 50`, updatedAt: new Date() })
      .where(and(eq(t.wallets.userId, user.id), sql`${t.wallets.balance} < 10`))
      .returning();
    if (!w) throw new HttpError(400, "Top-ups are only available when your balance is under 10 tips");
    await tx.insert(t.ledger).values({ id: newId("led"), userId: user.id, delta: 50, kind: "refill" });
    return { balance: w.balance, simulated: true as const, canRefill: w.balance < 10 };
  });
}

/** Atomically debit (fails with 402 if the balance is too low). */
export async function debit(tx: Tx, userId: string, amount: number, kind: t.LedgerKind, roomId: string | null, refId: string): Promise<number> {
  const [w] = await tx
    .update(t.wallets)
    .set({ balance: sql`${t.wallets.balance} - ${amount}`, updatedAt: new Date() })
    .where(and(eq(t.wallets.userId, userId), gte(t.wallets.balance, amount)))
    .returning();
  if (!w) throw new HttpError(402, "Not enough simulated tips in your balance");
  await tx.insert(t.ledger).values({ id: newId("led"), userId, delta: -amount, kind, roomId, refId });
  return w.balance;
}

export async function donate(user: User, room: RoomRef, amountIn: unknown, noteIn: unknown): Promise<{ donation: DonationRow; balance: number }> {
  const amount = typeof amountIn === "string" ? Number(amountIn) : amountIn;
  if (typeof amount !== "number" || !Number.isInteger(amount) || amount < 1 || amount > DONATE_MAX)
    throw new HttpError(400, `Amount must be a whole number of tips between 1 and ${DONATE_MAX}`);
  if (room.ownerId === user.id) throw new HttpError(400, "You can't support your own room — share it instead!");
  const note = maskProfanity(cleanText(noteIn, NOTE_MAX, "Note", { required: false })) || null;
  const db = await getDb();
  await ensureWallet(user.id);
  const id = newId("don");
  const { row, balance } = await db.transaction(async (tx) => {
    const balance = await debit(tx, user.id, amount, "donation", room.id, id);
    const [row] = await tx.insert(t.donations).values({ id, roomId: room.id, donorId: user.id, amount, note }).returning();
    return { row, balance };
  });
  const [{ total }] = await db.select({ total: sql<number>`coalesce(sum(${t.donations.amount}),0)` }).from(t.donations).where(eq(t.donations.roomId, room.id));
  const donation: DonationRow = { id: row.id, name: user.displayName, amount, note, thankYou: null, thankedAt: null, createdAt: row.createdAt.toISOString() };
  await emitEvent("community.donation", room.id, { roomSlug: room.slug, roomName: room.name, amount, donorName: user.displayName, note, donationId: id, roomTotal: Number(total) });
  return { donation, balance };
}

export async function getSupporters(room: RoomRef, viewer: User | null): Promise<SupportersData> {
  const db = await getDb();
  const top = await db
    .select({ name: schema.users.displayName, total: sql<number>`sum(${t.donations.amount})`, count: sql<number>`count(*)` })
    .from(t.donations)
    .innerJoin(schema.users, eq(schema.users.id, t.donations.donorId))
    .where(eq(t.donations.roomId, room.id))
    .groupBy(schema.users.id, schema.users.displayName)
    .orderBy(desc(sql`sum(${t.donations.amount})`))
    .limit(8);
  const recent = await db
    .select({ d: t.donations, name: schema.users.displayName })
    .from(t.donations)
    .innerJoin(schema.users, eq(schema.users.id, t.donations.donorId))
    .where(eq(t.donations.roomId, room.id))
    .orderBy(desc(t.donations.createdAt))
    .limit(30);
  const [{ total, count }] = await db
    .select({ total: sql<number>`coalesce(sum(${t.donations.amount}),0)`, count: sql<number>`count(*)` })
    .from(t.donations)
    .where(eq(t.donations.roomId, room.id));
  return {
    roomName: room.name,
    total: Number(total),
    count: Number(count),
    top: top.map((r) => ({ name: r.name, total: Number(r.total), count: Number(r.count) })),
    recent: recent.map(({ d, name }) => ({
      id: d.id,
      name,
      amount: d.amount,
      note: d.note,
      thankYou: d.thankYou,
      thankedAt: d.thankedAt?.toISOString() ?? null,
      createdAt: d.createdAt.toISOString(),
    })),
    canThank: isModerator(viewer, room),
  };
}

/** Room owner (or an admin, on the room's behalf) replies a thank-you; the donor gets a notification. */
export async function thankDonation(user: User, donationId: string, messageIn: unknown): Promise<DonationRow> {
  const db = await getDb();
  const [d] = await db.select().from(t.donations).where(eq(t.donations.id, donationId)).limit(1);
  if (!d) throw new HttpError(404, "Donation not found");
  const [room] = await db
    .select({ room: schema.rooms, profile: schema.roomVersions.profile })
    .from(schema.rooms)
    .innerJoin(schema.roomVersions, eq(schema.roomVersions.id, schema.rooms.approvedVersionId))
    .where(eq(schema.rooms.id, d.roomId))
    .limit(1);
  if (!room) throw new HttpError(404, "Room not found");
  const ref: RoomRef = { id: room.room.id, slug: room.room.slug, ownerId: room.room.ownerId, name: room.profile.name, ownerName: room.profile.ownerName };
  if (!isModerator(user, ref)) throw new HttpError(403, "Only the room owner can thank supporters");
  const message = maskProfanity(cleanText(messageIn, THANKS_MAX, "Thank-you"));
  const [row] = await db.update(t.donations).set({ thankYou: message, thankedAt: new Date() }).where(eq(t.donations.id, d.id)).returning();
  const [donor] = await db.select({ name: schema.users.displayName }).from(schema.users).where(eq(schema.users.id, d.donorId)).limit(1);
  if (!d.thankYou)
    await db.insert(t.notifications).values({
    id: newId("ntf"),
    userId: d.donorId,
    kind: "thank_you",
    payload: { donationId: d.id, roomSlug: ref.slug, roomName: ref.name, ownerName: ref.ownerName, amount: d.amount, message },
  });
  await emitEvent("community.thanked", ref.id, { roomSlug: ref.slug, roomName: ref.name, donationId: d.id, donorId: d.donorId, message, ownerName: ref.ownerName });
  return {
    id: row.id,
    name: donor?.name ?? "Supporter",
    amount: row.amount,
    note: row.note,
    thankYou: row.thankYou,
    thankedAt: row.thankedAt?.toISOString() ?? null,
    createdAt: row.createdAt.toISOString(),
  };
}

export type MyDonation = DonationRow & { roomSlug: string; roomName: string };

export async function myHistory(user: User) {
  const db = await getDb();
  const balance = await ensureWallet(user.id);
  const given = await db
    .select({ d: t.donations, slug: schema.rooms.slug, profile: schema.roomVersions.profile })
    .from(t.donations)
    .innerJoin(schema.rooms, eq(schema.rooms.id, t.donations.roomId))
    .leftJoin(schema.roomVersions, eq(schema.roomVersions.id, schema.rooms.approvedVersionId))
    .where(eq(t.donations.donorId, user.id))
    .orderBy(desc(t.donations.createdAt))
    .limit(100);
  const goalRows = await db
    .select({ c: t.goalContributions, title: t.goals.title })
    .from(t.goalContributions)
    .innerJoin(t.goals, eq(t.goals.id, t.goalContributions.goalId))
    .where(eq(t.goalContributions.userId, user.id))
    .orderBy(desc(t.goalContributions.createdAt))
    .limit(50);
  const [ownRoom] = await db.select().from(schema.rooms).where(eq(schema.rooms.ownerId, user.id)).limit(1);
  const received = ownRoom
    ? await db
        .select({ d: t.donations, name: schema.users.displayName })
        .from(t.donations)
        .innerJoin(schema.users, eq(schema.users.id, t.donations.donorId))
        .where(eq(t.donations.roomId, ownRoom.id))
        .orderBy(desc(t.donations.createdAt))
        .limit(100)
    : [];
  const notes = await db.select().from(t.notifications).where(eq(t.notifications.userId, user.id)).orderBy(desc(t.notifications.createdAt)).limit(30);
  const unread = notes.filter((n) => !n.readAt).map((n) => n.id);
  if (unread.length) await db.update(t.notifications).set({ readAt: new Date() }).where(and(eq(t.notifications.userId, user.id), sql`${t.notifications.readAt} is null`));
  const ledger = await db.select().from(t.ledger).where(eq(t.ledger.userId, user.id)).orderBy(desc(t.ledger.createdAt)).limit(100);
  return {
    balance,
    given: given.map(({ d, slug, profile }) => ({
      id: d.id,
      roomSlug: slug,
      roomName: profile?.name ?? slug,
      name: user.displayName,
      amount: d.amount,
      note: d.note,
      thankYou: d.thankYou,
      thankedAt: d.thankedAt?.toISOString() ?? null,
      createdAt: d.createdAt.toISOString(),
    })) satisfies MyDonation[],
    goal: goalRows.map(({ c, title }) => ({ id: c.id, title, amount: c.amount, createdAt: c.createdAt.toISOString() })),
    received: received.map(({ d, name }) => ({
      id: d.id,
      name,
      amount: d.amount,
      note: d.note,
      thankYou: d.thankYou,
      thankedAt: d.thankedAt?.toISOString() ?? null,
      createdAt: d.createdAt.toISOString(),
    })) satisfies DonationRow[],
    ownRoomSlug: ownRoom?.slug ?? null,
    notifications: notes.map((n) => ({ id: n.id, kind: n.kind, payload: n.payload, unread: unread.includes(n.id), createdAt: n.createdAt.toISOString() })),
    ledger: ledger.map((l) => ({ id: l.id, delta: l.delta, kind: l.kind, createdAt: l.createdAt.toISOString() })),
  };
}

export async function unreadThanks(userId: string): Promise<number> {
  const db = await getDb();
  const [{ n }] = await db
    .select({ n: sql<number>`count(*)` })
    .from(t.notifications)
    .where(and(eq(t.notifications.userId, userId), sql`${t.notifications.readAt} is null`));
  return Number(n);
}
