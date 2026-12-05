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
        "rounded-md px-2 py-1.5 transition-colors sm:px-2.5",
        className,
        active ? "bg-[#F4F1E9]/10 text-[#F4F1E9]" : "text-[#F4F1E9]/70 hover:bg-[#F4F1E9]/5 hover:text-[#F4F1E9]",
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
