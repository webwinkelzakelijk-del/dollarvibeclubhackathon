import "server-only";
import { and, eq, gt, inArray, isNull } from "drizzle-orm";
import { getDb, schema } from "@/db";
import type { User } from "@/db/schema";
import { createUser, simulateListingPayment } from "@/lib/auth";
import * as L from "@/db/schema-launches";
import * as Cm from "@/db/schema-community";
import { editLaunch, ensureDemoLaunches, nextLocalTime, scheduleLaunch } from "@/features/launches/server";
import { createPoll, vote } from "@/features/community/server/polls";
import { contribute } from "@/features/community/server/goal";
import { signGuestbook } from "@/features/community/server/guestbook";
import { liveRoomBySlug } from "@/features/community/server/util";
import { seedDemoBrandsNow } from "./brands-seed";

/**
 * DEMO SEED (demo lane) — clearly-marked, idempotent "the world feels alive" touches for the judging demo.
 * NOT part of src/db/seed.ts: an admin triggers it with POST /api/demo/seed (see docs/DEMO.md).
 *
 * Honesty rules: nothing here invents facts about the real brands. Every action is performed by our own
 * seeded accounts (admin, tommy, judge1..5, demo) through each lane's normal server functions, so the
 * data looks and behaves exactly like real usage. Tips are simulated, as everywhere in the product.
 *
 *  - `demo` member account (simulated $10 paid, agent not connected yet -> Route 1 connects it live)
 *  - DollarVibeClub launch event inside the judging window (moves the lane-G demo launch, or schedules one)
 *  - DollarVibeClub visitor poll "What should Vibe Tribe add next?" + a few votes by the demo accounts
 *  - Tribe Center community goal partly funded with simulated tips from the demo accounts
 *  - a couple of guestbook signatures by the judge/demo accounts
 *  - the FICTIONAL demo brands (./brands.ts, labelled DEMO), placed on open edges around the brief's ten (C-9)
 */

const DEMO_ACCOUNTS = ["admin", "tommy", "judge1", "judge2", "judge3", "judge4", "judge5"];
const POLL_Q = "What should Vibe Tribe add next?";
const POLL_OPTIONS = ["Live video in rooms", "A jobs & gigs board", "Team spaces for agencies", "An events calendar"];
const POLL_VOTES = [0, 2, 1, 0, 3, 0, 2]; // one vote per demo account (option index)
const GOAL_TIPS = 60; // per demo account -> 420 / 1,000 with seven accounts
const GUESTBOOK: { slug: string; user: string; message: string }[] = [
  { slug: "dollarvibeclub", user: "judge1", message: "Stopped by during the Vibe Tribe walkthrough. Great to see the district open!" },
  { slug: "dollarvibeclub", user: "tommy", message: "Signed on demo day. See you at the launch night at Tribe Center." },
  { slug: "breezedeploy", user: "judge2", message: "Visited from the guided tour. Nice room!" },
];

export type DemoSeedReport = { steps: { step: string; result: string }[] };

async function usersByName(names: string[]): Promise<Map<string, User>> {
  const db = await getDb();
  const rows = await db.select().from(schema.users).where(inArray(schema.users.username, names));
  return new Map(rows.map((u) => [u.username, u]));
}

export async function runDemoSeed(admin: User, opts: { launchAt?: Date | null; demoPassword?: string } = {}): Promise<DemoSeedReport> {
  const steps: DemoSeedReport["steps"] = [];
  const step = async (name: string, fn: () => Promise<string>) => {
    try {
      steps.push({ step: name, result: await fn() });
    } catch (e) {
      steps.push({ step: name, result: `error: ${(e as Error).message}` });
    }
  };
  const db = await getDb();

  await step("demo account", async () => {
    const [existing] = await db.select().from(schema.users).where(eq(schema.users.username, "demo")).limit(1);
    if (existing) return "exists (@demo)";
    const u = await createUser({
      username: "demo",
      email: "demo@vibetribe.test",
      displayName: "Demo",
      password: opts.demoPassword || process.env.SEED_PASSWORD || "vibetribe-demo",
      role: "member",
    });
    await simulateListingPayment(u.id);
    return "created @demo (member, simulated $10 paid, agent not connected yet)";
  });

  const users = await usersByName([...DEMO_ACCOUNTS, "demo"]);
  const actors = [...DEMO_ACCOUNTS, "demo"].map((n) => users.get(n)).filter((u): u is User => !!u);

  await step("DollarVibeClub launch", async () => {
    await ensureDemoLaunches(); // lane G's own demo launches (no-op when present)
    const dvc = await liveRoomBySlug("dollarvibeclub");
    const at = opts.launchAt ?? nextLocalTime(20, "Europe/Brussels");
    const upcoming = await db
      .select()
      .from(L.launches)
      .where(and(eq(L.launches.roomId, dvc.id), isNull(L.launches.cancelledAt), gt(L.launches.startsAt, new Date(Date.now() - 60_000))))
      .limit(1);
    if (upcoming[0] && !opts.launchAt) return `already upcoming: "${upcoming[0].title}" at ${upcoming[0].startsAt.toISOString()}`;
    const [demoLaunch] = await db.select().from(L.launches).where(eq(L.launches.id, "launch_demo_dollarvibeclub")).limit(1);
    if (demoLaunch && !demoLaunch.cancelledAt) {
      const l = await editLaunch(admin, demoLaunch.id, { startsAt: at.toISOString() });
      return `moved "${l.title}" to ${l.startsAt}`;
    }
    const l = await scheduleLaunch(
      admin,
      {
        title: "Vibe Tribe launch night",
        description: "Every business in the district opens its doors at once. Walk the map, meet the owners, and celebrate together at Tribe Center.",
        startsAt: at.toISOString(),
        durationMinutes: 120,
      },
      "dollarvibeclub",
    );
    return `scheduled "${l.title}" at ${l.startsAt}`;
  });

  await step("DollarVibeClub poll", async () => {
    const room = await liveRoomBySlug("dollarvibeclub");
    const [open] = await db
      .select()
      .from(Cm.polls)
      .where(and(eq(Cm.polls.roomId, room.id), eq(Cm.polls.status, "open")))
      .limit(1);
    let pollId = open?.id;
    let created = false;
    if (!open || open.question !== POLL_Q) {
      pollId = (await createPoll(admin, POLL_Q, POLL_OPTIONS, "dollarvibeclub")).poll.id;
      created = true;
    }
    let votes = 0;
    for (let i = 0; i < actors.length; i++) {
      try {
        await vote(room, actors[i], null, pollId!, POLL_VOTES[i % POLL_VOTES.length]);
        votes++;
      } catch {
        /* already voted */
      }
    }
    return `${created ? "created" : "exists"}; ${votes} new votes by demo accounts`;
  });

  await step("Tribe Center goal", async () => {
    const [goal] = await db.select().from(Cm.goals).where(eq(Cm.goals.status, "active")).limit(1);
    if (!goal) return "no active goal";
    const ids = actors.map((a) => a.id);
    const given = await db
      .select({ u: Cm.goalContributions.userId })
      .from(Cm.goalContributions)
      .where(and(eq(Cm.goalContributions.goalId, goal.id), inArray(Cm.goalContributions.userId, ids)));
    const done = new Set(given.map((g) => g.u));
    let n = 0;
    for (const a of actors) {
      if (done.has(a.id)) continue;
      if (goal.raised + (n + 1) * GOAL_TIPS >= goal.target) break; // keep it "partly funded" so the live finale stays possible
      try {
        await contribute(a, GOAL_TIPS);
        n++;
      } catch {
        /* wallet empty */
      }
    }
    const [now] = await db.select().from(Cm.goals).where(eq(Cm.goals.id, goal.id)).limit(1);
    return `${n} new contributions; "${now.title}" at ${now.raised}/${now.target} simulated tips`;
  });

  await step("fictional demo brands", seedDemoBrandsNow);

  await step("guestbook", async () => {
    let n = 0;
    for (const g of GUESTBOOK) {
      const u = users.get(g.user);
      if (!u) continue;
      const room = await liveRoomBySlug(g.slug).catch(() => null);
      if (!room) continue;
      const [has] = await db
        .select({ id: Cm.guestbook.id })
        .from(Cm.guestbook)
        .where(and(eq(Cm.guestbook.roomId, room.id), eq(Cm.guestbook.userId, u.id)))
        .limit(1);
      if (has) continue;
      await signGuestbook(room, u, { message: g.message, clientId: null, ipHash: "demo-seed" });
      n++;
    }
    return `${n} new signatures`;
  });

  return { steps };
}
