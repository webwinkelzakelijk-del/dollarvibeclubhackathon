import "server-only";
import { and, desc, eq, sql } from "drizzle-orm";
import { getDb, schema } from "@/db";
import * as t from "@/db/schema-community";
import type { User } from "@/db/schema";
import { HttpError } from "@/lib/auth";
import { newId } from "@/lib/crypto";
import { emitEvent } from "@/lib/events";
import type { Goal } from "../shared";
import { cleanText } from "./util";
import { debit, ensureWallet } from "./coins";

function toGoal(g: typeof t.goals.$inferSelect): Goal {
  return { id: g.id, title: g.title, target: g.target, raised: g.raised, status: g.status, reachedAt: g.reachedAt?.toISOString() ?? null };
}

/** The active goal, or else the most recently reached one (so the world can keep celebrating it). */
export async function currentGoal(): Promise<Goal | null> {
  const db = await getDb();
  const [active] = await db.select().from(t.goals).where(eq(t.goals.status, "active")).limit(1);
  if (active) return toGoal(active);
  const [last] = await db.select().from(t.goals).where(eq(t.goals.status, "reached")).orderBy(desc(t.goals.reachedAt)).limit(1);
  return last ? toGoal(last) : null;
}

export async function topContributors(goalId: string) {
  const db = await getDb();
  const users = schema.users;
  const rows = await db
    .select({ name: users.displayName, total: sql<number>`sum(${t.goalContributions.amount})` })
    .from(t.goalContributions)
    .innerJoin(users, eq(users.id, t.goalContributions.userId))
    .where(eq(t.goalContributions.goalId, goalId))
    .groupBy(users.id, users.displayName)
    .orderBy(desc(sql`sum(${t.goalContributions.amount})`))
    .limit(5);
  return rows.map((r) => ({ name: r.name, total: Number(r.total) }));
}

/** Admin: start a new goal (closes any active one). */
export async function createGoal(admin: User, titleIn: unknown, targetIn: unknown): Promise<Goal> {
  if (admin.role !== "admin") throw new HttpError(403, "Admin only");
  const title = cleanText(titleIn, 80, "Title");
  const target = typeof targetIn === "string" ? Number(targetIn) : targetIn;
  if (typeof target !== "number" || !Number.isInteger(target) || target < 10 || target > 1_000_000) throw new HttpError(400, "Target must be 10–1,000,000 coins");
  const db = await getDb();
  const g = await db.transaction(async (tx) => {
    await tx.update(t.goals).set({ status: "closed" }).where(eq(t.goals.status, "active"));
    const [g] = await tx.insert(t.goals).values({ id: newId("goal"), title, target, createdBy: admin.id }).returning();
    return g;
  });
  const goal = toGoal(g);
  await emitEvent("community.goal_created", null, { goal });
  return goal;
}

export async function contribute(user: User, amountIn: unknown): Promise<{ goal: Goal; balance: number; reached: boolean }> {
  const amountReq = typeof amountIn === "string" ? Number(amountIn) : amountIn;
  if (typeof amountReq !== "number" || !Number.isInteger(amountReq) || amountReq < 1 || amountReq > 1000) throw new HttpError(400, "Amount must be 1–1000 coins");
  const db = await getDb();
  await ensureWallet(user.id);
  const id = newId("gc");
  const res = await db.transaction(async (tx) => {
    const [g] = await tx.select().from(t.goals).where(eq(t.goals.status, "active")).limit(1);
    if (!g) throw new HttpError(409, "There's no active community goal right now");
    const amount = Math.min(amountReq, Math.max(1, g.target - g.raised));
    const balance = await debit(tx, user.id, amount, "goal", null, id);
    await tx.insert(t.goalContributions).values({ id, goalId: g.id, userId: user.id, amount });
    const [upd] = await tx
      .update(t.goals)
      .set({ raised: sql`${t.goals.raised} + ${amount}` })
      .where(eq(t.goals.id, g.id))
      .returning();
    // Exactly one contribution flips the goal to "reached" (conditional update).
    const [reached] = await tx
      .update(t.goals)
      .set({ status: "reached", reachedAt: new Date() })
      .where(and(eq(t.goals.id, g.id), eq(t.goals.status, "active"), sql`${t.goals.raised} >= ${t.goals.target}`))
      .returning();
    return { goal: toGoal(reached ?? upd), balance, reached: !!reached, amount };
  });
  await emitEvent("community.goal_progress", null, { goal: res.goal, amount: res.amount, name: user.displayName });
  if (res.reached) await emitEvent("community.goal_reached", null, { goal: res.goal, finisher: user.displayName });
  return { goal: res.goal, balance: res.balance, reached: res.reached };
}
