"use client";
import "./base.css";
import "./community.css";
import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { useWorld } from "@/extensions/world-context";
import type { RoomProps } from "@/extensions/types";
import { api, fmt, loginHref, reducedMotion } from "../client";
import { DONATE_MAX, DONATE_PRESETS, NOTE_MAX } from "../shared";
import { loadWallet, setWalletBalance, useCommunity } from "../store";
import { Coin } from "./Coin";
import { RefillButton } from "./GoalBar";
import { PenIcon } from "./icons";

/** ProfileActions slot: "Support" (simulated tips) + a shortcut to the guestbook. */
export function CommunityProfileActions({ room }: RoomProps) {
  const world = useWorld();
  return (
    <span className="vtc-root vtc-actions">
      <SupportButton room={room} />
      <button type="button" className="vtc-btn" onClick={() => world.openProfile(room.slug, "guestbook")}>
        <PenIcon /> Sign guestbook
      </button>
    </span>
  );
}

export function SupportButton({ room }: RoomProps) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <button type="button" className="vtc-btn vtc-btn--sign" onClick={() => setOpen(true)}>
        <Coin size={18} /> Support
      </button>
      {open && <DonateModal room={room} onClose={() => setOpen(false)} />}
    </>
  );
}

function DonateModal({ room, onClose }: RoomProps & { onClose: () => void }) {
  const world = useWorld();
  const viewer = world.viewer;
  const { wallet } = useCommunity();
  const [amount, setAmount] = useState<number>(10);
  const [custom, setCustom] = useState("");
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [flying, setFlying] = useState(0);
  const closeRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    void loadWallet(viewer?.id ?? null, true);
    closeRef.current?.focus();
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [viewer?.id, onClose]);

  const value = custom ? Number(custom) : amount;
  const valid = Number.isInteger(value) && value >= 1 && value <= DONATE_MAX;
  const tooMuch = wallet ? value > wallet.balance : false;

  async function send(e: React.FormEvent) {
    e.preventDefault();
    if (!valid) return;
    setBusy(true);
    setErr(null);
    try {
      const r = await api<{ balance: number }>("/api/community/donate", { body: { room: room.slug, amount: value, note } });
      setWalletBalance(r.balance);
      setFlying(Math.min(14, 4 + Math.round(Math.sqrt(value) * 2)));
      window.setTimeout(
        () => {
          onClose();
          world.closeProfile();
          world.camera.focusCell(room.x, room.y, { animate: true });
          world.toast(`You supported ${room.profile.name} with ${fmt(value)} simulated tips`, { tone: "success" });
        },
        reducedMotion() ? 50 : 850,
      );
    } catch (e) {
      setErr((e as Error).message);
      setBusy(false);
    }
  }

  if (typeof document === "undefined") return null;
  return createPortal(
    <div className="vtc-root vtc-overlay" onPointerDown={(e) => e.target === e.currentTarget && onClose()} onKeyDown={(e) => e.stopPropagation()}>
      <form className="vtc-panel vtc-modal" role="dialog" aria-modal="true" aria-label={`Support ${room.profile.name}`} onSubmit={send}>
        <div className="vtc-row" style={{ alignItems: "flex-start" }}>
          <div style={{ flex: 1 }}>
            <div className="vtc-h" style={{ fontSize: 22 }}>
              Support {room.profile.name}
            </div>
            <div className="vtc-muted" style={{ fontSize: 13, marginTop: 4 }}>
              Send a tip and a short note. <span className="vtc-sim">Simulated tips — no real money</span>
            </div>
          </div>
          <button ref={closeRef} type="button" className="vtc-iconbtn" onClick={onClose} aria-label="Close">
            ✕
          </button>
        </div>

        {!viewer ? (
          <div style={{ display: "grid", gap: 12 }}>
            <p style={{ margin: 0 }}>Members get 100 simulated tips to support the businesses they love.</p>
            <a className="vtc-btn vtc-btn--sign" href={loginHref()}>
              Sign in to support
            </a>
          </div>
        ) : (
          <>
            <div className="vtc-row" role="group" aria-label="Amount">
              {DONATE_PRESETS.map((p) => (
                <button
                  key={p}
                  type="button"
                  className="vtc-chip"
                  aria-pressed={!custom && amount === p}
                  onClick={() => {
                    setAmount(p);
                    setCustom("");
                  }}
                >
                  <Coin size={15} /> {p}
                </button>
              ))}
              <input
                className="vtc-input"
                style={{ width: 110, borderRadius: 999, textAlign: "center" }}
                inputMode="numeric"
                placeholder="Custom"
                value={custom}
                onChange={(e) => setCustom(e.target.value.replace(/\D/g, "").slice(0, 4))}
                aria-label="Custom amount"
              />
            </div>
            <textarea className="vtc-input" rows={2} maxLength={NOTE_MAX} placeholder="Add a note (optional) — it goes on the supporter wall" value={note} onChange={(e) => setNote(e.target.value)} />
            <div className="vtc-wallet vtc-muted">
              <Coin size={14} /> Wallet: <b style={{ color: "var(--vtc-line)" }}>{wallet ? fmt(wallet.balance) : "…"}</b> tips available
              {wallet?.canRefill && <RefillButton />}
            </div>
            {err && <div className="vtc-error">{err}</div>}
            <button className="vtc-btn vtc-btn--sign" style={{ minHeight: 48, fontSize: 16 }} type="submit" disabled={busy || !valid || tooMuch}>
              {tooMuch ? "Not enough tips in your balance" : `Send ${valid ? fmt(value) : ""} tips`}
            </button>
          </>
        )}
        {flying > 0 &&
          Array.from({ length: flying }, (_, i) => (
            <span key={i} className="vtc-fly" style={{ ["--fx" as string]: `${(i - flying / 2) * 14}px`, ["--delay" as string]: `${i * 0.04}s` }}>
              <Coin size={26} />
            </span>
          ))}
      </form>
    </div>,
    document.body,
  );
}
