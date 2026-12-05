import type { Metadata } from "next";
import Link from "next/link";
import { SiteHeader } from "@/components/ui/SiteHeader";
import "@/components/ui/ui.css";
import { redirect } from "next/navigation";
import { getCurrentUser } from "@/lib/auth";
import { myHistory } from "@/features/community/server/coins";
import { Coin } from "@/features/community/ui/Coin";
import "@/features/community/core.css";
import "@/features/community/ui/base.css";
import "@/features/community/ui/community.css";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "My donations · Vibe Tribe" };

const fmt = (n: number) => n.toLocaleString("en-US");
const date = (iso: string) => new Date(iso).toLocaleString("en-GB", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" });
const KIND: Record<string, string> = { grant: "Welcome tips", refill: "Demo top-up", donation: "Room support", goal: "Community goal" };

export default async function DonationsPage() {
  const user = await getCurrentUser();
  if (!user) redirect("/login?next=/me/donations");
  const h = await myHistory(user);
  const given = h.given.reduce((a, d) => a + d.amount, 0);
  const pooled = h.goal.reduce((a, d) => a + d.amount, 0);
  const received = h.received.reduce((a, d) => a + d.amount, 0);

  return (
    <div className="vt-page">
    <SiteHeader user={user} />
    <main className="vtc-root" style={{ padding: "32px 16px 64px" }}>
      <div style={{ maxWidth: 820, margin: "0 auto", display: "grid", gap: 22 }}>
        <nav className="vtc-row" style={{ fontSize: 13 }}>
          <Link className="vtc-link" href="/">
            ← World map
          </Link>
        </nav>
        <header className="vtc-row" style={{ alignItems: "flex-end", justifyContent: "space-between" }}>
          <div>
            <h1 className="vtc-h" style={{ fontSize: 32 }}>
              My support
            </h1>
            <p className="vtc-muted" style={{ margin: "6px 0 0" }}>
              Tips you sent and received, {user.displayName}. <span className="vtc-sim">Simulated tips — no real money</span>
            </p>
          </div>
        </header>

        <section style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(150px, 1fr))", gap: 12 }}>
          {[
            ["Tip balance", h.balance],
            ["Given to rooms", given],
            ["Pooled to goals", pooled],
            ...(h.ownRoomSlug ? [["Received", received] as [string, number]] : []),
          ].map(([label, n]) => (
            <div key={label as string} className="vtc-panel" style={{ padding: 16 }}>
              <div className="vtc-muted" style={{ fontSize: 12, textTransform: "uppercase", letterSpacing: ".08em" }}>
                {label}
              </div>
              <div className="vtc-row" style={{ marginTop: 6, fontSize: 28, fontWeight: 800, color: "var(--vtc-sign)" }}>
                <Coin size={24} /> {fmt(n as number)}
              </div>
            </div>
          ))}
        </section>

        {h.notifications.length > 0 && (
          <section className="vtc-panel" style={{ padding: 18 }}>
            <h2 className="vtc-h" style={{ marginBottom: 12 }}>
              Thank-yous
            </h2>
            <ul className="vtc-notes">
              {h.notifications.map((n) => {
                const p = n.payload as { roomName?: string; roomSlug?: string; ownerName?: string; message?: string; amount?: number };
                return (
                  <li key={n.id} className="vtc-note" style={n.unread ? { borderColor: "var(--vtc-sign)" } : undefined}>
                    <div className="vtc-note-head">
                      {n.unread && <span className="vtc-sim" style={{ background: "var(--vtc-sign)" }}>new</span>}
                      <b>{p.ownerName}</b> of{" "}
                      <a className="vtc-link" href={`/p/${p.roomSlug}?tab=supporters`}>
                        {p.roomName}
                      </a>{" "}
                      thanked you for {p.amount} tips
                      <span className="vtc-muted" style={{ fontSize: 12, marginLeft: "auto" }}>
                        {date(n.createdAt)}
                      </span>
                    </div>
                    <div className="vtc-thanks">{p.message}</div>
                  </li>
                );
              })}
            </ul>
          </section>
        )}

        <section className="vtc-panel" style={{ padding: 18 }}>
          <h2 className="vtc-h" style={{ marginBottom: 12 }}>
            Rooms I supported
          </h2>
          {h.given.length === 0 ? (
            <div className="vtc-empty vtc-muted">
              No donations yet. Open any room on the{" "}
              <Link className="vtc-link" href="/">
                map
              </Link>{" "}
              and hit <b>Support</b>.
            </div>
          ) : (
            <ul className="vtc-notes">
              {h.given.map((d) => (
                <li key={d.id} className="vtc-note">
                  <div className="vtc-note-head">
                    <a className="vtc-link" href={`/p/${d.roomSlug}?tab=supporters`}>
                      {d.roomName}
                    </a>
                    <span className="vtc-amt">
                      <Coin size={14} /> {fmt(d.amount)}
                    </span>
                    <span className="vtc-muted" style={{ fontSize: 12, marginLeft: "auto" }}>
                      {date(d.createdAt)}
                    </span>
                  </div>
                  {d.note && <div className="vtc-note-text">“{d.note}”</div>}
                  {d.thankYou && (
                    <div className="vtc-thanks">
                      <b>Owner replied:</b> {d.thankYou}
                    </div>
                  )}
                </li>
              ))}
            </ul>
          )}
        </section>

        {h.goal.length > 0 && (
          <section className="vtc-panel" style={{ padding: 18 }}>
            <h2 className="vtc-h" style={{ marginBottom: 12 }}>
              Community goals
            </h2>
            <ul className="vtc-notes">
              {h.goal.map((g) => (
                <li key={g.id} className="vtc-note vtc-row">
                  <span style={{ flex: 1 }}>{g.title}</span>
                  <span className="vtc-amt">
                    <Coin size={14} /> {fmt(g.amount)}
                  </span>
                  <span className="vtc-muted" style={{ fontSize: 12 }}>
                    {date(g.createdAt)}
                  </span>
                </li>
              ))}
            </ul>
          </section>
        )}

        {h.ownRoomSlug && (
          <section className="vtc-panel" style={{ padding: 18 }}>
            <h2 className="vtc-h" style={{ marginBottom: 12 }}>
              Support my room received
            </h2>
            {h.received.length === 0 ? (
              <div className="vtc-muted">Nothing yet — share your room!</div>
            ) : (
              <ul className="vtc-notes">
                {h.received.map((d) => (
                  <li key={d.id} className="vtc-note">
                    <div className="vtc-note-head">
                      <b>{d.name}</b>
                      <span className="vtc-amt">
                        <Coin size={14} /> {fmt(d.amount)}
                      </span>
                      <span className="vtc-muted" style={{ fontSize: 12, marginLeft: "auto" }}>
                        {date(d.createdAt)}
                      </span>
                    </div>
                    {d.note && <div className="vtc-note-text">“{d.note}”</div>}
                    {d.thankYou ? (
                      <div className="vtc-thanks">
                        <b>You replied:</b> {d.thankYou}
                      </div>
                    ) : (
                      <a className="vtc-link" style={{ fontSize: 13 }} href={`/p/${h.ownRoomSlug}?tab=supporters`}>
                        Say thank you →
                      </a>
                    )}
                  </li>
                ))}
              </ul>
            )}
          </section>
        )}

        <section className="vtc-panel" style={{ padding: 18 }}>
          <h2 className="vtc-h" style={{ marginBottom: 12 }}>
            Ledger
          </h2>
          <table style={{ width: "100%", borderCollapse: "collapse", fontSize: 13 }}>
            <tbody>
              {h.ledger.map((l) => (
                <tr key={l.id} style={{ borderTop: "1px solid rgba(220,230,255,.1)" }}>
                  <td style={{ padding: "7px 0" }}>{KIND[l.kind] ?? l.kind}</td>
                  <td className="vtc-muted">{date(l.createdAt)}</td>
                  <td style={{ textAlign: "right", fontWeight: 700, color: l.delta > 0 ? "var(--vtc-screen)" : "var(--vtc-line)" }}>
                    {l.delta > 0 ? "+" : ""}
                    {fmt(l.delta)}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </section>
      </div>
    </main>
    </div>
  );
}
