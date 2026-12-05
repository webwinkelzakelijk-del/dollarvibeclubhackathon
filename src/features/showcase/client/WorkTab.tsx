"use client";
import { useState } from "react";
import dynamic from "next/dynamic";
import type { RoomProps } from "@/extensions/types";
import type { ProjectDTO } from "../types";
import { useRoomShowcase, takeAutoplay } from "./store";
import { Cover } from "./Cover";
import { GithubCard } from "./GithubCard";
import { AudioPlayer } from "./AudioPlayer";
import { AvailabilityCard } from "./AvailabilityCard";
import { DemoTag, Empty, Loading, ManageLink } from "./bits";
import "./showcase.css";

const DemoOverlay = dynamic(() => import("./DemoOverlay"), { ssr: false });

/** Profile tab "work" — replaces the host's "Featured work" tab (same id). */
export function WorkTab({ room }: RoomProps) {
  const { data, error } = useRoomShowcase(room.slug);
  const [demo, setDemo] = useState<ProjectDTO | null>(null);
  const [autoplay] = useState(() => takeAutoplay(room.slug));
  const p = room.profile;
  const brand = p.brand?.primary ?? "#F2C06B";

  if (error) return <Empty>Couldn&apos;t load {p.name}&apos;s work right now.</Empty>;
  if (!data) return <Loading />;

  const fallback = data.projects.length === 0 ? p.featuredWork : [];
  return (
    <div className="vts-tab" style={{ ["--vts-brand" as string]: brand }}>
      {(data.audio || (data.availability && data.availability.status !== "closed")) && (
        <div className="vts-intro-row">
          {data.audio && (
            <div className="vts-intro">
              <span className="vts-kicker">Hear from the owner</span>
              <AudioPlayer src={data.audio.url} peaks={data.audio.peaks} durationMs={data.audio.durationMs} label={`A word from ${p.ownerName || p.name}`} autoPlay={autoplay} />
            </div>
          )}
          {data.availability && data.availability.status !== "closed" && <AvailabilityCard room={room} a={data.availability} />}
        </div>
      )}

      {data.projects.length > 0 ? (
        <ul className="vts-projects">
          {data.projects.map((pr) => (
            <li key={pr.id} className="vts-project">
              <button type="button" className="vts-cover" onClick={() => setDemo(pr)} aria-label={`Play the ${pr.title} demo inside the room`}>
                <Cover id={pr.id} title={pr.title} url={pr.url} brand={brand} coverUrl={pr.coverUrl} stack={pr.stack} />
                <span className="vts-cover-play" aria-hidden>
                  <svg viewBox="0 0 20 20" width="18" height="18">
                    <path d="M6 4.2v11.6a.8.8 0 0 0 1.2.7l9.3-5.8a.8.8 0 0 0 0-1.4L7.2 3.5A.8.8 0 0 0 6 4.2z" fill="currentColor" />
                  </svg>
                </span>
              </button>
              <div className="vts-project-body">
                <h3>
                  {pr.title} {pr.isDemo && <DemoTag />}
                </h3>
                {pr.summary && <p>{pr.summary}</p>}
                {pr.stack.length > 0 && (
                  <ul className="vts-stack" aria-label="Built with">
                    {pr.stack.map((s) => (
                      <li key={s}>{s}</li>
                    ))}
                  </ul>
                )}
                {pr.repoUrl && /github\.com\//i.test(pr.repoUrl) && <GithubCard repoUrl={pr.repoUrl} />}
                <div className="vts-project-actions">
                  <button type="button" className="vts-btn vts-btn-brand" onClick={() => setDemo(pr)}>
                    ▶ Play the demo
                  </button>
                  <a className="vts-btn" href={pr.url} target="_blank" rel="noopener noreferrer nofollow">
                    Open ↗
                  </a>
                  {pr.repoUrl && !/github\.com\//i.test(pr.repoUrl) && (
                    <a className="vts-btn" href={pr.repoUrl} target="_blank" rel="noopener noreferrer nofollow">
                      Code ↗
                    </a>
                  )}
                </div>
              </div>
            </li>
          ))}
        </ul>
      ) : fallback.length > 0 ? (
        <ul className="vt-work">
          {fallback.map((w, i) => (
            <li key={i}>
              {w.url ? (
                <a href={w.url} target="_blank" rel="noopener noreferrer nofollow">
                  <strong>{w.title}</strong>
                  {w.description && <span>{w.description}</span>}
                  <em>↗</em>
                </a>
              ) : (
                <div>
                  <strong>{w.title}</strong>
                  {w.description && <span>{w.description}</span>}
                </div>
              )}
            </li>
          ))}
        </ul>
      ) : (
        <Empty>No featured work yet — {p.ownerName || p.name} is still unpacking.</Empty>
      )}
      {data.canManage && <ManageLink slug={room.slug} section="projects" />}
      {demo && <DemoOverlay project={demo} brand={brand} roomName={p.name} onClose={() => setDemo(null)} />}
    </div>
  );
}
