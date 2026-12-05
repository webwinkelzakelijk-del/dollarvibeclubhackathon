import "./ui.css";
import { HoloMotion } from "./HoloMotion";
import Link from "next/link";
import type { User } from "@/db/schema";
import { getCurrentUser } from "@/lib/auth";
import { Wordmark } from "./Logo";
import { SignOutButton } from "./SignOutButton";
import { NavLink } from "./NavLink";
import { buttonClass } from "./button-class";

/**
 * Shared header for non-map pages (server component).
 * Pass `user` when the page already loaded it; otherwise it reads the session itself.
 */
export async function SiteHeader({ user, wide }: { user?: User | null; wide?: boolean }) {
  const u = user === undefined ? await getCurrentUser() : user;
  return (
    <header data-vt-site-header="" className="sticky top-0 z-40 border-b border-[rgba(244,241,233,0.18)] bg-[#10151d]/80 backdrop-blur-[14px]">
      <div className={`mx-auto flex h-14 items-center gap-2 px-4 sm:px-6 ${wide ? "max-w-[1440px]" : "max-w-6xl"}`}>
        <Link href="/" className="mr-auto rounded-md focus-visible:outline-2 focus-visible:outline-[#72C6BD]" aria-label="Vibe Tribe — world map">
          <Wordmark />
        </Link>
        <nav className="hp-mono flex min-w-0 items-center gap-0 text-[10px] uppercase tracking-[0.04em] sm:gap-1 sm:text-[11px] sm:tracking-[0.12em]">
          <NavLink href="/" short="Map">
            World map
          </NavLink>
          <NavLink href="/pricing" className={u ? "hidden md:inline-block" : undefined}>
            Pricing
          </NavLink>
          {u && <NavLink href="/dashboard">Dashboard</NavLink>}
          {u?.role === "admin" && <NavLink href="/admin">Admin</NavLink>}
          {u ? (
            <SignOutButton />
          ) : (
            <Link href="/login" className={buttonClass("primary", "sm", "ml-1")}>
              Sign in
            </Link>
          )}
        </nav>
        {u && (
          <span
            className="ml-1 hidden h-8 w-8 shrink-0 place-items-center border border-[#72C6BD]/60 hp-mono text-xs font-bold uppercase text-[#72C6BD] sm:grid"
            title={`Signed in as ${u.username}`}
          >
            {u.displayName.slice(0, 1)}
          </span>
        )}
      </div>
      <HoloMotion />
    </header>
  );
}
