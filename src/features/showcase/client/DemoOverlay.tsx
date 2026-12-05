"use client";
import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import type { ProjectDTO } from "../types";
import { Cover } from "./Cover";
import { GithubCard } from "./GithubCard";

type Embed = { embeddable: boolean; reason: string; url: string };
type Device = "desktop" | "phone";

const PHONE = { w: 390, h: 800 };

/**
 * "Play the demo inside the room": the project opens in a device frame over the profile.
 * Embeddability is checked server-side first (X-Frame-Options / CSP frame-ancestors, SSRF-safe);
 * when a site refuses framing the visitor gets a rich preview card + "Open demo" instead of a
 * broken frame. The iframe is sandboxed and sends no referrer.
 */
export default function DemoOverlay({ project, brand, roomName, onClose }: { project: ProjectDTO; brand: string; roomName: string; onClose: () => void }) {
  const [embed, setEmbed] = useState<Embed | null>(null);
  const [device, setDevice] = useState<Device>(() => (typeof window !== "undefined" && window.innerWidth < 720 ? "phone" : "desktop"));
  const [loaded, setLoaded] = useState(false);
  const [slow, setSlow] = useState(false);
  const [scale, setScale] = useState(1);
  const stage = useRef<HTMLDivElement>(null);
  const closeBtn = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    let alive = true;
    fetch(`/api/showcase/projects/${encodeURIComponent(project.id)}/embed`, { cache: "no-store" })
      .then((r) => (r.ok ? r.json() : null))
      .then((d: Embed | null) => alive && setEmbed(d ?? { embeddable: false, reason: "Couldn't check the demo.", url: project.url }))
      .catch(() => alive && setEmbed({ embeddable: false, reason: "Couldn't check the demo.", url: project.url }));
    return () => {
      alive = false;
    };
  }, [project.id, project.url]);

  useEffect(() => {
    closeBtn.current?.focus({ preventScroll: true });
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.stopPropagation();
        onClose();
      }
    };
    window.addEventListener("keydown", onKey, true);
    return () => window.removeEventListener("keydown", onKey, true);
  }, [onClose]);

  // "Still loading?" hint if the frame takes long (some sites block silently).
  useEffect(() => {
    if (!embed?.embeddable || loaded) return;
    const t = setTimeout(() => setSlow(true), 7000);
    return () => clearTimeout(t);
  }, [embed, loaded, device]);

  useLayoutEffect(() => {
    const el = stage.current;
    if (!el || device !== "phone") return;
    const fit = () => setScale(Math.min(1, (el.clientHeight - 24) / (PHONE.h + 28), (el.clientWidth - 16) / (PHONE.w + 28)));
    fit();
    const ro = new ResizeObserver(fit);
    ro.observe(el);
    return () => ro.disconnect();
  }, [device, embed]);

  const host = (() => {
    try {
      return new URL(project.url).host;
    } catch {
      return project.url;
    }
  })();

  const frame = embed?.embeddable ? (
    <iframe
      key={device}
      src={project.url}
      title={`${project.title} live demo`}
      sandbox="allow-scripts allow-forms allow-popups allow-same-origin"
      referrerPolicy="no-referrer"
      allow="fullscreen; clipboard-write"
      loading="eager"
      onLoad={() => setLoaded(true)}
    />
  ) : null;

  return createPortal(
    <div className="vts-demo" role="dialog" aria-modal="true" aria-label={`${project.title} demo`} style={{ ["--vts-brand" as string]: brand }} onPointerDown={(e) => e.stopPropagation()}>
      <div className="vts-demo-bar">
        <div className="vts-demo-title">
          <span className="vts-kicker">Live demo · {roomName}</span>
          <strong>{project.title}</strong>
        </div>
        <div className="vts-demo-tools">
          {embed?.embeddable && (
            <div className="vts-seg" role="group" aria-label="Device">
              <button type="button" aria-pressed={device === "desktop"} onClick={() => { setLoaded(false); setSlow(false); setDevice("desktop"); }}>
                Desktop
              </button>
              <button type="button" aria-pressed={device === "phone"} onClick={() => { setLoaded(false); setSlow(false); setDevice("phone"); }}>
                Phone
              </button>
            </div>
          )}
          <a className="vts-btn vts-btn-dark" href={project.url} target="_blank" rel="noopener noreferrer nofollow">
            <span className="vts-hide-sm">Open in new tab </span>↗
          </a>
          <button ref={closeBtn} type="button" className="vts-demo-close" onClick={onClose} aria-label="Close demo">
            ×
          </button>
        </div>
      </div>

      <div className="vts-demo-stage" ref={stage}>
        {!embed && (
          <div className="vts-demo-check">
            <span className="vts-spinner" aria-hidden />
            Checking whether {host} can play inside the room…
          </div>
        )}

        {embed?.embeddable && device === "desktop" && (
          <div className="vts-browser">
            <div className="vts-browser-chrome">
              <span className="vts-lights" aria-hidden>
                <i />
                <i />
                <i />
              </span>
              <span className="vts-url">
                <svg viewBox="0 0 16 16" width="11" height="11" aria-hidden>
                  <path d="M4.5 7V5.5a3.5 3.5 0 0 1 7 0V7M3.5 7h9v6.5h-9z" fill="none" stroke="currentColor" strokeWidth="1.4" />
                </svg>
                {host}
              </span>
            </div>
            <div className="vts-browser-view">
              {frame}
              {!loaded && <div className="vts-frame-loading"><span className="vts-spinner" aria-hidden /></div>}
            </div>
          </div>
        )}

        {embed?.embeddable && device === "phone" && (
          <div className="vts-phone" style={{ width: PHONE.w + 28, height: PHONE.h + 28, transform: `scale(${scale})` }}>
            <div className="vts-phone-screen" style={{ width: PHONE.w, height: PHONE.h }}>
              <span className="vts-phone-notch" aria-hidden />
              {frame}
              {!loaded && <div className="vts-frame-loading"><span className="vts-spinner" aria-hidden /></div>}
            </div>
          </div>
        )}

        {embed?.embeddable && slow && !loaded && (
          <p className="vts-demo-hint">
            Taking a while? <a href={project.url} target="_blank" rel="noopener noreferrer nofollow">Open the demo in a new tab ↗</a>
          </p>
        )}

        {embed && !embed.embeddable && (
          <article className="vts-preview">
            <div className="vts-preview-cover">
              <Cover id={project.id} title={project.title} url={project.url} brand={brand} coverUrl={project.coverUrl} stack={project.stack} />
            </div>
            <div className="vts-preview-body">
              <span className="vts-kicker">{host}</span>
              <h2>{project.title}</h2>
              {project.summary && <p className="vts-preview-summary">{project.summary}</p>}
              {project.stack.length > 0 && (
                <ul className="vts-stack is-dark" aria-label="Built with">
                  {project.stack.map((s) => (
                    <li key={s}>{s}</li>
                  ))}
                </ul>
              )}
              {project.repoUrl && /github\.com\//i.test(project.repoUrl) && <GithubCard repoUrl={project.repoUrl} />}
              <div className="vts-preview-actions">
                <a className="vts-btn vts-btn-brand vts-btn-lg" href={project.url} target="_blank" rel="noopener noreferrer nofollow">
                  Open demo ↗
                </a>
              </div>
              <p className="vts-preview-why">
                This site can&apos;t be shown inside another page, so the demo opens in its own tab. <span>{embed.reason}</span>
              </p>
            </div>
          </article>
        )}
      </div>
    </div>,
    document.body,
  );
}
