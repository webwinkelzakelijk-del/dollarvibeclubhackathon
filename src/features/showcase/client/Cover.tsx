"use client";
/* eslint-disable @next/next/no-img-element */
import { useId } from "react";

/** Deterministic 32-bit hash for picking a cover pattern. */
function hash(s: string): number {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619);
  return h >>> 0;
}

/** Mix a #RRGGBB colour toward black (t < 0) or white (t > 0). */
export function shade(hex: string, t: number): string {
  const m = /^#?([0-9a-f]{6})$/i.exec(hex);
  if (!m) return hex;
  const n = parseInt(m[1], 16);
  const ch = [(n >> 16) & 255, (n >> 8) & 255, n & 255].map((c) => Math.round(t < 0 ? c * (1 + t) : c + (255 - c) * t));
  return `#${ch.map((c) => c.toString(16).padStart(2, "0")).join("")}`;
}

/**
 * Project cover: the uploaded image, or a code-made one — brand gradient, an isometric grid
 * (the district's visual language) and the project's initials. No AI imagery.
 */
export function Cover({ id, title, url, brand, coverUrl, stack }: { id: string; title: string; url: string; brand: string; coverUrl: string | null; stack: string[] }) {
  const uid = useId().replace(/:/g, "");
  if (coverUrl) return <img className="vts-cover-img" src={coverUrl} alt="" loading="lazy" decoding="async" width={1200} height={750} />;
  const h = hash(id + title);
  const variant = h % 3;
  const initials =
    title
      .replace(/[^\p{L}\p{N} ]/gu, " ")
      .split(/\s+/)
      .filter(Boolean)
      .slice(0, 2)
      .map((w) => w[0]!.toUpperCase())
      .join("") || "★";
  const host = (() => {
    try {
      return new URL(url).hostname.replace(/^www\./, "");
    } catch {
      return "";
    }
  })();
  const dark = shade(brand, -0.72);
  const mid = shade(brand, -0.35);
  const lines: React.ReactNode[] = [];
  for (let i = -8; i <= 16; i++) {
    const x = i * 40;
    lines.push(<path key={`a${i}`} d={`M${x} 0 L${x + 200} 100`} />, <path key={`b${i}`} d={`M${x} 250 L${x + 200} 150`} />);
  }
  return (
    <svg className="vts-cover-svg" viewBox="0 0 400 250" preserveAspectRatio="xMidYMid slice" role="img" aria-label={`${title} cover`}>
      <defs>
        <linearGradient id={`g${uid}`} x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor={mid} />
          <stop offset="1" stopColor={dark} />
        </linearGradient>
        <radialGradient id={`r${uid}`} cx={variant === 1 ? "0.2" : "0.82"} cy="0.1" r="0.9">
          <stop offset="0" stopColor={brand} stopOpacity="0.75" />
          <stop offset="1" stopColor={brand} stopOpacity="0" />
        </radialGradient>
      </defs>
      <rect width="400" height="250" fill={`url(#g${uid})`} />
      <rect width="400" height="250" fill={`url(#r${uid})`} />
      <g stroke="#F4F1E9" strokeOpacity="0.09" strokeWidth="1" fill="none">
        {lines}
      </g>
      {variant === 0 && (
        <g fill="none" stroke="#F4F1E9" strokeOpacity="0.35" strokeWidth="1.4" transform="translate(300 128)">
          <path d="M0 -46 L56 -18 L0 10 L-56 -18 Z" fill="#F4F1E9" fillOpacity="0.07" />
          <path d="M-56 -18 L-56 26 L0 54 L0 10" />
          <path d="M56 -18 L56 26 L0 54" />
        </g>
      )}
      {variant === 1 && (
        <g fill="none" stroke="#F4F1E9" strokeOpacity="0.32" strokeWidth="1.4" transform="translate(300 120)">
          <rect x="-64" y="-46" width="128" height="88" rx="8" fill="#10151D" fillOpacity="0.25" />
          <path d="M-64 -30 H64" />
          <circle cx="-54" cy="-38" r="2.5" fill="#F4F1E9" fillOpacity=".5" stroke="none" />
          <circle cx="-46" cy="-38" r="2.5" fill="#F4F1E9" fillOpacity=".35" stroke="none" />
          <path d="M-48 -12 H10 M-48 2 H34 M-48 16 H-2" strokeOpacity="0.45" />
        </g>
      )}
      {variant === 2 && (
        <g fill="none" stroke="#F4F1E9" strokeOpacity="0.3" strokeWidth="1.4" transform="translate(300 124)">
          <circle r="54" fill="#F4F1E9" fillOpacity="0.05" />
          <circle r="34" />
          <path d="M-12 -18 L22 0 L-12 18 Z" fill="#F4F1E9" fillOpacity="0.35" stroke="none" />
        </g>
      )}
      <text x="28" y="132" fill="#F4F1E9" fontSize="64" fontWeight="700" letterSpacing="-2" fontFamily="var(--font-geist-sans), ui-sans-serif, system-ui">
        {initials}
      </text>
      <text x="30" y="160" fill="#F4F1E9" fillOpacity="0.72" fontSize="13" fontWeight="600" letterSpacing="0.06em" fontFamily="var(--font-geist-mono), ui-monospace, monospace">
        {host.slice(0, 32)}
      </text>
      {stack.slice(0, 3).map((s, i) => (
        <g key={s} transform={`translate(${30 + i * 92} 206)`}>
          <rect width="84" height="22" rx="11" fill="#10151D" fillOpacity="0.4" stroke="#F4F1E9" strokeOpacity="0.25" />
          <text x="42" y="15" textAnchor="middle" fill="#F4F1E9" fillOpacity="0.85" fontSize="10.5" fontWeight="600" fontFamily="var(--font-geist-sans), ui-sans-serif, system-ui">
            {s.length > 13 ? `${s.slice(0, 12)}…` : s}
          </text>
        </g>
      ))}
    </svg>
  );
}
