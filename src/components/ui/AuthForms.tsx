"use client";
import Link from "next/link";
import { useState, type FormEvent } from "react";
import { Field } from "./AuthShell";
import { Button } from "./Button";

async function post(path: string, body: unknown): Promise<{ ok: boolean; error?: string }> {
  try {
    const res = await fetch(path, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
    if (res.ok) return { ok: true };
    const j = await res.json().catch(() => ({}));
    if (j?.issues?.length) {
      const i = j.issues[0];
      return { ok: false, error: `${i.path?.join(".") || "Input"}: ${i.message}` };
    }
    return { ok: false, error: j?.error ?? `Something went wrong (${res.status})` };
  } catch {
    return { ok: false, error: "Network error — try again" };
  }
}

function ErrorNote({ msg }: { msg: string | null }) {
  if (!msg) return null;
  return (
    <p role="alert" className="vt-fade-up rounded-[2px] border border-[#F08A7E]/50 bg-[#F08A7E]/10 px-3 py-2 text-sm text-[#F08A7E]">
      {msg}
    </p>
  );
}

const DEMO_USERS = ["judge1", "admin", "tommy"];

export function LoginForm({ next, showDemo, demoPassword }: { next: string; showDemo: boolean; demoPassword: string }) {
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function submit(e?: FormEvent, creds?: { username: string; password: string }) {
    e?.preventDefault();
    const c = creds ?? { username, password };
    if (!c.username || !c.password) return setError("Enter your username and password");
    setBusy(true);
    setError(null);
    const r = await post("/api/auth/login", c);
    if (r.ok) {
      window.location.assign(next);
      return;
    }
    setBusy(false);
    setError(r.error ?? "Sign in failed");
  }

  return (
    <div className="space-y-5">
      <form onSubmit={submit} className="space-y-4" noValidate>
        <Field label="Username" name="username" autoComplete="username" autoCapitalize="none" spellCheck={false} required value={username} onChange={(e) => setUsername(e.target.value)} />
        <Field label="Password" name="password" type="password" autoComplete="current-password" required value={password} onChange={(e) => setPassword(e.target.value)} />
        <ErrorNote msg={error} />
        <Button type="submit" size="lg" className="w-full" loading={busy}>
          Sign in
        </Button>
      </form>
      <p className="text-center text-sm text-[#F4F1E9]/60">
        New here?{" "}
        <Link href={`/signup${next !== "/dashboard" ? `?next=${encodeURIComponent(next)}` : ""}`} className="font-semibold text-[#9FD8D1] hover:underline">
          Create an account
        </Link>
      </p>
      {showDemo && (
        <div className="rounded-[3px] border border-dashed border-[#72C6BD]/50 bg-[#72C6BD]/[0.06] p-4">
          <p className="text-xs font-semibold hp-mono uppercase tracking-[0.12em] text-[#72C6BD]">Judges &amp; demo logins</p>
          <p className="mt-1 text-[13px] text-[#F4F1E9]/70">
            <code className="font-mono text-[#F4F1E9]">judge1</code>…<code className="font-mono text-[#F4F1E9]">judge5</code>,{" "}
            <code className="font-mono text-[#F4F1E9]">admin</code> · password <code className="font-mono text-[#F4F1E9]">{demoPassword}</code>. Each is a member <em>and</em> an admin.
          </p>
          <div className="mt-3 flex flex-wrap gap-2">
            {DEMO_USERS.map((u) => (
              <button
                key={u}
                type="button"
                disabled={busy}
                onClick={() => {
                  setUsername(u);
                  setPassword(demoPassword);
                  submit(undefined, { username: u, password: demoPassword });
                }}
                className="rounded-md border border-[#72C6BD]/50 px-2.5 py-1 font-mono text-xs text-[#72C6BD] transition-colors hover:bg-[#72C6BD]/15 disabled:opacity-50"
              >
                Sign in as {u}
              </button>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}

export function SignupForm({ next }: { next: string }) {
  const [f, setF] = useState({ displayName: "", username: "", email: "", password: "" });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const set = (k: keyof typeof f) => (e: React.ChangeEvent<HTMLInputElement>) => setF((s) => ({ ...s, [k]: e.target.value }));

  async function submit(e: FormEvent) {
    e.preventDefault();
    if (!f.displayName || !f.email) return setError("Fill in every field");
    if (!/^[a-z0-9-]{3,24}$/i.test(f.username)) return setError("Username: 3–24 letters, numbers or dashes");
    if (f.password.length < 8) return setError("Password: at least 8 characters");
    setBusy(true);
    setError(null);
    const r = await post("/api/auth/signup", f);
    if (r.ok) {
      window.location.assign(next);
      return;
    }
    setBusy(false);
    setError(r.error ?? "Sign up failed");
  }

  return (
    <div className="space-y-5">
      <form onSubmit={submit} className="space-y-4" noValidate>
        <Field label="Your name or business" name="displayName" autoComplete="name" required maxLength={60} value={f.displayName} onChange={set("displayName")} placeholder="Nic from CoLateral" />
        <Field
          label="Username"
          name="username"
          autoComplete="username"
          autoCapitalize="none"
          spellCheck={false}
          required
          value={f.username}
          onChange={set("username")}
          placeholder="colateral"
          hint="3–24 letters, numbers or dashes"
        />
        <Field label="Email" name="email" type="email" autoComplete="email" required value={f.email} onChange={set("email")} placeholder="you@business.com" />
        <Field label="Password" name="password" type="password" autoComplete="new-password" required value={f.password} onChange={set("password")} hint="At least 8 characters" />
        <ErrorNote msg={error} />
        <Button type="submit" size="lg" className="w-full" loading={busy}>
          Create account
        </Button>
      </form>
      <p className="text-center text-sm text-[#F4F1E9]/60">
        Already a member?{" "}
        <Link href={`/login${next !== "/dashboard" ? `?next=${encodeURIComponent(next)}` : ""}`} className="font-semibold text-[#9FD8D1] hover:underline">
          Sign in
        </Link>
      </p>
    </div>
  );
}
