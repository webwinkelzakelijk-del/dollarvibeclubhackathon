"use client";
import "./connect.css";
import { useCallback, useEffect, useMemo } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import type { Ping } from "../shared";
import { InboxView } from "./InboxView";
import { emitPing, getConnect, loadSummary, type Target } from "./store";

type Initial = { c?: string; group?: string; tab?: string };
const TABS = new Set(["messages", "requests", "groups", "team"]);

/**
 * /me/inbox: the same InboxView, full page. There is no world host here, so this page owns the one
 * EventSource (/api/events) and forwards only the pings addressed to this member.
 */
export function InboxPage({ displayName, initial }: { displayName: string; initial: Initial }) {
  const router = useRouter();
  const target = useMemo<Target>(() => {
    if (initial.c) return { kind: "dm", id: initial.c };
    if (initial.group) return { kind: "group", id: initial.group };
    if (initial.tab && TABS.has(initial.tab)) return { kind: "list", tab: initial.tab as "messages" };
    return { kind: "list" };
  }, [initial.c, initial.group, initial.tab]);

  useEffect(() => {
    void loadSummary();
    let es: EventSource | null = null;
    try {
      es = new EventSource("/api/events");
    } catch {
      return;
    }
    es.addEventListener("world", (m) => {
      try {
        const e = JSON.parse((m as MessageEvent).data) as { type: string; payload: Ping };
        if (e.type !== "connect.ping") return;
        const s = getConnect().summary;
        if (s?.signedIn && e.payload.to === s.me.hash) emitPing(e.payload);
      } catch {}
    });
    return () => es?.close();
  }, []);

  const onViewChange = useCallback((v: { kind: string; id?: string; tab?: string }) => {
    const u = new URL(window.location.href);
    u.search = "";
    if (v.kind === "dm" && v.id) u.searchParams.set("c", v.id);
    else if (v.kind === "group" && v.id) u.searchParams.set("group", v.id);
    else if (v.kind === "list" && v.tab && v.tab !== "messages") u.searchParams.set("tab", v.tab);
    window.history.replaceState(null, "", u.toString());
  }, []);

  return (
    <main className="vtm-root vtm-page">
      <div className="vtm-page-inner">
        <nav className="vtm-page-nav">
          <Link href="/" className="vtm-page-brand">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src="/brand/vibe-tribe-mark.svg" alt="" width={26} height={26} />
            <span>Vibe Tribe</span>
          </Link>
          <span className="vtm-page-links">
            <Link href="/">World map</Link>
            <Link href="/dashboard">Dashboard</Link>
          </span>
        </nav>
        <header className="vtm-page-head">
          <h1>Inbox</h1>
          <p>Conversations, connections, private groups and your teams, {displayName}.</p>
        </header>
        <div className="vtm-page-card">
          <InboxView mode="page" target={target} targetNonce={0} onGoToRoom={(slug) => router.push(`/p/${encodeURIComponent(slug)}`)} onViewChange={onViewChange} />
        </div>
      </div>
    </main>
  );
}
