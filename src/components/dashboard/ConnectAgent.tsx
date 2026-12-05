"use client";
import Link from "next/link";
import { useState } from "react";
import { Button } from "@/components/ui/Button";
import { CopyField } from "@/components/ui/CopyField";
import { cx } from "@/components/ui/cx";
import { TimeAgo } from "@/components/ui/TimeAgo";
import type { ApiKeyDTO } from "./dto";
import { AGENT_ENDPOINTS } from "./endpoints";

const CLIENTS = [
  {
    id: "claude",
    label: "Claude Code",
    cmds: (url: string) => [`claude mcp add --transport http vibetribe ${url}`],
    after: "Start claude, run /mcp, pick vibetribe and choose Authenticate.",
  },
  {
    id: "codex",
    label: "Codex",
    cmds: (url: string) => [`codex mcp add vibetribe --url ${url}`, `codex mcp login vibetribe`],
    after: "The login command opens your browser to link this account.",
  },
  {
    id: "gemini",
    label: "Gemini CLI",
    cmds: (url: string) => [`gemini mcp add --transport http vibetribe ${url}`],
    after: "Run /mcp auth vibetribe inside Gemini CLI to link this account.",
  },
] as const;

export function ConnectAgent({
  origin,
  keys,
  connected,
  onKeysChange,
  notify,
}: {
  origin: string;
  keys: ApiKeyDTO[];
  connected: boolean;
  onKeysChange: (k: ApiKeyDTO[]) => void;
  notify: (msg: string, tone?: "teal" | "amber" | "coral") => void;
}) {
  const mcpUrl = origin + AGENT_ENDPOINTS.mcp;
  const [client, setClient] = useState<(typeof CLIENTS)[number]["id"]>("claude");
  const [name, setName] = useState("My agent");
  const [creating, setCreating] = useState(false);
  const [fresh, setFresh] = useState<{ id: string; key: string } | null>(null);
  const [revoking, setRevoking] = useState<string | null>(null);
  const c = CLIENTS.find((x) => x.id === client)!;

  async function create() {
    setCreating(true);
    try {
      const res = await fetch("/api/keys", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ name: name.trim() || "My agent" }) });
      const j = await res.json();
      if (!res.ok) throw new Error(j?.error ?? "Could not create key");
      setFresh({ id: j.id, key: j.key });
      onKeysChange(j.keys);
    } catch (e) {
      notify(e instanceof Error ? e.message : "Could not create key", "coral");
    } finally {
      setCreating(false);
    }
  }

  async function revoke(id: string) {
    if (!confirm("Revoke this key? Agents using it will stop working.")) return;
    setRevoking(id);
    try {
      const res = await fetch(`/api/keys/${id}`, { method: "DELETE" });
      if (!res.ok) throw new Error((await res.json().catch(() => ({})))?.error ?? "Could not revoke");
      onKeysChange(keys.filter((k) => k.id !== id));
      if (fresh?.id === id) setFresh(null);
      notify("Key revoked", "amber");
    } catch (e) {
      notify(e instanceof Error ? e.message : "Could not revoke", "coral");
    } finally {
      setRevoking(null);
    }
  }

  const keyForCurl = fresh?.key ?? "vt_live_…";

  return (
    <div className="space-y-5">
      <ConnectionBanner connected={connected} />

      <div className="grid gap-5 lg:grid-cols-2">
        {/* MCP */}
        <section id="mcp" className="min-w-0 scroll-mt-32 rounded-[3px] border border-[#DCE6FF]/12 bg-[#030B1C]/50 p-4 sm:p-5">
          <div className="flex items-center justify-between gap-3">
            <h4 className="font-semibold">
              Option A · <span className="text-[#72C6BD]">Remote MCP server</span>
            </h4>
            <span className="text-[11px] text-[#DCE6FF]/45">recommended</span>
          </div>
          <p className="mt-1 text-[13px] text-[#DCE6FF]/60">Paste this URL into your agent. It signs in with your Vibe Tribe account (OAuth).</p>
          <CopyField className="mt-3" label="MCP server URL" value={mcpUrl} />

          <div className="mt-4 flex gap-1 rounded-[2px] border border-[#DCE6FF]/12 bg-[#030B1C] p-1" role="tablist" aria-label="Agent client">
            {CLIENTS.map((x) => (
              <button
                key={x.id}
                role="tab"
                aria-selected={client === x.id}
                onClick={() => setClient(x.id)}
                className={cx(
                  "flex-1 rounded-md px-2 py-1.5 text-xs font-semibold transition-colors",
                  client === x.id ? "bg-[#DCE6FF]/10 text-[#DCE6FF]" : "text-[#DCE6FF]/55 hover:text-[#DCE6FF]",
                )}
              >
                {x.label}
              </button>
            ))}
          </div>
          <div className="mt-3 space-y-2">
            {c.cmds(mcpUrl).map((cmd) => (
              <CopyField key={cmd} value={cmd} multiline />
            ))}
          </div>
          <p className="mt-2 text-[12px] text-[#DCE6FF]/55">{c.after}</p>
          <Link href={AGENT_ENDPOINTS.docs} className="mt-3 inline-block text-[13px] font-semibold text-[#5FB6FF] hover:underline">
            Full setup guide for every agent →
          </Link>
        </section>

        {/* API keys */}
        <section id="api" className="min-w-0 scroll-mt-32 rounded-[3px] border border-[#DCE6FF]/12 bg-[#030B1C]/50 p-4 sm:p-5">
          <h4 className="font-semibold">
            Option B · <span className="text-[#5FB6FF]">API key</span>
          </h4>
          <p className="mt-1 text-[13px] text-[#DCE6FF]/60">For agents that call HTTP directly. Send it as a Bearer token.</p>

          <form
            className="mt-3 flex gap-2"
            onSubmit={(e) => {
              e.preventDefault();
              create();
            }}
          >
            <input
              aria-label="Key name"
              value={name}
              maxLength={60}
              onChange={(e) => setName(e.target.value)}
              className="h-10 min-w-0 flex-1 rounded-[2px] border-[1.5px] border-[#DCE6FF]/20 bg-[#030B1C] px-3 text-sm focus:border-[#72C6BD] focus:outline-none"
            />
            <Button type="submit" variant="teal" loading={creating}>
              Create key
            </Button>
          </form>

          {fresh && (
            <div className="vt-pop mt-3 rounded-[2px] border-[1.5px] border-[#72C6BD] bg-[#72C6BD]/[0.08] p-3">
              <p className="text-[12px] font-semibold text-[#72C6BD]">New key — copy it now. It won&apos;t be shown again.</p>
              <CopyField className="mt-2" value={fresh.key} />
            </div>
          )}

          <CopyField
            className="mt-3"
            label="Test it (this connects your agent)"
            multiline
            value={`curl ${origin}${AGENT_ENDPOINTS.apiMe} \\\n  -H "Authorization: Bearer ${keyForCurl}"`}
          />

          <ul className="mt-4 divide-y divide-[#DCE6FF]/10 rounded-[2px] border border-[#DCE6FF]/10">
            {keys.length === 0 && <li className="px-3 py-3 text-[13px] text-[#DCE6FF]/45">No keys yet.</li>}
            {keys.map((k) => (
              <li key={k.id} className="flex items-center gap-3 px-3 py-2.5">
                <div className="min-w-0 flex-1">
                  <p className="truncate text-sm font-medium">{k.name}</p>
                  <p className="font-mono text-[11.5px] text-[#DCE6FF]/50">
                    {k.prefix}… · {k.lastUsedAt ? <span className="text-[#72C6BD]">used <TimeAgo iso={k.lastUsedAt} /></span> : "never used"}
                  </p>
                </div>
                <Button size="sm" variant="danger" loading={revoking === k.id} onClick={() => revoke(k.id)}>
                  Revoke
                </Button>
              </li>
            ))}
          </ul>
        </section>
      </div>
    </div>
  );
}

function ConnectionBanner({ connected }: { connected: boolean }) {
  if (connected)
    return (
      <div className="vt-pop flex items-center gap-3 rounded-[3px] border-[1.5px] border-[#72C6BD] bg-[#72C6BD]/10 px-4 py-3">
        <span className="grid h-8 w-8 shrink-0 place-items-center rounded-full bg-[#72C6BD] text-[#020814]">
          <svg viewBox="0 0 16 16" className="h-4 w-4" aria-hidden>
            <path d="M3.5 8.5l3 3 6-7" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" />
          </svg>
        </span>
        <div>
          <p className="font-semibold text-[#72C6BD]">Agent connected ✓</p>
          <p className="text-[13px] text-[#DCE6FF]/65">Your agent authenticated for real. The build routes below are unlocked.</p>
        </div>
      </div>
    );
  return (
    <div className="flex items-center gap-3 rounded-[3px] border border-dashed border-[#DCE6FF]/25 px-4 py-3">
      <span className="vt-ring relative grid h-8 w-8 shrink-0 place-items-center rounded-full border-2 border-[#72C6BD]/70">
        <span className="h-2 w-2 rounded-full bg-[#72C6BD]" />
      </span>
      <div>
        <p className="font-semibold">
          Waiting for your agent
          <span className="vt-dots ml-0.5 text-[#72C6BD]">
            <span>.</span>
            <span>.</span>
            <span>.</span>
          </span>
        </p>
        <p className="text-[13px] text-[#DCE6FF]/60">This flips to “connected” the moment your agent makes its first signed-in call (MCP or API key).</p>
      </div>
    </div>
  );
}
