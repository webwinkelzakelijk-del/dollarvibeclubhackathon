"use client";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { LIMITS, type ConversationDetail, type GroupDetail, type Inbox, type Message } from "../shared";
import { api, clockTime, dayLabel, onPing, setSummary, timeAgo, type Target } from "./store";
import { Avatar } from "./Avatar";
import { BackIcon, BlockIcon, BotIcon, ChatIcon, CheckIcon, CloseIcon, GearIcon, GoIcon, GroupIcon, PinIcon, PlusIcon, SendIcon, TeamIcon } from "./icons";

type Tab = "messages" | "requests" | "groups" | "team";
type View = { kind: "list"; tab: Tab } | { kind: "dm"; id: string } | { kind: "group"; id: string } | { kind: "compose"; to?: string; toName?: string; roomSlug?: string; roomName?: string } | { kind: "new-group" } | { kind: "settings" };

export type RoomLite = { slug: string; name: string };

type Props = {
  mode: "panel" | "page";
  target: Target | null;
  targetNonce: number;
  onClose?: () => void;
  /** world: enter the room; page: navigate to its profile */
  onGoToRoom: (slug: string) => void;
  /** live rooms (for pinning in groups); fetched lazily when absent */
  rooms?: RoomLite[];
  currentRoom?: RoomLite | null;
  /** surface the view in the URL (page mode) */
  onViewChange?: (v: View) => void;
};

function toView(t: Target | null): View {
  if (!t) return { kind: "list", tab: "messages" };
  if (t.kind === "list") return { kind: "list", tab: t.tab ?? "messages" };
  return t as View;
}

/**
 * The whole inbox: conversations, requests + invites, private groups, team. Used by the world Hud panel
 * and by /me/inbox. Live updates come from private pings (onPing); while open it also re-syncs at most
 * every LIMITS.pollMs (20 s) as a fallback.
 */
export function InboxView(props: Props) {
  const { mode, target, targetNonce, onClose, onGoToRoom, currentRoom, onViewChange } = props;
  const [data, setData] = useState<Inbox | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [view, setViewState] = useState<View>(() => toView(target));
  // a new open request (profile action, people list) re-targets the view — adjusted during render
  const [seenNonce, setSeenNonce] = useState(targetNonce);
  if (seenNonce !== targetNonce) {
    setSeenNonce(targetNonce);
    if (target) setViewState(toView(target));
  }
  const setView = useCallback(
    (v: View) => {
      setViewState(v);
      onViewChange?.(v);
    },
    [onViewChange],
  );

  const load = useCallback(async () => {
    try {
      const d = await api<Inbox>("/api/connect/inbox");
      setData(d);
      setErr(null);
      setSummary({
        signedIn: true,
        me: d.me,
        counts: d.counts,
        teamRoomIds: d.teams.filter((t) => !t.isOwner).map((t) => t.roomId),
        hideOnline: d.settings.hideOnline,
      });
    } catch (e) {
      setErr((e as Error).message);
    }
  }, []);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- fetch on mount/subscribe; state is set after the request resolves
    void load();
    const t = window.setInterval(() => document.visibilityState === "visible" && void load(), LIMITS.pollMs);
    const off = onPing((p) => {
      if (p.k !== "typing" && p.k !== "read") void load();
    });
    return () => {
      clearInterval(t);
      off();
    };
  }, [load]);

  // compose to someone we already talk to -> show that conversation
  const existing = view.kind === "compose" && view.to && data ? data.conversations.find((c) => c.other.username === view.to) : undefined;
  const shown: View = existing ? { kind: "dm", id: existing.id } : view;

  const act = useCallback(
    async (url: string, body: unknown) => {
      try {
        await api(url, body);
        await load();
        return true;
      } catch (e) {
        setErr((e as Error).message);
        return false;
      }
    },
    [load],
  );

  const back = () => setView({ kind: "list", tab: view.kind === "group" || view.kind === "new-group" ? "groups" : "messages" });
  const goRoom = (slug: string) => {
    onGoToRoom(slug);
  };

  return (
    <div className={`vtm-inbox is-${mode}`}>
      {err && (
        <div className="vtm-err" role="alert">
          <span>{err}</span>
          <button type="button" onClick={() => setErr(null)} aria-label="Dismiss">
            <CloseIcon size={14} />
          </button>
        </div>
      )}
      {shown.kind === "list" && (
        <ListView
          data={data}
          tab={shown.tab}
          mode={mode}
          setTab={(tab) => setView({ kind: "list", tab })}
          open={setView}
          act={act}
          onClose={onClose}
          goRoom={goRoom}
          onError={setErr}
          reload={load}
        />
      )}
      {shown.kind === "dm" && <DmThread key={shown.id} id={shown.id} onBack={back} goRoom={goRoom} reload={load} onError={setErr} />}
      {shown.kind === "compose" && <Compose view={shown} data={data} onBack={back} open={setView} reload={load} onError={setErr} />}
      {shown.kind === "group" && (
        <GroupThread key={shown.id} id={shown.id} onBack={back} goRoom={goRoom} reload={load} onError={setErr} friends={data?.friends ?? []} currentRoom={currentRoom ?? null} />
      )}
      {shown.kind === "new-group" && <NewGroup data={data} onBack={back} open={setView} reload={load} onError={setErr} currentRoom={currentRoom ?? null} />}
      {shown.kind === "settings" && <Settings data={data} onBack={() => setView({ kind: "list", tab: "messages" })} act={act} />}
    </div>
  );
}

/* =================================== list =================================== */

function ListView({
  data,
  tab,
  mode,
  setTab,
  open,
  act,
  onClose,
  goRoom,
  onError,
  reload,
}: {
  data: Inbox | null;
  tab: Tab;
  mode: "panel" | "page";
  setTab: (t: Tab) => void;
  open: (v: View) => void;
  act: (url: string, body: unknown) => Promise<boolean>;
  onClose?: () => void;
  goRoom: (slug: string) => void;
  onError: (e: string) => void;
  reload: () => Promise<void>;
}) {
  const c = data?.counts;
  const tabs: { id: Tab; label: string; n: number }[] = [
    { id: "messages", label: "Messages", n: c?.messages ?? 0 },
    { id: "requests", label: "Requests", n: (c?.requests ?? 0) + (data?.teamInvites.length ?? 0) + (data?.groupInvites.length ?? 0) },
    { id: "groups", label: "Groups", n: c?.groups ?? 0 },
    { id: "team", label: "Team", n: 0 },
  ];
  return (
    <>
      <header className="vtm-head">
        <div className="vtm-head-title">
          <h2>Inbox</h2>
          {data && <span className="vtm-muted">@{data.me.username}</span>}
        </div>
        <div className="vtm-head-actions">
          {mode === "panel" && (
            <a className="vtm-icon-btn" href="/me/inbox" title="Open full inbox" aria-label="Open full inbox">
              <GoIcon size={17} />
            </a>
          )}
          <button type="button" className="vtm-icon-btn" onClick={() => open({ kind: "settings" })} title="Privacy & settings" aria-label="Privacy and settings">
            <GearIcon size={17} />
          </button>
          {onClose && (
            <button type="button" className="vtm-icon-btn" onClick={onClose} aria-label="Close inbox">
              <CloseIcon size={17} />
            </button>
          )}
        </div>
      </header>
      <nav className="vtm-tabs" role="tablist" aria-label="Inbox sections">
        {tabs.map((t) => (
          <button key={t.id} type="button" role="tab" aria-selected={tab === t.id} className={tab === t.id ? "is-on" : ""} onClick={() => setTab(t.id)}>
            {t.label}
            {t.n > 0 && <span className="vtm-pill">{t.n}</span>}
          </button>
        ))}
      </nav>
      <div className="vtm-scroll">
        {!data ? (
          <Skeleton />
        ) : tab === "messages" ? (
          <Messages data={data} open={open} />
        ) : tab === "requests" ? (
          <Requests data={data} act={act} open={open} />
        ) : tab === "groups" ? (
          <Groups data={data} act={act} open={open} goRoom={goRoom} />
        ) : (
          <Team data={data} goRoom={goRoom} onError={onError} reload={reload} act={act} />
        )}
      </div>
    </>
  );
}

function Skeleton() {
  return (
    <ul className="vtm-list" aria-busy>
      {[0, 1, 2].map((i) => (
        <li key={i} className="vtm-row is-skel">
          <span className="vtm-avatar" style={{ width: 40, height: 40 }} />
          <span className="vtm-skel-lines">
            <span />
            <span />
          </span>
        </li>
      ))}
    </ul>
  );
}

function Empty({ icon, title, children }: { icon: React.ReactNode; title: string; children?: React.ReactNode }) {
  return (
    <div className="vtm-empty">
      <span className="vtm-empty-icon">{icon}</span>
      <p className="vtm-empty-title">{title}</p>
      {children && <p className="vtm-muted">{children}</p>}
    </div>
  );
}

function Messages({ data, open }: { data: Inbox; open: (v: View) => void }) {
  return (
    <>
      <div className="vtm-toolbar">
        <button type="button" className="vtm-btn is-ghost" onClick={() => open({ kind: "compose" })}>
          <PlusIcon size={15} /> New message
        </button>
      </div>
      {data.conversations.length === 0 ? (
        <Empty icon={<ChatIcon size={26} />} title="No conversations yet">
          Open a room profile and choose <b>Message the owner</b>, or connect with people you meet in the district.
        </Empty>
      ) : (
        <ul className="vtm-list">
          {data.conversations.map((c) => (
            <li key={c.id}>
              <button type="button" className={`vtm-row${c.unread ? " is-unread" : ""}`} onClick={() => open({ kind: "dm", id: c.id })}>
                <Avatar name={c.other.displayName} seed={c.other.username} size={40} online={c.other.online} />
                <span className="vtm-row-main">
                  <span className="vtm-row-top">
                    <b className="vtm-name">{c.other.displayName}</b>
                    {c.room && <span className="vtm-chip is-teal">{c.room.name}</span>}
                    <span className="vtm-time">{c.last ? timeAgo(c.last.at) : ""}</span>
                  </span>
                  <span className="vtm-preview">
                    {c.blockedByMe ? (
                      <i>Blocked</i>
                    ) : c.last ? (
                      <>
                        {c.last.fromMe && <span className="vtm-muted">You: </span>}
                        {c.last.via === "agent" && <span className="vtm-agent-tag">agent</span>}
                        {c.last.text}
                      </>
                    ) : (
                      <i>No messages yet</i>
                    )}
                  </span>
                </span>
                {c.unread > 0 && <span className="vtm-count">{c.unread}</span>}
              </button>
            </li>
          ))}
        </ul>
      )}
    </>
  );
}

function Requests({ data, act, open }: { data: Inbox; act: (url: string, body: unknown) => Promise<boolean>; open: (v: View) => void }) {
  const [busy, setBusy] = useState<string | null>(null);
  const run = async (key: string, url: string, body: unknown) => {
    setBusy(key);
    await act(url, body);
    setBusy(null);
  };
  const nothing = !data.requests.incoming.length && !data.teamInvites.length && !data.groupInvites.length;
  return (
    <>
      {nothing && (
        <Empty icon={<CheckIcon size={26} />} title="You're all caught up">
          Connection requests, team invites and group invites show up here.
        </Empty>
      )}
      {data.requests.incoming.length > 0 && (
        <Section title="Connection requests">
          {data.requests.incoming.map((r) => (
            <li key={r.username} className="vtm-row is-static">
              <Avatar name={r.displayName} seed={r.username} size={40} />
              <span className="vtm-row-main">
                <b className="vtm-name">{r.displayName}</b>
                <span className="vtm-preview">@{r.username} wants to connect · {timeAgo(r.at)}</span>
              </span>
              <span className="vtm-row-actions">
                <button type="button" className="vtm-btn is-gold is-sm" disabled={!!busy} onClick={() => run(`a${r.username}`, "/api/connect/friends", { action: "accept", username: r.username })}>
                  Accept
                </button>
                <button type="button" className="vtm-btn is-ghost is-sm" disabled={!!busy} onClick={() => run(`d${r.username}`, "/api/connect/friends", { action: "decline", username: r.username })}>
                  Decline
                </button>
              </span>
            </li>
          ))}
        </Section>
      )}
      {data.teamInvites.length > 0 && (
        <Section title="Team invites">
          {data.teamInvites.map((t) => (
            <li key={t.roomSlug} className="vtm-row is-static">
              <span className="vtm-room-glyph">
                <TeamIcon size={20} />
              </span>
              <span className="vtm-row-main">
                <b className="vtm-name">{t.roomName}</b>
                <span className="vtm-preview">
                  {t.from.displayName} invited you as <b>{t.role}</b>
                </span>
              </span>
              <span className="vtm-row-actions">
                <button type="button" className="vtm-btn is-gold is-sm" disabled={!!busy} onClick={() => run(`t${t.roomSlug}`, "/api/connect/team", { action: "accept", roomSlug: t.roomSlug })}>
                  Join team
                </button>
                <button type="button" className="vtm-btn is-ghost is-sm" disabled={!!busy} onClick={() => run(`x${t.roomSlug}`, "/api/connect/team", { action: "decline", roomSlug: t.roomSlug })}>
                  Decline
                </button>
              </span>
            </li>
          ))}
        </Section>
      )}
      {data.groupInvites.length > 0 && (
        <Section title="Group invites">
          {data.groupInvites.map((g) => (
            <li key={g.id} className="vtm-row is-static">
              <Avatar name={g.name} seed={g.id} size={40} group />
              <span className="vtm-row-main">
                <b className="vtm-name">{g.name}</b>
                <span className="vtm-preview">{g.from ? `${g.from.displayName} invited you` : "You're invited"}</span>
              </span>
              <span className="vtm-row-actions">
                <button
                  type="button"
                  className="vtm-btn is-gold is-sm"
                  disabled={!!busy}
                  onClick={async () => {
                    setBusy(g.id);
                    if (await act(`/api/connect/groups/${g.id}`, { action: "accept" })) open({ kind: "group", id: g.id });
                    setBusy(null);
                  }}
                >
                  Join
                </button>
                <button type="button" className="vtm-btn is-ghost is-sm" disabled={!!busy} onClick={() => run(`gx${g.id}`, `/api/connect/groups/${g.id}`, { action: "decline" })}>
                  Decline
                </button>
              </span>
            </li>
          ))}
        </Section>
      )}
      {data.requests.outgoing.length > 0 && (
        <Section title="Sent requests">
          {data.requests.outgoing.map((r) => (
            <li key={r.username} className="vtm-row is-static">
              <Avatar name={r.displayName} seed={r.username} size={34} />
              <span className="vtm-row-main">
                <b className="vtm-name">{r.displayName}</b>
                <span className="vtm-preview">Waiting for @{r.username} · {timeAgo(r.at)}</span>
              </span>
              <button type="button" className="vtm-btn is-ghost is-sm" disabled={!!busy} onClick={() => run(`c${r.username}`, "/api/connect/friends", { action: "cancel", username: r.username })}>
                Cancel
              </button>
            </li>
          ))}
        </Section>
      )}
      <Section title={`Your connections${data.friends.length ? ` · ${data.friends.length}` : ""}`}>
        {data.friends.length === 0 ? (
          <li className="vtm-note">No connections yet. Use “Connect” on a profile or in People here now.</li>
        ) : (
          data.friends.map((f) => (
            <li key={f.username} className="vtm-row is-static">
              <Avatar name={f.displayName} seed={f.username} size={34} online={f.online} />
              <span className="vtm-row-main">
                <b className="vtm-name">{f.displayName}</b>
                <span className="vtm-preview">@{f.username}</span>
              </span>
              <span className="vtm-row-actions">
                <button type="button" className="vtm-btn is-ghost is-sm" onClick={() => open({ kind: "compose", to: f.username, toName: f.displayName })}>
                  Message
                </button>
                <button
                  type="button"
                  className="vtm-icon-btn is-sm"
                  title={`Remove connection with ${f.displayName}`}
                  aria-label={`Remove connection with ${f.displayName}`}
                  disabled={!!busy}
                  onClick={() => window.confirm(`Remove ${f.displayName} from your connections?`) && run(`r${f.username}`, "/api/connect/friends", { action: "remove", username: f.username })}
                >
                  <CloseIcon size={14} />
                </button>
              </span>
            </li>
          ))
        )}
      </Section>
    </>
  );
}

function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section className="vtm-section">
      <h3>{title}</h3>
      <ul className="vtm-list">{children}</ul>
    </section>
  );
}

function Groups({ data, act, open, goRoom }: { data: Inbox; act: (url: string, body: unknown) => Promise<boolean>; open: (v: View) => void; goRoom: (slug: string) => void }) {
  return (
    <>
      <div className="vtm-toolbar">
        <button type="button" className="vtm-btn is-ghost" onClick={() => open({ kind: "new-group" })}>
          <PlusIcon size={15} /> New group
        </button>
      </div>
      {data.groupInvites.map((g) => (
        <div key={g.id} className="vtm-invite-card">
          <GroupIcon size={18} />
          <span>
            <b>{g.name}</b> — {g.from ? `${g.from.displayName} invited you` : "you're invited"}
          </span>
          <button type="button" className="vtm-btn is-gold is-sm" onClick={async () => (await act(`/api/connect/groups/${g.id}`, { action: "accept" })) && open({ kind: "group", id: g.id })}>
            Join
          </button>
        </div>
      ))}
      {data.groups.length === 0 ? (
        <Empty icon={<GroupIcon size={26} />} title="No private groups yet">
          Start one with your connections — “Our launch squad”, “AI builders Belgium” — and pin the rooms you care about.
        </Empty>
      ) : (
        <ul className="vtm-list">
          {data.groups.map((g) => (
            <li key={g.id}>
              <div className={`vtm-row${g.unread ? " is-unread" : ""}`} role="button" tabIndex={0} onClick={() => open({ kind: "group", id: g.id })} onKeyDown={(e) => e.key === "Enter" && open({ kind: "group", id: g.id })}>
                <Avatar name={g.name} seed={g.id} size={40} group />
                <span className="vtm-row-main">
                  <span className="vtm-row-top">
                    <b className="vtm-name">{g.name}</b>
                    <span className="vtm-muted vtm-small">{g.members} members</span>
                    <span className="vtm-time">{g.last ? timeAgo(g.last.at) : ""}</span>
                  </span>
                  <span className="vtm-preview">{g.last ? `${g.last.from}: ${g.last.text}` : g.about || <i>Say hello to the group</i>}</span>
                  {g.pinned.length > 0 && (
                    <span className="vtm-pins">
                      {g.pinned.map((p) => (
                        <button
                          key={p.slug}
                          type="button"
                          className="vtm-chip is-gold is-btn"
                          onClick={(e) => {
                            e.stopPropagation();
                            goRoom(p.slug);
                          }}
                          title={`Go to ${p.name}`}
                        >
                          <PinIcon size={11} /> {p.name}
                        </button>
                      ))}
                    </span>
                  )}
                </span>
                {g.unread > 0 && <span className="vtm-count">{g.unread}</span>}
              </div>
            </li>
          ))}
        </ul>
      )}
    </>
  );
}

function Team({ data, goRoom, onError, reload, act }: { data: Inbox; goRoom: (slug: string) => void; onError: (e: string) => void; reload: () => Promise<void>; act: (url: string, body: unknown) => Promise<boolean> }) {
  const own = data.teams.find((t) => t.isOwner);
  const others = data.teams.filter((t) => !t.isOwner);
  return (
    <>
      {own ? <InviteTeammate room={own} onError={onError} reload={reload} /> : null}
      <Section title="Your teams">
        {data.teams.length === 0 ? (
          <li className="vtm-note">When a room owner invites you as a teammate and you accept, the room shows up here and you receive its notifications.</li>
        ) : (
          data.teams.map((t) => (
            <li key={t.roomSlug} className="vtm-row is-static">
              <span className="vtm-room-glyph">
                <TeamIcon size={20} />
              </span>
              <span className="vtm-row-main">
                <b className="vtm-name">{t.roomName}</b>
                <span className="vtm-preview">
                  {t.isOwner ? "You own this room" : t.role}
                  {!t.live && " · not on the map yet"}
                </span>
              </span>
              <span className="vtm-row-actions">
                {t.live && (
                  <button type="button" className="vtm-btn is-ghost is-sm" onClick={() => goRoom(t.roomSlug)}>
                    Go to
                  </button>
                )}
                {!t.isOwner && (
                  <button
                    type="button"
                    className="vtm-icon-btn is-sm"
                    title="Leave this team"
                    aria-label={`Leave the ${t.roomName} team`}
                    onClick={() => window.confirm(`Leave the ${t.roomName} team?`) && act("/api/connect/team", { action: "decline", roomSlug: t.roomSlug })}
                  >
                    <CloseIcon size={14} />
                  </button>
                )}
              </span>
            </li>
          ))
        )}
      </Section>
      {others.length > 0 && (
        <Section title="Team activity">
          {data.teamActivity.length === 0 ? (
            <li className="vtm-note">Votes, approvals, launches and guestbook signatures of your team rooms appear here.</li>
          ) : (
            data.teamActivity.map((a) => (
              <li key={a.id} className="vtm-activity">
                <span className="vtm-activity-dot" />
                <span>
                  <b>{a.roomName}</b> · {a.text}
                </span>
                <span className="vtm-time">{timeAgo(a.at)}</span>
              </li>
            ))
          )}
        </Section>
      )}
    </>
  );
}

export function InviteTeammate({ room, onError, reload, compact = false }: { room: { roomSlug: string; roomName: string }; onError: (e: string) => void; reload: () => Promise<void> | void; compact?: boolean }) {
  const [username, setUsername] = useState("");
  const [role, setRole] = useState("");
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState<string | null>(null);
  const [hints, setHints] = useState<{ username: string; displayName: string }[]>([]);
  useEffect(() => {
    const q = username.trim().replace(/^@/, "");
    if (q.length < 2) return;
    const t = window.setTimeout(() => {
      api<{ users: { username: string; displayName: string }[] }>(`/api/connect/users?q=${encodeURIComponent(q)}`)
        .then((r) => setHints(r.users.filter((u) => u.username !== q)))
        .catch(() => setHints([]));
    }, 250);
    return () => clearTimeout(t);
  }, [username]);
  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!username.trim()) return;
    setBusy(true);
    setDone(null);
    try {
      const r = await api<{ status: string; user: { displayName: string } }>("/api/connect/team", { action: "invite", username: username.trim(), role: role.trim() || undefined });
      setDone(r.status === "accepted" ? `${r.user.displayName} is already on your team.` : `Invite sent to ${r.user.displayName}.`);
      setUsername("");
      setRole("");
      await reload();
    } catch (err) {
      onError((err as Error).message);
    } finally {
      setBusy(false);
    }
  };
  return (
    <form className={`vtm-card vtm-form${compact ? " is-compact" : ""}`} onSubmit={submit}>
      <p className="vtm-card-title">
        <TeamIcon size={16} /> Invite a collaborator to <b>{room.roomName}</b>
      </p>
      <div className="vtm-form-row">
        <label className="vtm-field">
          <span>Username</span>
          <input value={username} onChange={(e) => setUsername(e.target.value)} placeholder="@username" autoComplete="off" maxLength={60} list={`vtm-hints-${room.roomSlug}`} required />
          <datalist id={`vtm-hints-${room.roomSlug}`}>
            {(username.trim().replace(/^@/, "").length < 2 ? [] : hints).map((h) => (
              <option key={h.username} value={h.username}>
                {h.displayName}
              </option>
            ))}
          </datalist>
        </label>
        <label className="vtm-field">
          <span>Role</span>
          <input value={role} onChange={(e) => setRole(e.target.value)} placeholder="Teammate" maxLength={LIMITS.roleMax} />
        </label>
        <button type="submit" className="vtm-btn is-gold" disabled={busy || !username.trim()}>
          {busy ? "Sending…" : "Invite"}
        </button>
      </div>
      {done && (
        <p className="vtm-ok" role="status">
          <CheckIcon size={14} /> {done}
        </p>
      )}
      <p className="vtm-muted vtm-small">Teammates appear on your public profile under “Team” and receive the room’s notifications. Ownership and drafts stay with you.</p>
    </form>
  );
}

/* ================================= messages ================================= */

function MessageList({ messages, group = false, seenAt, typing }: { messages: Message[]; group?: boolean; seenAt?: string | null; typing?: string | null }) {
  const end = useRef<HTMLDivElement>(null);
  const lastId = messages[messages.length - 1]?.id;
  useEffect(() => {
    end.current?.scrollIntoView({ block: "end" });
  }, [lastId, typing]);
  const lastMine = [...messages].reverse().find((m) => m.fromMe);
  const days = messages.map((m) => dayLabel(m.at));
  return (
    <div className="vtm-msgs" aria-live="polite">
      {messages.map((m, i) => {
        const day = days[i];
        const showDay = i === 0 || day !== days[i - 1];
        const prev = messages[i - 1];
        const grouped = !showDay && prev && prev.fromMe === m.fromMe && prev.sender?.username === m.sender?.username && Date.parse(m.at) - Date.parse(prev.at) < 5 * 60_000;
        return (
          <div key={m.id}>
            {showDay && <div className="vtm-day">{day}</div>}
            <div className={`vtm-msg${m.fromMe ? " is-me" : ""}${grouped ? " is-grouped" : ""}`}>
              {group && !m.fromMe && !grouped && m.sender && <span className="vtm-msg-from">{m.sender.displayName}</span>}
              <div className="vtm-bubble">{m.text}</div>
              <span className="vtm-msg-meta">
                {m.via === "agent" && (
                  <span className="vtm-agent-tag" title="Sent by this member's AI agent">
                    <BotIcon size={11} /> via agent
                  </span>
                )}
                {clockTime(m.at)}
                {!group && m.id === lastMine?.id && seenAt && Date.parse(seenAt) >= Date.parse(m.at) && <span className="vtm-seen"> · Seen</span>}
              </span>
            </div>
          </div>
        );
      })}
      {typing && (
        <div className="vtm-msg">
          <div className="vtm-bubble vtm-typing" aria-label={`${typing} is typing`}>
            <i />
            <i />
            <i />
          </div>
        </div>
      )}
      <div ref={end} />
    </div>
  );
}

function Composer({ onSend, onTyping, disabled, placeholder, autoFocus = true }: { onSend: (text: string) => Promise<boolean>; onTyping?: () => void; disabled?: boolean; placeholder: string; autoFocus?: boolean }) {
  const [text, setText] = useState("");
  const [busy, setBusy] = useState(false);
  const lastTyping = useRef(0);
  const ref = useRef<HTMLTextAreaElement>(null);
  useEffect(() => {
    if (autoFocus && window.matchMedia("(pointer: fine)").matches) ref.current?.focus();
  }, [autoFocus]);
  const send = async () => {
    const t = text.trim();
    if (!t || busy) return;
    setBusy(true);
    if (await onSend(t)) setText("");
    setBusy(false);
    ref.current?.focus();
  };
  const left = LIMITS.messageMax - text.length;
  return (
    <form
      className="vtm-composer"
      onSubmit={(e) => {
        e.preventDefault();
        void send();
      }}
    >
      <textarea
        ref={ref}
        value={text}
        rows={1}
        maxLength={LIMITS.messageMax}
        disabled={disabled}
        placeholder={placeholder}
        aria-label={placeholder}
        onChange={(e) => {
          setText(e.target.value);
          if (onTyping && Date.now() - lastTyping.current > 3000) {
            lastTyping.current = Date.now();
            onTyping();
          }
        }}
        onKeyDown={(e) => {
          if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) {
            e.preventDefault();
            void send();
          }
        }}
      />
      {left < 200 && <span className={`vtm-left${left < 0 ? " is-over" : ""}`}>{left}</span>}
      <button type="submit" className="vtm-send" disabled={disabled || busy || !text.trim()} aria-label="Send">
        <SendIcon size={18} />
      </button>
    </form>
  );
}

function DmThread({ id, onBack, goRoom, reload, onError }: { id: string; onBack: () => void; goRoom: (slug: string) => void; reload: () => Promise<void>; onError: (e: string) => void }) {
  const [d, setD] = useState<ConversationDetail | null>(null);
  const [older, setOlder] = useState<Message[]>([]);
  const [typingNow, setTypingNow] = useState(false);
  const typingTimer = useRef(0);
  const [menu, setMenu] = useState(false);
  const readFor = useRef<string | null>(null);

  const load = useCallback(async () => {
    try {
      const x = await api<ConversationDetail>(`/api/connect/conversations/${id}`);
      setD(x);
      const last = x.messages[x.messages.length - 1];
      if (last && !last.fromMe && readFor.current !== last.id && document.visibilityState === "visible") {
        readFor.current = last.id;
        await api(`/api/connect/conversations/${id}/read`, {}).catch(() => {});
        void reload();
      }
    } catch (e) {
      onError((e as Error).message);
    }
  }, [id, reload, onError]);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- fetch on mount/subscribe; state is set after the request resolves
    void load();
    const t = window.setInterval(() => document.visibilityState === "visible" && void load(), LIMITS.pollMs);
    const off = onPing((p) => {
      if (p.c !== id) return;
      clearTimeout(typingTimer.current);
      if (p.k === "typing") {
        setTypingNow(true);
        typingTimer.current = window.setTimeout(() => setTypingNow(false), 5000);
      } else {
        if (p.k === "dm") setTypingNow(false);
        void load();
      }
    });
    const onVis = () => document.visibilityState === "visible" && void load();
    document.addEventListener("visibilitychange", onVis);
    return () => {
      clearInterval(t);
      off();
      document.removeEventListener("visibilitychange", onVis);
    };
  }, [id, load]);


  const loadOlder = async () => {
    const first = (older[0] ?? d?.messages[0])?.at;
    if (!first) return;
    const x = await api<ConversationDetail>(`/api/connect/conversations/${id}?before=${encodeURIComponent(first)}`);
    setOlder((o) => [...x.messages, ...o]);
    if (!x.hasMore) setD((prev) => (prev ? { ...prev, hasMore: false } : prev));
  };

  const all = useMemo(() => {
    const ids = new Set((d?.messages ?? []).map((m) => m.id));
    return [...older.filter((m) => !ids.has(m.id)), ...(d?.messages ?? [])];
  }, [older, d]);

  const relation = async (url: string, body: unknown, confirmText?: string) => {
    if (confirmText && !window.confirm(confirmText)) return;
    setMenu(false);
    try {
      await api(url, body);
      await load();
      await reload();
    } catch (e) {
      onError((e as Error).message);
    }
  };

  const typing = typingNow && d ? d.other.displayName : null;
  return (
    <>
      <header className="vtm-head is-thread">
        <button type="button" className="vtm-icon-btn" onClick={onBack} aria-label="Back to inbox">
          <BackIcon size={18} />
        </button>
        {d ? (
          <>
            <Avatar name={d.other.displayName} seed={d.other.username} size={36} online={d.other.online} />
            <div className="vtm-head-title">
              <h2>{d.other.displayName}</h2>
              <span className="vtm-muted vtm-small">
                {typing ? <span className="vtm-teal">typing…</span> : d.other.online ? <span className="vtm-teal">online</span> : `@${d.other.username}`}
                {d.room && (
                  <>
                    {" · "}
                    <button type="button" className="vtm-link" onClick={() => goRoom(d.room!.slug)}>
                      {d.room.name}
                    </button>
                  </>
                )}
              </span>
            </div>
            <div className="vtm-menu-wrap">
              <button type="button" className="vtm-icon-btn" aria-label="Conversation options" aria-expanded={menu} onClick={() => setMenu((m) => !m)}>
                <span className="vtm-dots">⋯</span>
              </button>
              {menu && (
                <div className="vtm-menu" role="menu">
                  {d.other.friend === "none" && (
                    <button type="button" role="menuitem" onClick={() => relation("/api/connect/friends", { action: "request", username: d.other.username })}>
                      Connect with {d.other.displayName}
                    </button>
                  )}
                  {d.other.friend === "incoming" && (
                    <button type="button" role="menuitem" onClick={() => relation("/api/connect/friends", { action: "accept", username: d.other.username })}>
                      Accept connection request
                    </button>
                  )}
                  {d.other.friend === "friends" && (
                    <button type="button" role="menuitem" onClick={() => relation("/api/connect/friends", { action: "remove", username: d.other.username }, `Remove ${d.other.displayName} from your connections?`)}>
                      Remove connection
                    </button>
                  )}
                  {d.blockedByMe ? (
                    <button type="button" role="menuitem" onClick={() => relation("/api/connect/block", { username: d.other.username, blocked: false })}>
                      Unblock
                    </button>
                  ) : (
                    <button
                      type="button"
                      role="menuitem"
                      className="is-danger"
                      onClick={() => relation("/api/connect/block", { username: d.other.username, blocked: true }, `Block ${d.other.displayName}? They won't be able to message you, invite you or see you online.`)}
                    >
                      <BlockIcon size={14} /> Block
                    </button>
                  )}
                </div>
              )}
            </div>
          </>
        ) : (
          <div className="vtm-head-title">
            <h2>Loading…</h2>
          </div>
        )}
      </header>
      <div className="vtm-scroll is-thread">
        {d?.hasMore && (
          <button type="button" className="vtm-btn is-ghost is-sm vtm-older" onClick={() => void loadOlder()}>
            Load earlier messages
          </button>
        )}
        {d && all.length === 0 && <Empty icon={<ChatIcon size={26} />} title="Say hello" />}
        {d && <MessageList messages={all} seenAt={d.otherReadAt} typing={typing} />}
      </div>
      {d && (
        <>
          {d.blockedByMe ? (
            <p className="vtm-blocked-note">You blocked this member. Unblock them to send messages.</p>
          ) : !d.canSend ? (
            <p className="vtm-blocked-note">You can’t reply in this conversation.</p>
          ) : (
            <Composer
              placeholder={`Message ${d.other.displayName}`}
              onTyping={() => void api(`/api/connect/conversations/${id}/typing`, {}).catch(() => {})}
              onSend={async (text) => {
                try {
                  const r = await api<{ message: Message }>(`/api/connect/conversations/${id}`, { text });
                  setD((prev) => (prev ? { ...prev, messages: [...prev.messages, r.message] } : prev));
                  void reload();
                  return true;
                } catch (e) {
                  onError((e as Error).message);
                  return false;
                }
              }}
            />
          )}
        </>
      )}
    </>
  );
}

function Compose({
  view,
  data,
  onBack,
  open,
  reload,
  onError,
}: {
  view: Extract<View, { kind: "compose" }>;
  data: Inbox | null;
  onBack: () => void;
  open: (v: View) => void;
  reload: () => Promise<void>;
  onError: (e: string) => void;
}) {
  // No recipient yet: pick one of my connections.
  if (!view.to && !view.roomSlug) {
    return (
      <>
        <header className="vtm-head is-thread">
          <button type="button" className="vtm-icon-btn" onClick={onBack} aria-label="Back to inbox">
            <BackIcon size={18} />
          </button>
          <div className="vtm-head-title">
            <h2>New message</h2>
          </div>
        </header>
        <div className="vtm-scroll">
          {!data ? (
            <Skeleton />
          ) : data.friends.length === 0 ? (
            <Empty icon={<ChatIcon size={26} />} title="No connections yet">
              You can message your connections and any room owner (open their profile → <b>Message the owner</b>).
            </Empty>
          ) : (
            <Section title="Your connections">
              {data.friends.map((f) => (
                <li key={f.username}>
                  <button type="button" className="vtm-row" onClick={() => open({ kind: "compose", to: f.username, toName: f.displayName })}>
                    <Avatar name={f.displayName} seed={f.username} size={36} online={f.online} />
                    <span className="vtm-row-main">
                      <b className="vtm-name">{f.displayName}</b>
                      <span className="vtm-preview">@{f.username}</span>
                    </span>
                  </button>
                </li>
              ))}
            </Section>
          )}
        </div>
      </>
    );
  }
  // wait for the inbox before offering a composer: an existing conversation replaces this view (no lost text)
  if (view.to && !data)
    return (
      <div className="vtm-scroll">
        <Skeleton />
      </div>
    );
  const title = view.roomSlug ? `Message the owner` : `Message ${view.toName ?? `@${view.to}`}`;
  return (
    <>
      <header className="vtm-head is-thread">
        <button type="button" className="vtm-icon-btn" onClick={onBack} aria-label="Back to inbox">
          <BackIcon size={18} />
        </button>
        <Avatar name={view.toName ?? view.roomName ?? view.to ?? "?"} seed={view.to ?? view.roomSlug ?? ""} size={36} />
        <div className="vtm-head-title">
          <h2>{title}</h2>
          <span className="vtm-muted vtm-small">{view.roomSlug ? `${view.toName ? `${view.toName} · ` : ""}${view.roomName ?? view.roomSlug}` : `@${view.to}`}</span>
        </div>
      </header>
      <div className="vtm-scroll is-thread">
        <Empty icon={<ChatIcon size={26} />} title={view.roomSlug ? "Your message goes to the owner's private inbox" : "Start the conversation"}>
          Messages are private between the two of you. Be clear and kind — owners can block senders.
        </Empty>
      </div>
      <Composer
        placeholder={view.roomSlug ? `Write to ${view.roomName ?? "the owner"}` : `Message ${view.toName ?? view.to}`}
        onSend={async (text) => {
          try {
            const r = await api<{ conversationId: string }>("/api/connect/messages", view.roomSlug ? { roomSlug: view.roomSlug, text } : { to: view.to, text });
            await reload();
            open({ kind: "dm", id: r.conversationId });
            return true;
          } catch (e) {
            onError((e as Error).message);
            return false;
          }
        }}
      />
    </>
  );
}

/* ================================== groups ================================== */

function useLiveRooms(enabled: boolean): RoomLite[] {
  const [rooms, setRooms] = useState<RoomLite[]>([]);
  useEffect(() => {
    if (!enabled) return;
    fetch("/api/world")
      .then((r) => r.json())
      .then((list: { slug: string; profile: { name: string } }[] | { rooms?: { slug: string; profile: { name: string } }[] }) => {
        const arr = Array.isArray(list) ? list : (list.rooms ?? []);
        setRooms(arr.map((r) => ({ slug: r.slug, name: r.profile.name })).sort((a, b) => a.name.localeCompare(b.name)));
      })
      .catch(() => {});
  }, [enabled]);
  return rooms;
}

function GroupThread({
  id,
  onBack,
  goRoom,
  reload,
  onError,
  friends,
  currentRoom,
}: {
  id: string;
  onBack: () => void;
  goRoom: (slug: string) => void;
  reload: () => Promise<void>;
  onError: (e: string) => void;
  friends: Inbox["friends"];
  currentRoom: RoomLite | null;
}) {
  const [d, setD] = useState<GroupDetail | null>(null);
  const [info, setInfo] = useState(false);
  const [pinPick, setPinPick] = useState(false);
  const rooms = useLiveRooms(pinPick);
  const readFor = useRef<string | null>(null);

  const load = useCallback(async () => {
    try {
      const x = await api<GroupDetail>(`/api/connect/groups/${id}`);
      setD(x);
      const last = x.messages[x.messages.length - 1];
      if (x.unread > 0 && last && readFor.current !== last.id && document.visibilityState === "visible") {
        readFor.current = last.id;
        await api(`/api/connect/groups/${id}`, { action: "read" }).catch(() => {});
        void reload();
      }
    } catch (e) {
      onError((e as Error).message);
      onBack();
    }
  }, [id, reload, onError, onBack]);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- fetch on mount/subscribe; state is set after the request resolves
    void load();
    const t = window.setInterval(() => document.visibilityState === "visible" && void load(), LIMITS.pollMs);
    const off = onPing((p) => p.g === id && void load());
    return () => {
      clearInterval(t);
      off();
    };
  }, [id, load]);

  const post = async (body: unknown, confirmText?: string) => {
    if (confirmText && !window.confirm(confirmText)) return false;
    try {
      await api(`/api/connect/groups/${id}`, body);
      await load();
      return true;
    } catch (e) {
      onError((e as Error).message);
      return false;
    }
  };

  const inGroup = new Set((d?.memberList ?? []).map((m) => m.username));
  const invitable = friends.filter((f) => !inGroup.has(f.username));
  const pinnedSlugs = new Set((d?.pinned ?? []).map((p) => p.slug));

  return (
    <>
      <header className="vtm-head is-thread">
        <button type="button" className="vtm-icon-btn" onClick={onBack} aria-label="Back to groups">
          <BackIcon size={18} />
        </button>
        {d && <Avatar name={d.name} seed={d.id} size={36} group />}
        <div className="vtm-head-title">
          <h2>{d?.name ?? "Loading…"}</h2>
          {d && (
            <span className="vtm-muted vtm-small">
              {d.members} members · {d.memberList.filter((m) => m.online && m.status === "active").length} online
            </span>
          )}
        </div>
        <button type="button" className={`vtm-icon-btn${info ? " is-on" : ""}`} onClick={() => setInfo((v) => !v)} aria-label="Group info" aria-expanded={info}>
          <GroupIcon size={18} />
        </button>
      </header>
      {d && (d.pinned.length > 0 || currentRoom) && (
        <div className="vtm-pinbar">
          {d.pinned.map((p) => (
            <button key={p.slug} type="button" className="vtm-chip is-gold is-btn" onClick={() => goRoom(p.slug)} title={`Go to ${p.name}`}>
              <PinIcon size={11} /> {p.name}
            </button>
          ))}
          {currentRoom && !pinnedSlugs.has(currentRoom.slug) && d.pinned.length < LIMITS.groupPinsMax && (
            <button type="button" className="vtm-chip is-btn is-dashed" onClick={() => void post({ action: "pin", slug: currentRoom.slug })}>
              <PlusIcon size={11} /> Pin {currentRoom.name}
            </button>
          )}
        </div>
      )}
      {info && d ? (
        <div className="vtm-scroll">
          {d.about && <p className="vtm-about">{d.about}</p>}
          <Section title="Pinned rooms">
            {d.pinned.map((p) => (
              <li key={p.slug} className="vtm-row is-static">
                <span className="vtm-room-glyph">
                  <PinIcon size={18} />
                </span>
                <span className="vtm-row-main">
                  <b className="vtm-name">{p.name}</b>
                </span>
                <span className="vtm-row-actions">
                  <button type="button" className="vtm-btn is-ghost is-sm" onClick={() => goRoom(p.slug)}>
                    Go to
                  </button>
                  <button type="button" className="vtm-icon-btn is-sm" aria-label={`Unpin ${p.name}`} onClick={() => void post({ action: "unpin", slug: p.slug })}>
                    <CloseIcon size={14} />
                  </button>
                </span>
              </li>
            ))}
            {d.pinned.length < LIMITS.groupPinsMax && (
              <li className="vtm-row is-static">
                {pinPick ? (
                  <select
                    className="vtm-select"
                    defaultValue=""
                    aria-label="Pick a room to pin"
                    onChange={(e) => e.target.value && void post({ action: "pin", slug: e.target.value }).then(() => setPinPick(false))}
                  >
                    <option value="">{rooms.length ? "Choose a room to pin…" : "Loading rooms…"}</option>
                    {rooms
                      .filter((r) => !pinnedSlugs.has(r.slug))
                      .map((r) => (
                        <option key={r.slug} value={r.slug}>
                          {r.name}
                        </option>
                      ))}
                  </select>
                ) : (
                  <button type="button" className="vtm-btn is-ghost is-sm" onClick={() => setPinPick(true)}>
                    <PinIcon size={14} /> Pin a room
                  </button>
                )}
              </li>
            )}
          </Section>
          <Section title={`Members · ${d.members}`}>
            {d.memberList.map((m) => (
              <li key={m.username} className="vtm-row is-static">
                <Avatar name={m.displayName} seed={m.username} size={32} online={m.status === "active" ? m.online : undefined} />
                <span className="vtm-row-main">
                  <b className="vtm-name">{m.displayName}</b>
                  <span className="vtm-preview">
                    @{m.username}
                    {m.role === "owner" && " · owner"}
                    {m.status === "invited" && " · invited"}
                  </span>
                </span>
              </li>
            ))}
          </Section>
          {invitable.length > 0 && (
            <Section title="Invite connections">
              {invitable.map((f) => (
                <li key={f.username} className="vtm-row is-static">
                  <Avatar name={f.displayName} seed={f.username} size={32} />
                  <span className="vtm-row-main">
                    <b className="vtm-name">{f.displayName}</b>
                  </span>
                  <button type="button" className="vtm-btn is-ghost is-sm" onClick={() => void post({ action: "invite", username: f.username })}>
                    Invite
                  </button>
                </li>
              ))}
            </Section>
          )}
          <div className="vtm-toolbar">
            <button type="button" className="vtm-btn is-ghost is-danger" onClick={async () => (await post({ action: "leave" }, `Leave ${d.name}?`)) && (await reload(), onBack())}>
              Leave group
            </button>
          </div>
        </div>
      ) : (
        <>
          <div className="vtm-scroll is-thread">
            {d && d.messages.length === 0 && (
              <Empty icon={<GroupIcon size={26} />} title={`Welcome to ${d.name}`}>
                {d.about || "Say hello, share a room worth visiting, plan your next launch."}
              </Empty>
            )}
            {d && <MessageList messages={d.messages} group />}
          </div>
          {d && (
            <Composer
              placeholder={`Message ${d.name}`}
              onSend={async (text) => {
                try {
                  const r = await api<{ message: Message }>(`/api/connect/groups/${id}/messages`, { text });
                  setD((prev) => (prev ? { ...prev, messages: [...prev.messages, r.message] } : prev));
                  void reload();
                  return true;
                } catch (e) {
                  onError((e as Error).message);
                  return false;
                }
              }}
            />
          )}
        </>
      )}
    </>
  );
}

function NewGroup({ data, onBack, open, reload, onError, currentRoom }: { data: Inbox | null; onBack: () => void; open: (v: View) => void; reload: () => Promise<void>; onError: (e: string) => void; currentRoom: RoomLite | null }) {
  const [name, setName] = useState("");
  const [about, setAbout] = useState("");
  const [pick, setPick] = useState<Set<string>>(new Set());
  const [pinHere, setPinHere] = useState(!!currentRoom);
  const [busy, setBusy] = useState(false);
  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    try {
      const r = await api<{ id: string }>("/api/connect/groups", { name, about, invite: [...pick], pinned: pinHere && currentRoom ? [currentRoom.slug] : [] });
      await reload();
      open({ kind: "group", id: r.id });
    } catch (err) {
      onError((err as Error).message);
    } finally {
      setBusy(false);
    }
  };
  return (
    <>
      <header className="vtm-head is-thread">
        <button type="button" className="vtm-icon-btn" onClick={onBack} aria-label="Back to groups">
          <BackIcon size={18} />
        </button>
        <div className="vtm-head-title">
          <h2>New private group</h2>
        </div>
      </header>
      <form className="vtm-scroll vtm-form" onSubmit={submit}>
        <label className="vtm-field">
          <span>Name</span>
          <input value={name} onChange={(e) => setName(e.target.value)} placeholder="Our launch squad" maxLength={LIMITS.groupNameMax} required autoFocus />
        </label>
        <label className="vtm-field">
          <span>What’s it for? (optional)</span>
          <input value={about} onChange={(e) => setAbout(e.target.value)} placeholder="AI builders in Belgium, launching together" maxLength={LIMITS.groupAboutMax} />
        </label>
        {currentRoom && (
          <label className="vtm-check">
            <input type="checkbox" checked={pinHere} onChange={(e) => setPinHere(e.target.checked)} />
            <span>
              Pin <b>{currentRoom.name}</b> to the group
            </span>
          </label>
        )}
        <fieldset className="vtm-fieldset">
          <legend>Invite connections</legend>
          {!data?.friends.length ? (
            <p className="vtm-muted vtm-small">You can invite connections once you have some — groups are private and invite-only.</p>
          ) : (
            data.friends.map((f) => (
              <label key={f.username} className="vtm-check">
                <input
                  type="checkbox"
                  checked={pick.has(f.username)}
                  onChange={(e) =>
                    setPick((s) => {
                      const n = new Set(s);
                      if (e.target.checked) n.add(f.username);
                      else n.delete(f.username);
                      return n;
                    })
                  }
                />
                <Avatar name={f.displayName} seed={f.username} size={26} online={f.online} />
                <span>{f.displayName}</span>
              </label>
            ))
          )}
        </fieldset>
        <button type="submit" className="vtm-btn is-gold is-block" disabled={busy || !name.trim()}>
          {busy ? "Creating…" : "Create group"}
        </button>
      </form>
    </>
  );
}

/* ================================= settings ================================= */

function Settings({ data, onBack, act }: { data: Inbox | null; onBack: () => void; act: (url: string, body: unknown) => Promise<boolean> }) {
  return (
    <>
      <header className="vtm-head is-thread">
        <button type="button" className="vtm-icon-btn" onClick={onBack} aria-label="Back to inbox">
          <BackIcon size={18} />
        </button>
        <div className="vtm-head-title">
          <h2>Privacy</h2>
        </div>
      </header>
      <div className="vtm-scroll">
        {data && (
          <>
            <label className="vtm-switch">
              <input type="checkbox" checked={data.settings.hideOnline} onChange={(e) => void act("/api/connect/settings", { hideOnline: e.target.checked })} />
              <span className="vtm-switch-ui" aria-hidden />
              <span>
                <b>Hide my online status</b>
                <span className="vtm-muted vtm-small">You won’t appear in “People here now” and others won’t see you online.</span>
              </span>
            </label>
            <Section title="Blocked members">
              {data.blocked.length === 0 ? (
                <li className="vtm-note">Nobody. Block someone from a conversation’s ⋯ menu.</li>
              ) : (
                data.blocked.map((b) => (
                  <li key={b.username} className="vtm-row is-static">
                    <Avatar name={b.displayName} seed={b.username} size={32} />
                    <span className="vtm-row-main">
                      <b className="vtm-name">{b.displayName}</b>
                      <span className="vtm-preview">@{b.username}</span>
                    </span>
                    <button type="button" className="vtm-btn is-ghost is-sm" onClick={() => void act("/api/connect/block", { username: b.username, blocked: false })}>
                      Unblock
                    </button>
                  </li>
                ))
              )}
            </Section>
            <p className="vtm-muted vtm-small vtm-pad">
              Messages are private to their participants. Live notifications carry no content — your browser fetches new messages over your signed-in session.
            </p>
          </>
        )}
      </div>
    </>
  );
}
