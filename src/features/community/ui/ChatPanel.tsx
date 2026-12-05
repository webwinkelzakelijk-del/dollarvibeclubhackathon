"use client";
import "./base.css";
import "./chat.css";
import { useCallback, useEffect, useRef, useState, useSyncExternalStore } from "react";
import { useWorld } from "@/extensions/world-context";
import { api, ApiError, getClientId, timeAgo } from "../client";
import { SignInLink } from "./SignInLink";
import { CHAT_MAX, PRESENCE_EVERY_MS, PRESENCE_TTL_MS, type ChatMessage } from "../shared";

/** Live chat for the room the visitor is inside, + "N here" presence counter (ephemeral heartbeats). */
export function ChatPanel({ slug, onOpenChange }: { slug: string; onOpenChange?: (open: boolean) => void }) {
  const world = useWorld();
  const room = world.roomBySlug(slug);
  const viewer = world.viewer;
  // client-only values via useSyncExternalStore: "" / wide on the server, real values after hydration
  const clientId = useSyncExternalStore(noopSubscribe, getClientId, () => "");
  const narrow = useSyncExternalStore(noopSubscribe, () => window.innerWidth < 640, () => false);
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [loaded, setLoaded] = useState(false);
  const [canModerate, setCanModerate] = useState(false);
  const [userCollapsed, setCollapsed] = useState<boolean | null>(null);
  const collapsed = userCollapsed ?? narrow;
  const [unread, setUnread] = useState(0);
  const [text, setText] = useState("");
  const [err, setErr] = useState<string | null>(null);
  const [sending, setSending] = useState(false);
  const [crowd, setCrowd] = useState<{ here: number; typers: string[] }>({ here: 1, typers: [] });
  const presence = useRef(new Map<string, number>());
  const typing = useRef(new Map<string, { name: string; until: number }>());
  const lastBeat = useRef(0);
  const lastTyping = useRef(0);
  const listRef = useRef<HTMLUListElement>(null);
  const collapsedRef = useRef(collapsed);
  useEffect(() => {
    collapsedRef.current = collapsed;
  }, [collapsed]);
  const recount = useCallback(() => {
    const now = Date.now();
    if (clientId) presence.current.set(clientId, now);
    setCrowd({
      here: Math.max(1, [...presence.current.values()].filter((t) => now - t < PRESENCE_TTL_MS).length),
      typers: [...typing.current.values()].filter((t) => t.until > now).map((t) => t.name),
    });
  }, [clientId]);
  useEffect(() => {
    onOpenChange?.(!collapsed);
    return () => onOpenChange?.(false);
  }, [collapsed, onOpenChange]);

  const beat = useCallback(
    (leaving = false) => {
      lastBeat.current = Date.now();
      void api("/api/community/presence", { body: { room: slug, clientId, leaving }, keepalive: leaving }).catch(() => {});
    },
    [slug, clientId],
  );

  // history: fetched lazily, the first time the panel is actually visible (expanded, no profile on top)
  const visible = !collapsed && !world.profileSlug;
  const [historyWanted, setHistoryWanted] = useState(false);
  if (visible && !historyWanted) setHistoryWanted(true);
  useEffect(() => {
    if (!clientId || !historyWanted) return;
    let alive = true;
    api<{ messages: ChatMessage[]; canModerate: boolean }>(`/api/community/chat?room=${encodeURIComponent(slug)}`)
      .then((r) => {
        if (!alive) return;
        setMessages((cur) => mergeMessages(r.messages, cur));
        setCanModerate(r.canModerate);
      })
      .catch(() => {})
      .finally(() => alive && setLoaded(true));
    return () => {
      alive = false;
    };
  }, [slug, clientId, viewer?.id, historyWanted]);

  // heartbeats
  useEffect(() => {
    if (!clientId) return;
    beat();
    const iv = window.setInterval(() => beat(), PRESENCE_EVERY_MS);
    const tick = window.setInterval(recount, 2000);
    const onHide = () => {
      if (document.visibilityState === "visible") beat();
    };
    document.addEventListener("visibilitychange", onHide);
    return () => {
      window.clearInterval(iv);
      window.clearInterval(tick);
      document.removeEventListener("visibilitychange", onHide);
      beat(true);
    };
  }, [beat, recount, clientId]);

  // live events
  useEffect(
    () =>
      world.onWorldEvent((e) => {
        const p = e.payload as Record<string, unknown>;
        if (p.roomSlug !== slug) return;
        if (e.type === "chat.message") {
          const m = p as unknown as ChatMessage;
          if (!m.id || typeof m.text !== "string") return;
          setMessages((cur) => mergeMessages(cur, [m]));
          if (m.clientId) typing.current.delete(m.clientId);
          if (collapsedRef.current) setUnread((u) => u + 1);
        } else if (e.type === "community.chat_deleted") {
          setMessages((cur) => cur.filter((m) => m.id !== p.id));
        } else if (e.type === "community.chat_typing") {
          const cid = String(p.clientId ?? "");
          if (cid && cid !== clientId) typing.current.set(cid, { name: String(p.name ?? "Someone"), until: Date.now() + 4000 });
          recount();
        } else if (e.type === "community.presence") {
          const cid = String(p.clientId ?? "");
          if (!cid) return;
          if (p.leaving) presence.current.delete(cid);
          else {
            const isNew = !presence.current.has(cid);
            presence.current.set(cid, Date.now());
            // greet newcomers so their counter is right immediately (debounced)
            if (isNew && cid !== clientId && Date.now() - lastBeat.current > 3000) window.setTimeout(() => beat(), 300 + Math.random() * 1200);
          }
          recount();
        }
      }),
    [world, slug, clientId, beat, recount],
  );

  // autoscroll
  useEffect(() => {
    const el = listRef.current;
    if (!el) return;
    if (el.scrollHeight - el.scrollTop - el.clientHeight < 120 || messages.length <= 50) el.scrollTop = el.scrollHeight;
  }, [messages, collapsed]);

  const { here, typers } = crowd;

  async function send(e: React.FormEvent) {
    e.preventDefault();
    const t = text.trim();
    if (!t || sending) return;
    setSending(true);
    setErr(null);
    try {
      const r = await api<{ message: ChatMessage }>("/api/community/chat", { body: { room: slug, text: t, clientId } });
      setMessages((cur) => mergeMessages(cur, [r.message]));
      setText("");
    } catch (e) {
      setErr(e instanceof ApiError && e.status === 401 ? "Sign in to chat" : (e as Error).message);
    } finally {
      setSending(false);
    }
  }

  function onType(v: string) {
    setText(v);
    if (v && Date.now() - lastTyping.current > 2500) {
      lastTyping.current = Date.now();
      void api("/api/community/chat/typing", { body: { room: slug, clientId } }).catch(() => {});
    }
  }

  async function del(id: string) {
    try {
      await api(`/api/community/chat?room=${encodeURIComponent(slug)}&id=${encodeURIComponent(id)}`, { method: "DELETE" });
      setMessages((cur) => cur.filter((m) => m.id !== id));
    } catch (e) {
      setErr((e as Error).message);
    }
  }

  const name = room?.profile.name ?? slug;
  if (collapsed)
    return (
      <button
        type="button"
        className="vtc-panel vtc-pill"
        onClick={() => {
          setCollapsed(false);
          setUnread(0);
        }}
        aria-label={`Open chat for ${name}`}
      >
        <ChatIcon /> Chat
        <span className="vtc-here">
          <span className="vtc-dot" /> {here} here
        </span>
        {unread > 0 && <span className="vtc-badge">{unread > 9 ? "9+" : unread}</span>}
      </button>
    );

  return (
    <section className="vtc-panel vtc-chat" aria-label={`Live chat: ${name}`}>
      <header className="vtc-chat-head">
        <ChatIcon />
        <span className="vtc-chat-title">{name}</span>
        <span className="vtc-here" title="Visitors in this room right now">
          <span className="vtc-dot" /> {here} here
        </span>
        <button type="button" className="vtc-iconbtn" onClick={() => setCollapsed(true)} aria-label="Collapse chat">
          ▾
        </button>
      </header>
      <ul className="vtc-chat-list" ref={listRef} aria-live="polite">
        {loaded && messages.length === 0 && <li className="vtc-muted" style={{ textAlign: "center", padding: "30px 8px", fontSize: 13 }}>No messages yet. Start the conversation.</li>}
        {messages.map((m) => (
          <li key={m.id} className={`vtc-msg${m.clientId === clientId ? " vtc-mine" : ""}`}>
            <span className="vtc-msg-name">{m.name}</span>
            <span className="vtc-msg-time">{timeAgo(m.createdAt)}</span>
            <div>{m.text}</div>
            {canModerate && (
              <button type="button" className="vtc-msg-del" onClick={() => del(m.id)} aria-label={`Delete message from ${m.name}`} title="Delete">
                ✕
              </button>
            )}
          </li>
        ))}
      </ul>
      <div className="vtc-typing" aria-live="polite">
        {typers.length > 0 && (
          <>
            <span>
              <i />
              <i />
              <i />
            </span>
            {typers.slice(0, 2).join(", ")}
            {typers.length > 2 ? ` +${typers.length - 2}` : ""} typing…
          </>
        )}
      </div>
      {viewer ? (
        <form className="vtc-chat-form" onSubmit={send}>
          <input
            className="vtc-input"
            value={text}
            onChange={(e) => onType(e.target.value)}
            placeholder={`Message ${name}…`}
            maxLength={CHAT_MAX}
            aria-label="Chat message"
            enterKeyHint="send"
            onKeyDown={(e) => e.stopPropagation()}
          />
          <button className="vtc-btn vtc-btn--screen vtc-btn--sm" style={{ minHeight: 40 }} disabled={sending || !text.trim()} type="submit">
            Send
          </button>
        </form>
      ) : (
        <div className="vtc-chat-form" style={{ justifyContent: "center", fontSize: 13 }}>
          <span>
            <SignInLink>Sign in</SignInLink>{" "}
            to chat — you can read along as a guest.
          </span>
        </div>
      )}
      {err && (
        <div className="vtc-error" style={{ padding: "0 10px 8px" }}>
          {err === "Sign in to chat" ? (
            <SignInLink>Sign in to chat</SignInLink>
          ) : (
            err
          )}
        </div>
      )}
    </section>
  );
}

function mergeMessages(a: ChatMessage[], b: ChatMessage[]): ChatMessage[] {
  const map = new Map<string, ChatMessage>();
  for (const m of [...a, ...b]) map.set(m.id, m);
  return [...map.values()].sort((x, y) => Date.parse(x.createdAt) - Date.parse(y.createdAt)).slice(-50);
}

function ChatIcon() {
  return (
    <svg width="18" height="18" viewBox="0 0 24 24" aria-hidden="true">
      <path d="M4 5.5Q4 4 5.6 4h12.8Q20 4 20 5.6v8.8q0 1.6-1.6 1.6H10l-4.5 3.6.5-3.6H5.6Q4 16 4 14.4Z" fill="none" stroke="currentColor" strokeWidth="2" strokeLinejoin="round" />
      <path d="M8 9h8M8 12h5" stroke="#72C6BD" strokeWidth="2" strokeLinecap="round" />
    </svg>
  );
}

const noopSubscribe = () => () => {};
