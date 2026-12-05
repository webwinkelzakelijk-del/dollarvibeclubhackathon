"use client";
import { useEffect, useState } from "react";
import { loginHref } from "../client";

/** "/login?next=<current url>" — computed after mount so SSR'd deep links hydrate cleanly. */
export function SignInLink({ children = "Sign in", className = "vtc-link" }: { children?: React.ReactNode; className?: string }) {
  const [href, setHref] = useState("/login");
  useEffect(() => setHref(loginHref()), []);
  return (
    <a className={className} href={href} onClick={(e) => (e.currentTarget.href = loginHref())}>
      {children}
    </a>
  );
}
