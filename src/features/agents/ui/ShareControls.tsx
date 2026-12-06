"use client";
import { useState } from "react";
import { copyText } from "@/components/ui/CopyField";
import { buttonClass } from "@/components/ui/button-class";

/** Owner: mint / copy / stop a 24 h watch-along link for the live build (drafts stay private otherwise). */
export function ShareControls({ initialExpires }: { initialExpires: string | null }) {
  const [url, setUrl] = useState<string | null>(null);
  const [expires, setExpires] = useState<string | null>(initialExpires);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);

  async function mint() {
    setBusy(true);
    setMsg(null);
    try {
      const r = await fetch("/api/agents/live", { method: "POST" });
      const j = await r.json();
      if (!r.ok) throw new Error(j.error || "Could not create a link");
      setUrl(j.url);
      setExpires(j.expiresAt);
      setMsg((await copyText(j.url)) ? "Link copied. Anyone with it can watch until it expires." : null);
    } catch (e) {
      setMsg(e instanceof Error ? e.message : "Could not create a link");
    } finally {
      setBusy(false);
    }
  }
  async function stop() {
    setBusy(true);
    await fetch("/api/agents/live", { method: "DELETE" }).catch(() => null);
    setUrl(null);
    setExpires(null);
    setMsg("Sharing stopped. Old links no longer work.");
    setBusy(false);
  }
  return (
    <div className="flex flex-col items-start gap-2 sm:items-end">
      <div className="flex flex-wrap gap-2">
        <button type="button" className={buttonClass("teal", "sm")} onClick={mint} disabled={busy}>
          {expires ? "New watch link" : "Share watch link"}
        </button>
        {expires && (
          <button type="button" className={buttonClass("ghost", "sm")} onClick={stop} disabled={busy}>
            Stop sharing
          </button>
        )}
      </div>
      {url && <code className="ag-mono max-w-full truncate text-[11.5px] text-[#72C6BD]">{url}</code>}
      <p className="text-[12px] text-[#F4F1E9]/50">{msg ?? (expires ? `A watch link is active until ${new Date(expires).toLocaleString()}.` : "Private: only you and admins can see your draft.")}</p>
    </div>
  );
}
