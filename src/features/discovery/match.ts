/**
 * Lane H — neighbour matchmaking. PURE: no DB, no network; safe on server and client.
 *
 *  score(a, b) = TF-IDF cosine over tagline/story/audience/problem/headline/featured work
 *              + same category bonus
 *              + complementary-pair bonus ("builds websites" <-> "needs a portfolio")
 *              + small same-region / same-country bonus
 *
 * Every room keeps its top 3 matches with a templated "why you two should meet" intro.
 * (src/features/discovery/server.ts may replace intros/ranking with Claude-written ones.)
 */
import type { LiveRoom } from "@/lib/rooms";

export type MatchReason =
  | { kind: "complement"; rule: string; offer: string; need: string }
  | { kind: "category"; category: string }
  | { kind: "keywords"; words: string[] }
  | { kind: "place"; place: string };

export type PairScore = {
  a: string; // slug
  b: string; // slug
  score: number;
  reasons: MatchReason[];
  intro: string;
};

export type Match = {
  slug: string;
  score: number;
  intro: string;
  reasons: string[];
  source: "template" | "claude";
};

export type MatchGraph = Record<string, Match[]>;

/* ----------------------------------- text ----------------------------------- */

const STOP = new Set(
  `a an the and or but of to in on for with without by from at as is are was were be been being it its this that these those you your yours we our ours they their them i me my he she his her
  so than then there here into onto over under up down out off just also very more most much many any some each every all both few one two three can could will would should may might
  do does did done have has had not no yes get got make makes made like who what which when where why how about after before while within across per via own own's let lets
  thing things way ways new use uses used using people app apps tool tools business businesses build builds built building help helps one's 'll 're 's`.split(/\s+/),
);

/** Tiny stemmer: good enough to fold plurals and -ing/-ed. */
function stem(w: string): string {
  if (w.length > 5 && w.endsWith("ies")) return w.slice(0, -3) + "y";
  if (w.length > 5 && w.endsWith("ing")) return w.slice(0, -3);
  if (w.length > 4 && w.endsWith("ed")) return w.slice(0, -2);
  if (w.length > 3 && w.endsWith("s") && !w.endsWith("ss")) return w.slice(0, -1);
  return w;
}

export function tokens(text: string): string[] {
  return (text.toLowerCase().normalize("NFKD").replace(/[̀-ͯ]/g, "").match(/[a-z0-9][a-z0-9'-]*/g) ?? [])
    .map((w) => w.replace(/^'+|'+$/g, ""))
    .filter((w) => w.length > 2 && !STOP.has(w))
    .map(stem);
}

export function roomText(r: LiveRoom): string {
  const p = r.profile;
  return [
    p.name,
    p.tagline,
    p.tagline, // tagline counts double: it's the sharpest signal
    p.headline ?? "",
    p.category,
    p.story,
    p.audience ?? "",
    p.problem ?? "",
    ...(p.featuredWork ?? []).map((f) => `${f.title} ${f.description}`),
  ].join(" ");
}

/* --------------------------- complementary pairs ---------------------------- */

type Rule = {
  id: string;
  /** matched against the offer side's CORE text (name, category, tagline, headline) */
  offer: RegExp;
  /** matched against the other side's FULL text */
  need: RegExp;
  /** offer-side room o, need-side room n; a few variants, picked deterministically per pair */
  lines: ((o: LiveRoom, n: LiveRoom) => string)[];
  /** short reason label */
  label: string;
};

const nm = (r: LiveRoom) => r.profile.name;
/** Lower-case the first letter of a sentence unless the first word looks like a proper noun ("YouTube", "CoLateral"). */
export const lc = (s: string, keep: string[] = []) => {
  const t = s.trim().replace(/\.$/, "");
  const first = t.split(/\s/)[0] ?? "";
  const proper = keep.some((k) => k.split(/\s/)[0]?.toLowerCase() === first.toLowerCase());
  return !proper && /^[A-Z][a-z'’-]*$/.test(first) ? t[0].toLowerCase() + t.slice(1) : t;
};
const tag = (r: LiveRoom) => lc(r.profile.tagline, [r.profile.ownerName, r.profile.name]);

const RULES: Rule[] = [
  {
    id: "web",
    label: "Builds websites ↔ needs a home online",
    offer: /\b(web ?design\w*|websites?|wordpress|portfolio sites?|landing pages?|web agency|site builder)\b/g,
    need: /\b(freelancers?|creators?|portfolio|bookings?|launch\w*|shop|store|brand|clients?|audience|channel|community|app)\b/g,
    lines: [
      (o, n) => `${nm(o)} builds websites, and ${nm(n)} (${tag(n)}) deserves a home on the web that does it justice.`,
      (o, n) => `${nm(n)} has the story; ${nm(o)} knows how to turn a story into a website that converts. An easy first coffee.`,
    ],
  },
  {
    id: "deploy",
    label: "Ships apps ↔ builds apps",
    offer: /\b(deploy\w*|hosting|ship it|developer tools?|devops|infrastructure)\b/g,
    need: /\b(apps?|web app|tools?|ai-built|canvas|software|saas|timer|trackw*|vibe ?cod\w*|prototype)\b/g,
    lines: [
      (o, n) => `${nm(n)} builds things people use, and ${nm(o)} gets them live from a chat command. Builder, meet launchpad.`,
      (o, n) => `Every app ${nm(n)} dreams up needs somewhere to live. ${nm(o)} turns "ship it" into one sentence to an agent.`,
    ],
  },
  {
    id: "audience",
    label: "Has an audience ↔ has something to show",
    offer: /\b(youtube|channel|creators?|podcast|newsletter|subscribers|viewers|community|square)\b/g,
    need: /\b(apps?|tools?|launch\w*|product|timer|trackw*|platform|stories|canvas|phones?|workouts?)\b/g,
    lines: [
      (o, n) => `${nm(o)} has people watching, and ${nm(n)} has something worth showing them. A demo or a collab waiting to happen.`,
      (o, n) => `${nm(n)} (${tag(n)}) would make a great story for ${nm(o)}'s audience, and the audience would make a great first wave of users.`,
    ],
  },
  {
    id: "phone",
    label: "Answers the phone ↔ talks to customers",
    offer: /\b(phones?|receptionist|calls?|telephony|voicemail)\b/g,
    need: /\b(bookings?|appointments?|clients?|customers?|freelancers?|small business\w*|agency|studio|businesses)\b/g,
    lines: [
      (o, n) => `${nm(n)} talks to customers all day; ${nm(o)}'s AI receptionist could pick up when nobody else can.`,
      (o, n) => `Missed calls are missed clients. ${nm(o)} answers the phone so ${nm(n)} can keep doing the actual work.`,
    ],
  },
  {
    id: "focus",
    label: "Focus ↔ deep work",
    offer: /\b(focus|pomodoro|productiv\w*|deep work|routine)\b/g,
    need: /\b(build\w*|creators?|freelancers?|study|learn\w*|writ\w*|stories|read|developers?|code|coding|canvas)\b/g,
    lines: [
      (o, n) => `${nm(n)} runs on long stretches of focus, and ${nm(o)} is built for exactly that. Swap tips on keeping the streak alive.`,
      (o, n) => `${nm(o)} keeps people in the zone; ${nm(n)} gives them something worth being in the zone for.`,
    ],
  },
  {
    id: "learn",
    label: "Stories ↔ storytellers",
    offer: /\b(history|myth\w*|stories|learn\w*|education|course|teach\w*)\b/g,
    need: /\b(youtube|channel|creators?|podcast|audio|community|video|watch)\b/g,
    lines: [
      (o, n) => `${nm(o)} knows how to tell a story; ${nm(n)} knows how to get it in front of people. Worth a coffee.`,
      (o, n) => `${nm(o)} turns knowledge into stories and ${nm(n)} turns stories into an audience. That's a series in the making.`,
    ],
  },
  {
    id: "health",
    label: "Body ↔ mind",
    offer: /\b(fitness|workouts?|health|nutrition|gym|wellness)\b/g,
    need: /\b(focus|productiv\w*|routine|habit|pomodoro|timer|desk)\b/g,
    lines: [
      (o, n) => `${nm(o)} looks after the body and ${nm(n)} looks after the hours. Together that's the whole routine.`,
      (o, n) => `Same users, different half of the day: ${nm(n)} for the deep work, ${nm(o)} for everything after. Cross-promo writes itself.`,
    ],
  },
  {
    id: "ai",
    label: "AI tools ↔ real work to hand over",
    offer: /\b(ai tools?|ai-built|ai receptionist|agents?|llm|automation)\b/g,
    need: /\b(freelancers?|small business\w*|websites?|wordpress|agency|clients?|bookings?|businesses)\b/g,
    lines: [
      (o, n) => `${nm(o)} makes AI do real work, and ${nm(n)} (${tag(n)}) has plenty of real work worth handing over.`,
      (o, n) => `${nm(n)} could win back hours every week with what ${nm(o)} is building. Start with one boring task.`,
    ],
  },
  {
    id: "community",
    label: "Community ↔ builders",
    offer: /\b(community|club|square|buildathon\w*|meetups?|members)\b/g,
    need: /\b(builders?|build\w*|launch\w*|apps?|tools?|creators?|deploy\w*|ship)\b/g,
    lines: [
      (o, n) => `${nm(o)} is where builders gather, and ${nm(n)} is exactly the kind of builder the square is for.`,
      (o, n) => `${nm(n)} should be on stage at the next ${nm(o)} meetup. Builders like this make a community worth joining.`,
    ],
  },
];

const hits = (re: RegExp, text: string) => new Set(text.match(re) ?? []).size;

function complement(
  a: LiveRoom,
  b: LiveRoom,
  coreA: string,
  coreB: string,
  fullA: string,
  fullB: string,
): { rule: Rule; offer: LiveRoom; need: LiveRoom; strength: number } | null {
  let best: { rule: Rule; offer: LiveRoom; need: LiveRoom; strength: number } | null = null;
  const consider = (rule: Rule, o: LiveRoom, n: LiveRoom, coreO: string, coreN: string, fullN: string) => {
    const oh = hits(rule.offer, coreO);
    if (!oh || hits(rule.offer, coreN)) return; // two web designers are peers, not a complement
    // The need must show up in what the other side IS (core/audience/problem); the story only adds weight.
    const nc = hits(rule.need, coreN);
    if (!nc) return;
    const nh = hits(rule.need, fullN);
    const strength = 0.2 + 0.05 * Math.min(oh, 3) + 0.04 * Math.min(nc, 3) + 0.015 * Math.min(nh, 4);
    if (!best || strength > best.strength) best = { rule, offer: o, need: n, strength };
  };
  for (const rule of RULES) {
    consider(rule, a, b, coreA, coreB, fullB);
    consider(rule, b, a, coreB, coreA, fullA);
  }
  return best;
}

/* ---------------------------------- scoring ---------------------------------- */

function tfidf(docs: string[][]): Map<string, number>[] {
  const df = new Map<string, number>();
  for (const d of docs) for (const w of new Set(d)) df.set(w, (df.get(w) ?? 0) + 1);
  const n = docs.length;
  return docs.map((d) => {
    const tf = new Map<string, number>();
    for (const w of d) tf.set(w, (tf.get(w) ?? 0) + 1);
    const v = new Map<string, number>();
    let norm = 0;
    for (const [w, c] of tf) {
      const idf = Math.log(1 + n / (df.get(w) ?? 1));
      const x = (1 + Math.log(c)) * idf;
      v.set(w, x);
      norm += x * x;
    }
    norm = Math.sqrt(norm) || 1;
    for (const [w, x] of v) v.set(w, x / norm);
    return v;
  });
}

function cosine(a: Map<string, number>, b: Map<string, number>): { sim: number; shared: [string, number][] } {
  let sim = 0;
  const shared: [string, number][] = [];
  const [s, l] = a.size < b.size ? [a, b] : [b, a];
  for (const [w, x] of s) {
    const y = l.get(w);
    if (y) {
      sim += x * y;
      shared.push([w, x * y]);
    }
  }
  shared.sort((p, q) => q[1] - p[1]);
  return { sim, shared };
}

const norm = (s: string | undefined) => (s ?? "").trim().toLowerCase();

/** Score every pair of live rooms. O(n^2) with tiny vectors — fine for hundreds of rooms. */
export function scorePairs(rooms: LiveRoom[]): PairScore[] {
  const texts = rooms.map((r) => roomText(r).toLowerCase());
  const cores = rooms.map((r) => [r.profile.name, r.profile.category, r.profile.tagline, r.profile.headline ?? "", r.profile.audience ?? "", r.profile.problem ?? ""].join(" ").toLowerCase());
  const nameTokens = rooms.map((r) => new Set(tokens(r.profile.name)));
  const vecs = tfidf(rooms.map((r, i) => tokens(texts[i]).filter((w) => !nameTokens[i].has(w))));
  const out: PairScore[] = [];
  for (let i = 0; i < rooms.length; i++)
    for (let j = i + 1; j < rooms.length; j++) {
      const a = rooms[i];
      const b = rooms[j];
      const reasons: MatchReason[] = [];
      const { sim, shared } = cosine(vecs[i], vecs[j]);
      let score = 0.9 * sim;
      const comp = complement(a, b, cores[i], cores[j], texts[i], texts[j]);
      if (comp) {
        score += comp.strength;
        reasons.push({ kind: "complement", rule: comp.rule.id, offer: comp.offer.slug, need: comp.need.slug });
      }
      if (norm(a.profile.category) && norm(a.profile.category) === norm(b.profile.category)) {
        score += 0.26;
        reasons.push({ kind: "category", category: a.profile.category });
      }
      const words = shared
        .map(([w]) => w)
        .filter((w) => w.length > 3)
        .slice(0, 3);
      if (words.length && sim > 0.05) reasons.push({ kind: "keywords", words });
      if (a.profile.region && norm(a.profile.region) === norm(b.profile.region)) {
        score += 0.06;
        reasons.push({ kind: "place", place: a.profile.region! });
      } else if (norm(a.profile.country) === norm(b.profile.country)) {
        score += 0.02;
        reasons.push({ kind: "place", place: a.profile.country });
      }
      out.push({ a: a.slug, b: b.slug, score: Math.round(score * 1000) / 1000, reasons, intro: "" });
    }
  const bySlug = new Map(rooms.map((r) => [r.slug, r]));
  for (const p of out) p.intro = templateIntro(bySlug.get(p.a)!, bySlug.get(p.b)!, p.reasons);
  return out;
}

/* ----------------------------------- intros ---------------------------------- */

function hash(s: string): number {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619);
  return h >>> 0;
}

export function reasonLabel(r: MatchReason): string {
  switch (r.kind) {
    case "complement":
      return RULES.find((x) => x.id === r.rule)?.label ?? "Complementary";
    case "category":
      return `Both in ${r.category}`;
    case "keywords":
      return `Shared: ${r.words.join(", ")}`;
    case "place":
      return `Both in ${r.place}`;
  }
}

/** One warm sentence (two at most) on why these two should meet. Deterministic per pair. */
export function templateIntro(a: LiveRoom, b: LiveRoom, reasons: MatchReason[]): string {
  const comp = reasons.find((r) => r.kind === "complement") as Extract<MatchReason, { kind: "complement" }> | undefined;
  const cat = reasons.find((r) => r.kind === "category") as Extract<MatchReason, { kind: "category" }> | undefined;
  const kw = reasons.find((r) => r.kind === "keywords") as Extract<MatchReason, { kind: "keywords" }> | undefined;
  const place = reasons.find((r) => r.kind === "place") as Extract<MatchReason, { kind: "place" }> | undefined;
  const v = hash(a.slug + "|" + b.slug);
  if (comp) {
    const rule = RULES.find((x) => x.id === comp.rule)!;
    const [o, n] = comp.offer === a.slug ? [a, b] : [b, a];
    return rule.lines[v % rule.lines.length](o, n);
  }
  if (cat) {
    const lines = [
      `${nm(a)} and ${nm(b)} both work in ${cat.category.toLowerCase()} from different angles: compare notes, trade the hard-won tricks, maybe share an audience.`,
      `Two ${cat.category.toLowerCase()} builders, two different takes. ${nm(a)} and ${nm(b)} could save each other months.`,
      `Same field, different playbooks. ${nm(a)} and ${nm(b)} should swap what's working in ${cat.category.toLowerCase()}.`,
    ];
    return lines[v % lines.length];
  }
  if (kw && kw.words.length) {
    const w = kw.words.slice(0, 2).join(" and ");
    return `${nm(a)} and ${nm(b)} keep circling the same idea, ${w}, from opposite ends. Put them in a room and see what clicks.`;
  }
  if (place) {
    return `Neighbours in ${place.place} who've never met: ${nm(a)} (${tag(a)}) and ${nm(b)} (${tag(b)}).`;
  }
  return `${nm(a)} and ${nm(b)} have almost nothing in common, which is exactly why they should talk. Fresh eyes are rare.`;
}

/* ------------------------------- top-3 per room ------------------------------ */

export function buildGraph(rooms: LiveRoom[], pairs: PairScore[] = scorePairs(rooms), k = 3): MatchGraph {
  const graph: MatchGraph = {};
  for (const r of rooms) graph[r.slug] = [];
  const all = new Map<string, { slug: string; p: PairScore }[]>();
  for (const p of pairs) {
    (all.get(p.a) ?? all.set(p.a, []).get(p.a)!).push({ slug: p.b, p });
    (all.get(p.b) ?? all.set(p.b, []).get(p.b)!).push({ slug: p.a, p });
  }
  for (const r of rooms) {
    const cands = (all.get(r.slug) ?? []).sort((x, y) => y.p.score - x.p.score || x.slug.localeCompare(y.slug));
    // Diversity: don't fill all three slots with the same kind of reason.
    const list: typeof cands = [];
    const ruleOf = (p: PairScore) => (p.reasons.find((x) => x.kind === "complement") as { rule?: string } | undefined)?.rule ?? p.reasons[0]?.kind ?? "none";
    while (list.length < k && list.length < cands.length) {
      let best = -1;
      let bestEff = -Infinity;
      cands.forEach((c, idx) => {
        if (list.includes(c)) return;
        const dup = list.filter((x) => ruleOf(x.p) === ruleOf(c.p)).length;
        const eff = c.p.score - 0.09 * dup;
        if (eff > bestEff) {
          bestEff = eff;
          best = idx;
        }
      });
      list.push(cands[best]);
    }
    graph[r.slug] = list.map(({ slug, p }) => ({
      slug,
      score: p.score,
      intro: p.intro,
      reasons: p.reasons.map(reasonLabel),
      source: "template" as const,
    }));
  }
  return graph;
}

/** Unique undirected edges of a graph, strongest first. */
export function graphEdges(graph: MatchGraph): { a: string; b: string; score: number; intro: string }[] {
  const seen = new Map<string, { a: string; b: string; score: number; intro: string }>();
  for (const [a, list] of Object.entries(graph))
    for (const m of list) {
      const key = a < m.slug ? `${a}|${m.slug}` : `${m.slug}|${a}`;
      const prev = seen.get(key);
      if (!prev || prev.score < m.score) seen.set(key, { a, b: m.slug, score: m.score, intro: m.intro });
    }
  return [...seen.values()].sort((x, y) => y.score - x.score);
}

/* ------------------------------------ tour ----------------------------------- */

export type TourStop = { slug: string; title: string; text: string; nextReason?: string };
export type TourScript = { title: string; stops: TourStop[]; source: "template" | "claude"; sig: string };

/**
 * A matchmaking chain: start near the plaza, then always walk to the strongest
 * not-yet-visited match, so every step literally introduces two neighbours.
 */
export function tourChain(rooms: LiveRoom[], pairs: PairScore[], maxStops = 8): { slugs: string[]; links: (PairScore | null)[] } {
  if (!rooms.length) return { slugs: [], links: [] };
  const score = new Map<string, PairScore>();
  for (const p of pairs) {
    score.set(`${p.a}|${p.b}`, p);
    score.set(`${p.b}|${p.a}`, p);
  }
  const degree = new Map<string, number>();
  for (const p of pairs) {
    degree.set(p.a, (degree.get(p.a) ?? 0) + p.score);
    degree.set(p.b, (degree.get(p.b) ?? 0) + p.score);
  }
  const dist = (r: LiveRoom) => Math.hypot(r.x - 0.5, r.y - 0.5);
  const start = [...rooms].sort((a, b) => dist(a) - dist(b) - ((degree.get(a.slug) ?? 0) - (degree.get(b.slug) ?? 0)) * 0.5)[0];
  const slugs = [start.slug];
  const links: (PairScore | null)[] = [];
  const left = new Set(rooms.map((r) => r.slug));
  left.delete(start.slug);
  while (slugs.length < Math.min(maxStops, rooms.length)) {
    const cur = slugs[slugs.length - 1];
    let best: string | null = null;
    let bestScore = -1;
    for (const s of left) {
      const sc = score.get(`${cur}|${s}`)?.score ?? 0;
      if (sc > bestScore || (sc === bestScore && best && s < best)) {
        best = s;
        bestScore = sc;
      }
    }
    if (!best) break;
    links.push(score.get(`${cur}|${best}`) ?? null);
    slugs.push(best);
    left.delete(best);
  }
  return { slugs, links };
}

function firstSentence(s: string): string {
  const m = s.match(/^.*?[.!?](\s|$)/);
  return (m ? m[0] : s).trim();
}

export function templateTour(rooms: LiveRoom[], pairs: PairScore[], sig: string, maxStops = 8): TourScript {
  const bySlug = new Map(rooms.map((r) => [r.slug, r]));
  const { slugs, links } = tourChain(rooms, pairs, maxStops);
  const stops: TourStop[] = slugs.map((slug, i) => {
    const r = bySlug.get(slug)!;
    const p = r.profile;
    const where = [p.region, p.country].filter(Boolean).join(", ");
    const who = p.ownerName && norm(p.ownerName) !== norm(p.name) ? `, run by ${p.ownerName}` : "";
    const opener = i === 0 ? `Welcome to the Tribe Center neighbourhood. First stop: ${p.name}${who}, from ${where}.` : `Here's ${p.name}${who}, from ${where}.`;
    const story = firstSentence(p.story);
    const ta = new Set(tokens(p.tagline));
    const ts = tokens(story);
    const overlap = ts.filter((w) => ta.has(w)).length / Math.max(1, Math.min(ta.size, ts.length));
    const body = overlap > 0.5 ? story : `${p.tagline.replace(/\.?$/, ".")} ${story}`;
    let next = "";
    let nextReason: string | undefined;
    const link = links[i];
    if (i < slugs.length - 1 && link) {
      const n = bySlug.get(slugs[i + 1])!;
      nextReason = link.intro;
      next = ` Next we walk to ${n.profile.name}. ${link.intro}`;
    } else {
      next = " That's the tour. Every room here is a door to someone new: tap a mainframe to meet the owner.";
    }
    return { slug, title: p.name, text: `${opener} ${body}${next}`.replace(/\s+/g, " ").trim(), nextReason };
  });
  return { title: "Meet the neighbours", stops, source: "template", sig };
}

/* ---------------------------------- new arrivals ----------------------------- */

const DAY = 86_400_000;

/** Placed in the last 7 days; seed rooms only when placed today. Pure, uses the caller's clock. */
export function isNewArrival(r: Pick<LiveRoom, "placedAt" | "isSeed">, now = Date.now()): boolean {
  if (!r.placedAt) return false;
  const t = Date.parse(r.placedAt);
  if (!Number.isFinite(t)) return false;
  if (r.isSeed) return new Date(t).toDateString() === new Date(now).toDateString();
  return now - t < 7 * DAY && now - t > -DAY;
}

export function ago(iso: string | null, now = Date.now()): string {
  if (!iso) return "";
  const d = Math.max(0, now - Date.parse(iso));
  if (d < 60_000) return "just now";
  if (d < 3_600_000) return `${Math.round(d / 60_000)} min ago`;
  if (d < DAY) return `${Math.round(d / 3_600_000)} h ago`;
  const days = Math.round(d / DAY);
  return days === 1 ? "yesterday" : `${days} days ago`;
}
