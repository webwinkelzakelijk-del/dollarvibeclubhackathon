"use client";
/**
 * R-3 — the realtime layer of a BRAND SPACE (HUD style, DOM only). Mount it over R-1's walk-in 3D space (or the
 * 2D floor on /live/<slug>): it joins the space, shows who is inside, the room chat (text, emoji reactions, typing),
 * join/leave toasts, the audio/video dock (consent first, mic + camera OFF by default, push-to-talk, screen share),
 * the video tile grid with the meeting screen, and the host controls (OPEN / RING / LOCKED, kick, block, end).
 */
import { useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore } from "react";
import type { Participant } from "../shared";
import { ACCESS_LABEL, CHAT_MAX, MEDIA_CAP, REACTIONS } from "../shared";
import { joinSpace, LiveHttpError, leaveSpace, manage, savedGuestName, sendChat, sendReaction, sendTyping, toast, useLive } from "../client/store";
import { mesh, useMesh } from "../client/rtc";
import { BellIcon, LiveDoor, LockIcon } from "./LiveDoor";
import "./live.css";

type Props = {
  slug: string;
  /** leave the space (back to the room view / map) */
  onLeave: () => void;
  /** guest display name (falls back to the one saved at the door) */
  name?: string;
  /** hide the DOM tile grid (e.g. a 3D host that shows every tile in-world) */
  hideTiles?: boolean;
};

type JoinErr = { status: number; message: string } | null;

const NARROW = "(max-width: 720px)";
function useNarrow(): boolean {
  return useSyncExternalStore(
    (cb) => {
      const mq = window.matchMedia(NARROW);
      mq.addEventListener("change", cb);
      return () => mq.removeEventListener("change", cb);
    },
    () => window.matchMedia(NARROW).matches,
    () => false,
  );
}

export function LiveSpace({ slug, onLeave, name, hideTiles = false }: Props) {
  const { space, toasts } = useLive();
  const [joinErr, setJoinErr] = useState<JoinErr>(null);
  const [attempt, setAttempt] = useState(0);
  const [panel, setPanel] = useState<"chat" | "people" | "host" | null>(() => (typeof window !== "undefined" && window.matchMedia(NARROW).matches ? null : "chat"));
  const narrow = useNarrow();
  const retry = () => {
    setJoinErr(null);
    setAttempt((n) => n + 1);
  };

  useEffect(() => {
    let alive = true;
    joinSpace(slug, name ?? savedGuestName()).catch((e) => {
      if (alive) setJoinErr({ status: e instanceof LiveHttpError ? e.status : 0, message: e instanceof Error ? e.message : "Could not enter" });
    });
    return () => {
      alive = false;
      void mesh.leave();
      void leaveSpace();
    };
  }, [slug, name, attempt]);

  const leave = useCallback(() => {
    void mesh.leave();
    void leaveSpace();
    onLeave();
  }, [onLeave]);

  if (joinErr) {
    return (
      <div className="lv-space holo" data-testid="live-space-denied">
        <div className="lv-center">
          <div className="lv-card holo-glass holo-cut holo-cut-br holo-hair">
            <div className="holo-label lv-gold">{joinErr.status === 423 ? "Locked" : joinErr.status === 428 ? "Ring to enter" : "Can't enter"}</div>
            <p className="lv-note">{joinErr.message}</p>
            {(joinErr.status === 428 || joinErr.status === 400) && <LiveDoor slug={slug} onEnter={retry} />}
            <button type="button" className="holo-btn holo-btn-sm" onClick={onLeave}>
              ◂ Back
            </button>
          </div>
        </div>
      </div>
    );
  }
  if (!space || space.room.slug !== slug) {
    return (
      <div className="lv-space holo" aria-busy>
        <div className="lv-center">
          <span className="holo-label lv-dim">Stepping inside…</span>
        </div>
      </div>
    );
  }
  if (space.ended) {
    const r = space.ended.reason;
    return (
      <div className="lv-space holo" data-testid="live-space-ended">
        <div className="lv-center">
          <div className="lv-card holo-glass holo-cut holo-cut-br holo-hair holo-hair-gold">
            <div className="holo-label lv-gold">{r === "ended" ? "Meeting ended" : r === "lost" ? "Disconnected" : "Removed"}</div>
            <p className="lv-note">
              {r === "ended"
                ? `${space.ended.by ?? "The host"} ended the meeting. Thanks for coming by.`
                : r === "lost"
                  ? "This space was opened in another tab or the connection was lost."
                  : "The host removed you from this space."}
            </p>
            <div className="lv-door-row">
              {r === "lost" && (
                <button type="button" className="holo-btn holo-btn-sm holo-btn-primary" onClick={retry}>
                  Rejoin
                </button>
              )}
              <button type="button" className="holo-btn holo-btn-sm" onClick={onLeave}>
                ◂ Back to the room
              </button>
            </div>
          </div>
        </div>
      </div>
    );
  }

  const roster = space.roster;
  return (
    <div className={`lv-space holo${narrow ? " is-narrow" : ""}`} data-testid="live-space" data-pid={space.me.pid}>
      <header className="lv-top holo-glass holo-cut holo-cut-br holo-hair">
        <button type="button" className="holo-btn holo-btn-sm holo-btn-ghost" onClick={leave} data-testid="live-leave" aria-label="Leave the space">
          ◂
        </button>
        <div className="lv-top-t">
          <span className="holo-label lv-gold lv-ellip">{space.room.name}</span>
          <span className={`lv-access lv-access-${space.access}`}>
            <i aria-hidden /> {ACCESS_LABEL[space.access]}
          </span>
        </div>
        <button type="button" className={`holo-btn holo-btn-sm${panel === "people" ? " is-on" : ""}`} onClick={() => setPanel(panel === "people" ? null : "people")} data-testid="live-people-btn" aria-label={`${roster.length} people here`}>
          <PeopleIcon /> <span data-testid="live-count">{roster.length}</span>
        </button>
        <button type="button" className={`holo-btn holo-btn-sm${panel === "chat" ? " is-on" : ""}`} onClick={() => setPanel(panel === "chat" ? null : "chat")} data-testid="live-chat-btn" aria-label="Chat">
          <ChatIcon />
        </button>
        {space.canManage && (
          <button type="button" className={`holo-btn holo-btn-sm${panel === "host" ? " is-on" : ""}`} onClick={() => setPanel(panel === "host" ? null : "host")} data-testid="live-host-btn">
            Host
          </button>
        )}
      </header>

      {!hideTiles && <Tiles />}

      {panel === "chat" && <ChatPanel onClose={() => setPanel(null)} />}
      {panel === "people" && <PeoplePanel onClose={() => setPanel(null)} />}
      {panel === "host" && space.canManage && <HostPanel onClose={() => setPanel(null)} />}

      <MediaDock />

      <div className="lv-toasts" aria-live="polite">
        {toasts.map((t) => (
          <div key={t.id} className={`lv-toast holo-glass holo-cut holo-cut-br lv-toast-${t.tone}`}>
            {t.text}
          </div>
        ))}
      </div>
      <Floaters roster={roster} />
    </div>
  );
}

/* ---------------------------------------------------- chat ---------------------------------------------------- */

function ChatPanel({ onClose }: { onClose: () => void }) {
  const { space } = useLive();
  const { blocked } = useMesh();
  const [text, setText] = useState("");
  const [err, setErr] = useState<string | null>(null);
  const list = useRef<HTMLDivElement>(null);
  const msgs = useMemo(() => (space?.chat ?? []).filter((m) => !blocked.includes(m.pid)), [space?.chat, blocked]);
  useEffect(() => {
    const el = list.current;
    if (el) el.scrollTop = el.scrollHeight;
  }, [msgs.length]);
  if (!space) return null;
  const typing = Object.keys(space.typing)
    .filter((pid) => !blocked.includes(pid))
    .map((pid) => space.roster.find((p) => p.pid === pid)?.name)
    .filter(Boolean) as string[];
  const send = async () => {
    const t = text.trim();
    if (!t) return;
    setText("");
    setErr(null);
    try {
      await sendChat(t);
    } catch (e) {
      setErr(e instanceof Error ? e.message : "Not sent");
      setText(t);
    }
  };
  const del = async (id: string) => {
    try {
      await manage("delchat", { id });
    } catch (e) {
      toast(e instanceof Error ? e.message : "Could not delete");
    }
  };
  return (
    <aside className="lv-panel lv-chat holo-glass holo-cut holo-cut-bl holo-hair" aria-label="Room chat" data-testid="live-chat">
      <div className="lv-panel-head">
        <span className="holo-label">Room chat</span>
        <button type="button" className="holo-btn holo-btn-sm holo-btn-ghost" onClick={onClose} aria-label="Close chat">
          ✕
        </button>
      </div>
      <div className="lv-msgs" ref={list} aria-live="polite" data-testid="live-msgs">
        {!msgs.length && <p className="lv-note lv-dim">No messages yet. Say hi 👋</p>}
        {msgs.map((m) => (
          <div key={m.id} className={`lv-msg${m.pid === space.me.pid ? " is-me" : ""}`} data-testid="live-msg">
            <span className={`lv-msg-n${m.member ? " is-member" : ""}`}>{m.name}</span>
            <span className="lv-msg-t">{m.text}</span>
            {space.canManage && (
              <button type="button" className="lv-msg-x" onClick={() => void del(m.id)} aria-label="Delete message">
                ✕
              </button>
            )}
          </div>
        ))}
      </div>
      <div className="lv-typing" data-testid="live-typing">
        {typing.length ? `${typing.slice(0, 2).join(", ")}${typing.length > 2 ? ` +${typing.length - 2}` : ""} ${typing.length > 1 ? "are" : "is"} typing…` : " "}
      </div>
      <div className="lv-reacts" role="group" aria-label="Reactions">
        {REACTIONS.map((e) => (
          <button key={e} type="button" onClick={() => void sendReaction(e)} aria-label={`React ${e}`} data-testid="live-react">
            {e}
          </button>
        ))}
      </div>
      <form
        className="lv-send"
        onSubmit={(e) => {
          e.preventDefault();
          void send();
        }}
      >
        <input
          className="holo-input"
          value={text}
          maxLength={CHAT_MAX}
          placeholder="Message the room"
          onChange={(e) => {
            setText(e.target.value);
            if (e.target.value) sendTyping();
          }}
          data-testid="live-chat-input"
          aria-label="Message"
          enterKeyHint="send"
        />
        <button type="submit" className="holo-btn holo-btn-sm holo-btn-primary holo-cut holo-cut-br" disabled={!text.trim()} data-testid="live-chat-send">
          Send
        </button>
      </form>
      {err && <p className="lv-err">{err}</p>}
    </aside>
  );
}

/* ---------------------------------------------------- people ---------------------------------------------------- */

export function Avatar({ p, size = 28 }: { p: Pick<Participant, "avatar" | "name">; size?: number }) {
  return (
    <span className="lv-av" style={{ width: size, height: size, background: p.avatar?.color ?? "#566675", fontSize: size * 0.38 }} aria-hidden>
      {p.avatar?.initials ?? p.name.slice(0, 2).toUpperCase()}
    </span>
  );
}

function PeoplePanel({ onClose }: { onClose: () => void }) {
  const { space } = useLive();
  const m = useMesh();
  if (!space) return null;
  const act = async (action: "kick" | "block", p: Participant) => {
    if (action === "block" && !window.confirm(`Block ${p.name} from ${space.room.name}? They can't come back until you unblock them in the dashboard.`)) return;
    try {
      await manage(action, { pid: p.pid });
      toast(`${p.name} ${action === "kick" ? "was removed (10 min)" : "is blocked"}`, "gold");
    } catch (e) {
      toast(e instanceof Error ? e.message : "Could not remove");
    }
  };
  const mediaCount = space.roster.filter((p) => p.media?.on).length;
  return (
    <aside className="lv-panel lv-people holo-glass holo-cut holo-cut-bl holo-hair" aria-label="People here" data-testid="live-people">
      <div className="lv-panel-head">
        <span className="holo-label">
          {space.roster.length} here · {mediaCount}/{MEDIA_CAP} on call
        </span>
        <button type="button" className="holo-btn holo-btn-sm holo-btn-ghost" onClick={onClose} aria-label="Close">
          ✕
        </button>
      </div>
      <ul className="lv-plist">
        {space.roster.map((p) => {
          const me = p.pid === space.me.pid;
          const muted = m.blocked.includes(p.pid);
          return (
            <li key={p.pid} className="lv-person" data-testid="live-person" data-name={p.name}>
              <Avatar p={p} />
              <div className="lv-grow lv-ellip">
                <div className="lv-ellip">
                  {p.name}
                  {me && <span className="lv-dim"> (you)</span>}
                </div>
                <div className="holo-label lv-dim">
                  {p.host ? <span className="lv-gold">Host</span> : p.member ? `@${p.username}` : "Guest"}
                  {p.media?.on ? ` · ${p.media.mic ? "🎙" : "🔇"}${p.media.cam ? " 📷" : ""}${p.media.screen ? " 🖥" : ""}` : ""}
                </div>
              </div>
              {!me && (
                <div className="lv-pact">
                  <button type="button" className="holo-btn holo-btn-sm holo-btn-ghost" onClick={() => mesh.toggleBlock(p.pid)} title={muted ? "Show and unmute for me" : "Hide and mute for me (only you)"}>
                    {muted ? "Unhide" : "Hide"}
                  </button>
                  {space.canManage && !p.host && (
                    <>
                      <button type="button" className="holo-btn holo-btn-sm holo-btn-ghost" onClick={() => void act("kick", p)} data-testid="live-kick">
                        Kick
                      </button>
                      <button type="button" className="holo-btn holo-btn-sm holo-btn-ghost" onClick={() => void act("block", p)}>
                        Block
                      </button>
                    </>
                  )}
                </div>
              )}
            </li>
          );
        })}
      </ul>
    </aside>
  );
}

/* ---------------------------------------------------- host ---------------------------------------------------- */

function HostPanel({ onClose }: { onClose: () => void }) {
  const { space } = useLive();
  const [busy, setBusy] = useState(false);
  if (!space) return null;
  const set = async (patch: Record<string, unknown>) => {
    setBusy(true);
    try {
      await manage("access", patch);
    } catch (e) {
      toast(e instanceof Error ? e.message : "Could not change");
    } finally {
      setBusy(false);
    }
  };
  const end = async () => {
    if (!window.confirm("End the meeting for everyone? Guests go back to the room view and have to come in again.")) return;
    try {
      await manage("end");
    } catch (e) {
      toast(e instanceof Error ? e.message : "Could not end");
    }
  };
  return (
    <aside className="lv-panel lv-host holo-glass holo-cut holo-cut-bl holo-hair holo-hair-gold" aria-label="Host controls" data-testid="live-host">
      <div className="lv-panel-head">
        <span className="holo-label lv-gold">Host controls</span>
        <button type="button" className="holo-btn holo-btn-sm holo-btn-ghost" onClick={onClose} aria-label="Close">
          ✕
        </button>
      </div>
      <div className="holo-label lv-dim">Who can enter</div>
      <div className="lv-seg" role="radiogroup" aria-label="Who can enter">
        {(["open", "ring", "locked"] as const).map((a) => (
          <button key={a} type="button" role="radio" aria-checked={space.access === a} disabled={busy} className={space.access === a ? "is-on" : ""} onClick={() => void set({ access: a })} data-testid={`live-host-${a}`}>
            {a === "locked" ? <LockIcon /> : a === "ring" ? <BellIcon /> : null} {ACCESS_LABEL[a]}
          </button>
        ))}
      </div>
      <div className="holo-label lv-dim">Audio & video</div>
      <div className="lv-seg" role="radiogroup" aria-label="Who can use audio and video">
        {(["open", "hosts"] as const).map((m) => (
          <button key={m} type="button" role="radio" aria-checked={space.media === m} disabled={busy} className={space.media === m ? "is-on" : ""} onClick={() => void set({ media: m })}>
            {m === "open" ? "Everyone" : "Hosts only"}
          </button>
        ))}
      </div>
      <p className="lv-note lv-dim">Locked keeps everyone out except hosts. Ring to enter sends you a pop-up for every guest. Nothing is ever recorded.</p>
      <button type="button" className="holo-btn holo-btn-sm holo-cut holo-cut-br lv-danger" onClick={() => void end()} data-testid="live-end">
        End meeting for everyone
      </button>
    </aside>
  );
}

/* ---------------------------------------------------- media ---------------------------------------------------- */

function MediaDock() {
  const m = useMesh();
  const { space } = useLive();
  const [consent, setConsent] = useState(false);
  if (!space) return null;
  const hostsOnly = space.media === "hosts" && !space.canManage;
  if (!m.on) {
    return (
      <div className="lv-dock holo" data-testid="live-dock">
        {consent ? (
          <div className="lv-consent holo-glass holo-cut holo-cut-br holo-hair" role="dialog" aria-label="Join audio and video" data-testid="live-consent">
            <div className="holo-label lv-gold">Audio &amp; video</div>
            <ul className="lv-note">
              <li>Your microphone and camera stay OFF until you switch them on.</li>
              <li>Your browser asks for permission first. Nothing is recorded.</li>
              <li>Calls go directly between people in this space (max {MEDIA_CAP}).</li>
            </ul>
            <div className="lv-door-row">
              <button
                type="button"
                className="holo-btn holo-btn-sm holo-btn-primary holo-cut holo-cut-br"
                onClick={() => {
                  setConsent(false);
                  void mesh.join();
                }}
                data-testid="live-consent-ok"
              >
                Join the call
              </button>
              <button type="button" className="holo-btn holo-btn-sm" onClick={() => setConsent(false)}>
                Not now
              </button>
            </div>
          </div>
        ) : (
          <button type="button" className="holo-btn holo-btn-glass holo-cut holo-cut-br holo-hair" onClick={() => setConsent(true)} disabled={m.joining || hostsOnly} data-testid="live-join-media" title={hostsOnly ? "Only the hosts use audio and video here" : undefined}>
            <MicIcon off /> {hostsOnly ? "Hosts-only call" : m.joining ? "Joining…" : "Join audio & video"}
          </button>
        )}
        {m.error && (
          <p className="lv-err" role="alert">
            {m.error}
          </p>
        )}
      </div>
    );
  }
  const micLabel = !m.mic ? "Turn microphone on" : m.ptt ? "Push-to-talk (hold Space)" : m.micMuted ? "Unmute" : "Mute";
  return (
    <div className="lv-dock holo" data-testid="live-dock">
      <div className="lv-dock-bar holo-glass holo-cut holo-cut-br holo-hair">
        <button type="button" className={`lv-dbtn${m.mic && !m.micMuted && !m.ptt ? " is-on" : ""}`} onClick={() => void mesh.toggleMic()} aria-pressed={m.mic && !m.micMuted} title={micLabel} aria-label={micLabel} data-testid="live-mic">
          <MicIcon off={!m.mic || m.micMuted} />
        </button>
        <button type="button" className={`lv-dbtn${m.cam ? " is-on" : ""}`} onClick={() => void mesh.toggleCam()} aria-pressed={m.cam} aria-label={m.cam ? "Camera off" : "Camera on"} title={m.cam ? "Camera off" : "Camera on"} data-testid="live-cam">
          <CamIcon off={!m.cam} />
        </button>
        <button type="button" className={`lv-dbtn${m.screen ? " is-on" : ""}`} onClick={() => void mesh.toggleScreen()} aria-pressed={m.screen} aria-label={m.screen ? "Stop sharing" : "Share screen"} title={m.screen ? "Stop sharing" : "Share your screen on the meeting screen"} data-testid="live-screen">
          <ScreenIcon />
        </button>
        <span className="lv-sep" aria-hidden />
        <button type="button" className={`lv-dbtn lv-dbtn-t${m.ptt ? " is-on" : ""}`} onClick={() => mesh.setPtt(!m.ptt)} aria-pressed={m.ptt} title="Push-to-talk: hold Space (or this button) to talk" data-testid="live-ptt">
          PTT
        </button>
        {m.ptt && m.mic && (
          <button
            type="button"
            className={`lv-dbtn lv-dbtn-t${m.talking ? " is-talk" : ""}`}
            onPointerDown={() => mesh.setTalking(true)}
            onPointerUp={() => mesh.setTalking(false)}
            onPointerLeave={() => mesh.setTalking(false)}
            aria-label="Hold to talk"
          >
            {m.talking ? "ON AIR" : "HOLD"}
          </button>
        )}
        <button type="button" className={`lv-dbtn lv-dbtn-t${m.spatial ? " is-on" : ""}`} onClick={() => mesh.setSpatial(!m.spatial)} aria-pressed={m.spatial} title="Spatial volume: people further away sound quieter">
          3D
        </button>
        <span className="lv-sep" aria-hidden />
        <button type="button" className="lv-dbtn lv-dbtn-t lv-danger" onClick={() => void mesh.leave()} data-testid="live-leave-media" title="Leave the call (you stay in the space and chat)">
          Leave call
        </button>
      </div>
      {m.error && (
        <p className="lv-err" role="alert">
          {m.error}
        </p>
      )}
    </div>
  );
}

function Video({ stream, muted, label, sub, big, testid }: { stream: MediaStream; muted?: boolean; label: string; sub?: string; big?: boolean; testid?: string }) {
  const ref = useRef<HTMLVideoElement>(null);
  useEffect(() => {
    const v = ref.current;
    if (v && v.srcObject !== stream) {
      v.srcObject = stream;
      void v.play().catch(() => {});
    }
  }, [stream]);
  return (
    <figure className={`lv-tile holo-cut holo-cut-br${big ? " is-big" : ""}`} data-testid={testid}>
      <video ref={ref} muted={muted ?? true} playsInline autoPlay />
      <figcaption>
        <span className="lv-ellip">{label}</span>
        {sub && <span className="holo-label lv-dim">{sub}</span>}
      </figcaption>
    </figure>
  );
}

function Tiles() {
  const { space } = useLive();
  const m = useMesh();
  void m.rev; // re-render when streams change
  if (!space || !m.on) return null;
  const pres = mesh.presenter();
  const cams = space.roster
    .map((p) => ({ p, s: mesh.streamsOf(p).cam }))
    .filter((x): x is { p: Participant; s: MediaStream } => !!x.s);
  if (!pres && !cams.length) return null;
  return (
    <section className="lv-tiles" aria-label="Video" data-testid="live-tiles">
      {pres && <Video stream={pres.stream} label={`${pres.name}${pres.pid === space.me.pid ? " (you)" : ""}`} sub="Meeting screen" big testid="live-meeting-screen" />}
      <div className="lv-tile-row">
        {cams.map(({ p, s }) => (
          <Video key={p.pid} stream={s} muted label={p.pid === space.me.pid ? `${p.name} (you)` : p.name} sub={p.media?.mic ? undefined : "muted"} testid="live-cam-tile" />
        ))}
      </div>
    </section>
  );
}

function Floaters({ roster }: { roster: Participant[] }) {
  const { floaters } = useLive();
  if (!floaters.length) return null;
  return (
    <div className="lv-floaters" aria-hidden>
      {floaters.map((f, i) => (
        <span key={f.id} className="lv-floater" style={{ left: `${12 + ((f.id * 37 + i * 11) % 70)}%` }}>
          <b>{f.e}</b>
          <small>{roster.find((p) => p.pid === f.pid)?.name ?? ""}</small>
        </span>
      ))}
    </div>
  );
}

/* ---------------------------------------------------- icons ---------------------------------------------------- */

const ic = { width: 18, height: 18, viewBox: "0 0 24 24", fill: "none", stroke: "currentColor", strokeWidth: 1.8, "aria-hidden": true } as const;
function MicIcon({ off }: { off?: boolean }) {
  return (
    <svg {...ic}>
      <rect x="9" y="3" width="6" height="11" rx="3" />
      <path d="M5 11a7 7 0 0 0 14 0M12 18v3" />
      {off && <path d="M4 4l16 16" />}
    </svg>
  );
}
function CamIcon({ off }: { off?: boolean }) {
  return (
    <svg {...ic}>
      <rect x="3" y="7" width="13" height="10" />
      <path d="M16 11l5-3v8l-5-3" />
      {off && <path d="M3 4l18 16" />}
    </svg>
  );
}
function ScreenIcon() {
  return (
    <svg {...ic}>
      <rect x="3" y="4" width="18" height="12" />
      <path d="M8 20h8M12 16v4M12 13V7M9 10l3-3 3 3" />
    </svg>
  );
}
function PeopleIcon() {
  return (
    <svg {...ic} width={15} height={15}>
      <circle cx="9" cy="8" r="3.2" />
      <path d="M3 20c0-3.3 2.7-6 6-6s6 2.7 6 6M16 11.5a3 3 0 1 0 0-6M21 20c0-2.8-1.8-5-4.5-5.7" />
    </svg>
  );
}
function ChatIcon() {
  return (
    <svg {...ic} width={15} height={15}>
      <path d="M4 5h16v11H9l-5 4z" />
    </svg>
  );
}
