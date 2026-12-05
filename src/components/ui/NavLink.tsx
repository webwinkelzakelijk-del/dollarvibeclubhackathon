"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";
import type { ReactNode } from "react";
import { cx } from "./cx";

export function NavLink({ href, children, short, className }: { href: string; children: ReactNode; short?: string; className?: string }) {
  const path = usePathname();
  const active = href === "/" ? path === "/" : path === href || path.startsWith(href + "/");
  return (
    <Link
      href={href}
      aria-current={active ? "page" : undefined}
      className={cx(
        "relative px-1.5 py-1.5 transition-colors sm:px-2.5",
        className,
        active ? "text-[#F4F1E9] [text-shadow:0_0_10px_rgba(114,198,189,0.8)] after:absolute after:inset-x-2 after:-bottom-[13px] after:h-px after:bg-[#9FD8D1] after:shadow-[0_0_8px_#72C6BD]" : "text-[#F4F1E9]/60 hover:text-[#F4F1E9]",
      )}
    >
      {short ? (
        <>
          <span className="sm:hidden">{short}</span>
          <span className="hidden sm:inline">{children}</span>
        </>
      ) : (
        children
      )}
    </Link>
  );
}
