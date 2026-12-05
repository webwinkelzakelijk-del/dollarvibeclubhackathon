import "./ui.css";
import Link from "next/link";
import type { User } from "@/db/schema";
import { getCurrentUser } from "@/lib/auth";
import { Wordmark } from "./Logo";
import { SignOutButton } from "./SignOutButton";
import { NavLink } from "./NavLink";

/**
 * Shared header for non-map pages (server component).
 * Pass `user` when the page already loaded it; otherwise it reads the session itself.
 */
export async function SiteHeader({ user, wide }: { user?: User | null; wide?: boolean }) {
  const u = user === undefined ? await getCurrentUser() : user;
  return (
    <header data-vt-site-header="" className="sticky top-0 z-40 border-b border-[#F4F1E9]/10 bg-[#10151D]/85 backdrop-blur-md">
      <div className={`mx-auto flex h-14 items-center gap-2 px-4 sm:px-6 ${wide ? "max-w-[1440px]" : "max-w-6xl"}`}>
        <Link href="/" className="mr-auto rounded-md focus-visible:outline-2 focus-visible:outline-[#72C6BD]" aria-label="Vibe Tribe — world map">
          <Wordmark />
        </Link>
        <nav className="flex items-center gap-0.5 text-sm sm:gap-1">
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
            <Link href="/login" className="ml-1 rounded-lg border-[1.5px] border-[#F2C06B] px-3 py-1.5 text-sm font-semibold text-[#F2C06B] hover:bg-[#F2C06B]/10">
              Sign in
            </Link>
          )}
        </nav>
        {u && (
          <span
            className="ml-1 hidden h-8 w-8 shrink-0 place-items-center rounded-full border-[1.5px] border-[#72C6BD]/60 text-xs font-bold uppercase text-[#72C6BD] sm:grid"
            title={`Signed in as ${u.username}`}
          >
            {u.displayName.slice(0, 1)}
          </span>
        )}
      </div>
    </header>
  );
}
