"use client";
/**
 * R-3 — a light 2D floor for the brand space (fallback + test bed while R-1's walk-in 3D space is not mounted):
 * a top-down room in the brief palette, your avatar moves with WASD / arrows / click-to-walk, everyone else is
 * eased towards their last ~5 Hz pose (`stepRemotes`). One canvas, rAF only while visible, no per-frame allocations.
 */
import { useEffect, useRef } from "react";
import { getLive, remotes, setLocalPose, spawnOf, stepRemotes, subscribeLive } from "../client/store";

const W = 24; // metres
const D = 15;
const SPEED = 4.2; // m/s

export function Floor2D({ roomName }: { roomName: string }) {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const cv = ref.current;
    if (!cv) return;
    const ctx = cv.getContext("2d");
    if (!ctx) return;
    const me = { x: 0, z: 4, r: Math.PI, tx: NaN, tz: NaN, placed: "" };
    const keys = new Set<string>();
    let raf = 0;
    let last = performance.now();
    let scale = 30;
    let ox = 0;
    let oy = 0;
    let floats: { pid: string; e: string; at: number }[] = [];
    const unsub = subscribeLive(() => {
      floats = getLive().floaters;
    });

    const resize = () => {
      const dpr = Math.min(2, window.devicePixelRatio || 1);
      const w = cv.clientWidth;
      const h = cv.clientHeight;
      cv.width = Math.round(w * dpr);
      cv.height = Math.round(h * dpr);
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      scale = Math.min((w - 40) / W, (h - 160) / D);
      ox = w / 2;
      oy = h / 2 + 20;
    };
    resize();
    window.addEventListener("resize", resize);
    const onKey = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement | null;
      if (t && (t.tagName === "INPUT" || t.tagName === "TEXTAREA")) return;
      const k = e.key.toLowerCase();
      if (!["w", "a", "s", "d", "arrowup", "arrowdown", "arrowleft", "arrowright"].includes(k)) return;
      if (e.type === "keydown") keys.add(k);
      else keys.delete(k);
      me.tx = NaN;
      e.preventDefault();
    };
    window.addEventListener("keydown", onKey);
    window.addEventListener("keyup", onKey);
    const onClick = (e: PointerEvent) => {
      const r = cv.getBoundingClientRect();
      me.tx = Math.max(-W / 2 + 0.6, Math.min(W / 2 - 0.6, (e.clientX - r.left - ox) / scale));
      me.tz = Math.max(-D / 2 + 0.6, Math.min(D / 2 - 0.6, (e.clientY - r.top - oy) / scale));
    };
    cv.addEventListener("pointerdown", onClick);

    const avatar = (x: number, z: number, color: string, initials: string, name: string, self: boolean) => {
      const px = ox + x * scale;
      const py = oy + z * scale;
      const rad = Math.max(10, scale * 0.42);
      ctx.fillStyle = "rgba(0,0,0,0.35)";
      ctx.beginPath();
      ctx.ellipse(px, py + rad * 0.85, rad * 0.9, rad * 0.32, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = color;
      ctx.beginPath();
      ctx.arc(px, py, rad, 0, Math.PI * 2);
      ctx.fill();
      ctx.lineWidth = self ? 2.5 : 1.5;
      ctx.strokeStyle = self ? "#72C6BD" : "#F4F1E9";
      ctx.stroke();
      ctx.fillStyle = "#10151D";
      ctx.font = `700 ${Math.round(rad * 0.8)}px ui-monospace, monospace`;
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.fillText(initials, px, py + 1);
      ctx.fillStyle = self ? "#72C6BD" : "#F4F1E9";
      ctx.font = "600 11px ui-monospace, monospace";
      ctx.fillText(name.toUpperCase(), px, py - rad - 10);
    };

    const frame = (now: number) => {
      const dt = Math.min(0.1, (now - last) / 1000);
      last = now;
      const sp0 = getLive().space;
      if (sp0 && me.placed !== sp0.me.pid) {
        me.placed = sp0.me.pid;
        const s0 = spawnOf(sp0.me.pid);
        me.x = s0.x;
        me.z = s0.z;
      }
      // move
      let vx = 0;
      let vz = 0;
      if (keys.has("a") || keys.has("arrowleft")) vx -= 1;
      if (keys.has("d") || keys.has("arrowright")) vx += 1;
      if (keys.has("w") || keys.has("arrowup")) vz -= 1;
      if (keys.has("s") || keys.has("arrowdown")) vz += 1;
      if (!vx && !vz && Number.isFinite(me.tx)) {
        const dx = me.tx - me.x;
        const dz = me.tz - me.z;
        const d = Math.hypot(dx, dz);
        if (d < 0.05) me.tx = NaN;
        else {
          vx = dx / d;
          vz = dz / d;
        }
      }
      if (vx || vz) {
        const l = Math.hypot(vx, vz);
        me.x = Math.max(-W / 2 + 0.6, Math.min(W / 2 - 0.6, me.x + (vx / l) * SPEED * dt));
        me.z = Math.max(-D / 2 + 0.6, Math.min(D / 2 - 0.6, me.z + (vz / l) * SPEED * dt));
        me.r = Math.atan2(vx, vz);
      }
      setLocalPose(me.x, me.z, me.r, vx || vz ? "walk" : "");
      stepRemotes(dt);

      // draw
      const w = cv.clientWidth;
      const h = cv.clientHeight;
      ctx.clearRect(0, 0, w, h);
      ctx.fillStyle = "#121923";
      ctx.fillRect(ox - (W / 2) * scale, oy - (D / 2) * scale, W * scale, D * scale);
      ctx.strokeStyle = "rgba(86,102,117,0.35)";
      ctx.lineWidth = 1;
      ctx.beginPath();
      for (let x = -W / 2; x <= W / 2; x += 1) {
        ctx.moveTo(ox + x * scale, oy - (D / 2) * scale);
        ctx.lineTo(ox + x * scale, oy + (D / 2) * scale);
      }
      for (let z = -D / 2; z <= D / 2; z += 1) {
        ctx.moveTo(ox - (W / 2) * scale, oy + z * scale);
        ctx.lineTo(ox + (W / 2) * scale, oy + z * scale);
      }
      ctx.stroke();
      ctx.strokeStyle = "#F4F1E9";
      ctx.lineWidth = 1.5;
      ctx.strokeRect(ox - (W / 2) * scale, oy - (D / 2) * scale, W * scale, D * scale);
      // meeting screen on the back wall
      ctx.fillStyle = "rgba(114,198,189,0.18)";
      ctx.fillRect(ox - 4 * scale, oy - (D / 2) * scale - 6, 8 * scale, 6);
      ctx.fillStyle = "#72C6BD";
      ctx.font = "600 10px ui-monospace, monospace";
      ctx.textAlign = "center";
      ctx.fillText("MEETING SCREEN", ox, oy - (D / 2) * scale - 14);
      ctx.fillStyle = "#F2C06B";
      ctx.font = "700 12px ui-monospace, monospace";
      ctx.fillText(roomName.toUpperCase(), ox, oy + (D / 2) * scale + 22);

      const sp = getLive().space;
      if (sp) {
        for (const p of sp.roster) {
          if (p.pid === sp.me.pid) continue;
          const r = remotes.get(p.pid);
          if (!r) continue;
          avatar(r.x, r.z, p.avatar.color ?? "#566675", p.avatar.initials ?? "?", p.name, false);
        }
        avatar(me.x, me.z, sp.me.avatar.color ?? "#72C6BD", sp.me.avatar.initials ?? "?", sp.me.name, true);
        // reactions above avatars
        const t = Date.now();
        for (const f of floats) {
          const self = f.pid === sp.me.pid;
          const r = self ? me : remotes.get(f.pid);
          if (!r) continue;
          const k = Math.min(1, (t - f.at) / 2400);
          ctx.globalAlpha = 1 - k;
          ctx.font = "22px system-ui";
          ctx.fillText(f.e, ox + r.x * scale, oy + r.z * scale - 40 - k * 40);
          ctx.globalAlpha = 1;
        }
      }
      raf = document.visibilityState === "visible" ? requestAnimationFrame(frame) : 0;
    };
    const onVis = () => {
      if (document.visibilityState === "visible" && !raf) {
        last = performance.now();
        raf = requestAnimationFrame(frame);
      }
    };
    document.addEventListener("visibilitychange", onVis);
    raf = requestAnimationFrame(frame);
    return () => {
      cancelAnimationFrame(raf);
      unsub();
      window.removeEventListener("resize", resize);
      window.removeEventListener("keydown", onKey);
      window.removeEventListener("keyup", onKey);
      document.removeEventListener("visibilitychange", onVis);
      cv.removeEventListener("pointerdown", onClick);
    };
  }, [roomName]);
  return <canvas ref={ref} className="lv-floor" aria-label={`${roomName} floor: move with WASD, arrow keys or click`} data-testid="live-floor" />;
}
