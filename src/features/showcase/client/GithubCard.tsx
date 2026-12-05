"use client";
import { useEffect, useState } from "react";
import type { GithubCard as Card } from "../types";

const LANG: Record<string, string> = {
  TypeScript: "#3178C6",
  JavaScript: "#F1E05A",
  Python: "#3572A5",
  Go: "#00ADD8",
  Rust: "#DEA584",
  Swift: "#F05138",
  Kotlin: "#A97BFF",
  Ruby: "#701516",
  PHP: "#4F5D95",
  "C#": "#178600",
  Java: "#B07219",
  HTML: "#E34C26",
  CSS: "#563D7C",
  Svelte: "#FF3E00",
  Vue: "#41B883",
  Dart: "#00B4AB",
  Shell: "#89E051",
};

const cache = new Map<string, Promise<Card | null>>();
function fetchCard(repoUrl: string): Promise<Card | null> {
  let p = cache.get(repoUrl);
  if (!p) {
    p = fetch(`/api/showcase/github?url=${encodeURIComponent(repoUrl)}`)
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => (d?.card as Card) ?? null)
      .catch(() => null);
    cache.set(repoUrl, p);
  }
  return p;
}

export function compact(n: number): string {
  if (n >= 1_000_000) return `${(n / 1_000_000).toFixed(n >= 10_000_000 ? 0 : 1)}M`;
  if (n >= 1000) return `${(n / 1000).toFixed(n >= 10_000 ? 0 : 1)}k`;
  return String(n);
}
function ago(iso: string | null): string {
  if (!iso) return "";
  const d = (Date.now() - Date.parse(iso)) / 864e5;
  if (d < 1) return "today";
  if (d < 2) return "yesterday";
  if (d < 31) return `${Math.floor(d)} days ago`;
  if (d < 365) return `${Math.floor(d / 30)} mo ago`;
  return `${Math.floor(d / 365)} yr ago`;
}

/** Crisp repo card (stars, forks, language, last push). Loads lazily; renders nothing if the repo isn't public. */
export function GithubCard({ repoUrl }: { repoUrl: string }) {
  const [card, setCard] = useState<Card | null | undefined>(undefined);
  useEffect(() => {
    let alive = true;
    fetchCard(repoUrl).then((c) => alive && setCard(c));
    return () => {
      alive = false;
    };
  }, [repoUrl]);
  if (card === null) return null;
  if (card === undefined) return <div className="vts-gh is-loading" aria-hidden />;
  return (
    <a className="vts-gh" href={card.url} target="_blank" rel="noopener noreferrer nofollow" aria-label={`GitHub repository ${card.repo}: ${card.stars} stars, ${card.forks} forks`}>
      <span className="vts-gh-head">
        <svg viewBox="0 0 16 16" width="15" height="15" aria-hidden>
          <path
            fill="currentColor"
            d="M8 0C3.58 0 0 3.58 0 8c0 3.54 2.29 6.53 5.47 7.59.4.07.55-.17.55-.38 0-.19-.01-.82-.01-1.49-2.01.37-2.53-.49-2.69-.94-.09-.23-.48-.94-.82-1.13-.28-.15-.68-.52-.01-.53.63-.01 1.08.58 1.23.82.72 1.21 1.87.87 2.33.66.07-.52.28-.87.51-1.07-1.78-.2-3.64-.89-3.64-3.95 0-.87.31-1.59.82-2.15-.08-.2-.36-1.02.08-2.12 0 0 .67-.21 2.2.82.64-.18 1.32-.27 2-.27.68 0 1.36.09 2 .27 1.53-1.04 2.2-.82 2.2-.82.44 1.1.16 1.92.08 2.12.51.56.82 1.27.82 2.15 0 3.07-1.87 3.75-3.65 3.95.29.25.54.73.54 1.48 0 1.07-.01 1.93-.01 2.2 0 .21.15.46.55.38A8.013 8.013 0 0016 8c0-4.42-3.58-8-8-8z"
          />
        </svg>
        <strong>{card.repo}</strong>
        {card.archived && <em>archived</em>}
      </span>
      {card.description && <span className="vts-gh-desc">{card.description}</span>}
      <span className="vts-gh-stats">
        {card.language && (
          <span>
            <i style={{ background: LANG[card.language] ?? "#8B949E" }} /> {card.language}
          </span>
        )}
        <span title={`${card.stars} stars`}>★ {compact(card.stars)}</span>
        <span title={`${card.forks} forks`}>⑂ {compact(card.forks)}</span>
        {card.pushedAt && <span>pushed {ago(card.pushedAt)}</span>}
      </span>
    </a>
  );
}
