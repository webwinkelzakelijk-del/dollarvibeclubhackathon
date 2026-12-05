import { TIER_ORDER, type Tier } from "./tiers";

/**
 * T-8 — FPS GOVERNOR with hysteresis. Feed it every drawn frame (`frame(t, fullRate)`); only intervals
 * between two consecutive FULL-RATE frames count (camera motion, flights, content changes), so the
 * ambient 30 fps cap and render-on-demand idling never read as "slow".
 *
 *  - fps < 45 over 3 s of full-rate time  -> drop one tier
 *  - after every change: a 3 s settle window (samples ignored: shader compiles, texture uploads)
 *  - a tier we dropped FROM is banned for 60 s x (its failures); after 2 failures it becomes the max
 *  - if a drop did not raise fps by >= 10%, the new tier becomes the min (we are not fill/draw bound)
 *  - fps >= 58 over 8 s of full-rate time -> try one tier up (never above `max`, never into a ban)
 *  - nothing is measured while the tab is hidden
 */
export type Governor = {
  frame: (t: number, fullRate: boolean) => void;
  /** the host changed the tier itself (user choice / probe): reset the windows */
  setTier: (t: Tier) => void;
  readonly tier: Tier;
  readonly fps: number;
  readonly log: string[];
  dispose: () => void;
};

export function createGovernor(o: { start: Tier; max?: Tier; min?: Tier; onTier: (t: Tier, why: string) => void; dropBelow?: number; raiseAbove?: number }): Governor {
  const idx = (t: Tier) => TIER_ORDER.indexOf(t);
  let tier = o.start;
  let max = idx(o.max ?? o.start);
  let min = idx(o.min ?? "potato");
  const dropBelow = o.dropBelow ?? 45;
  const raiseAbove = o.raiseAbove ?? 58;
  const fails = new Map<Tier, number>();
  const bannedUntil = new Map<Tier, number>();
  const log: string[] = [];
  let settleUntil = 0;
  let prevT = 0;
  let prevFull = false;
  // rolling window of full-rate intervals (ms): sum + count, reset on decisions
  let sum = 0;
  let n = 0;
  let fps = 0;
  let beforeDrop: { tier: Tier; fps: number } | null = null;
  let hidden = typeof document !== "undefined" && document.hidden;
  const onVis = () => {
    hidden = document.hidden;
    prevFull = false;
    sum = n = 0;
  };
  if (typeof document !== "undefined") document.addEventListener("visibilitychange", onVis);

  const change = (next: Tier, why: string) => {
    log.push(`${Math.round(performance.now())}ms ${tier}->${next} ${why}`);
    tier = next;
    settleUntil = performance.now() + 3000;
    sum = n = 0;
    prevFull = false;
    o.onTier(next, why);
  };

  const evaluate = (now: number) => {
    fps = n ? 1000 / (sum / n) : 0;
    // the drop we made last time: did it help?
    if (beforeDrop && sum >= 3000) {
      if (fps < beforeDrop.fps * 1.1) {
        min = Math.max(min, idx(tier));
        log.push(`drop ${beforeDrop.tier}->${tier} gained < 10% (${beforeDrop.fps.toFixed(0)} -> ${fps.toFixed(0)} fps): ${tier} is the min`);
      }
      beforeDrop = null;
    }
    if (sum >= 3000 && fps < dropBelow && idx(tier) > min) {
      const from = tier;
      const f = (fails.get(from) ?? 0) + 1;
      fails.set(from, f);
      bannedUntil.set(from, now + 60000 * f);
      if (f >= 2) max = Math.min(max, idx(from) - 1);
      beforeDrop = { tier: from, fps };
      change(TIER_ORDER[idx(from) - 1], `${fps.toFixed(0)} fps < ${dropBelow}`);
      return;
    }
    if (sum >= 8000 && fps >= raiseAbove && idx(tier) < max) {
      const up = TIER_ORDER[idx(tier) + 1];
      if ((bannedUntil.get(up) ?? 0) > now) {
        sum = n = 0;
        return;
      }
      change(up, `${fps.toFixed(0)} fps >= ${raiseAbove}`);
      return;
    }
    // keep a sliding ~8 s window
    if (sum > 8000) {
      sum *= 0.5;
      n *= 0.5;
    }
  };

  return {
    frame(t, fullRate) {
      if (hidden) return;
      const dt = t - prevT;
      const both = fullRate && prevFull;
      prevT = t;
      prevFull = fullRate;
      if (!both || t < settleUntil || dt <= 0 || dt > 250) return;
      sum += dt;
      n++;
      if (n % 30 === 0) evaluate(t);
    },
    setTier(t) {
      tier = t;
      settleUntil = performance.now() + 3000;
      sum = n = 0;
      beforeDrop = null;
    },
    get tier() {
      return tier;
    },
    get fps() {
      return fps;
    },
    log,
    dispose() {
      if (typeof document !== "undefined") document.removeEventListener("visibilitychange", onVis);
    },
  };
}
