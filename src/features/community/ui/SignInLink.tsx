"use client";
import { useSyncExternalStore } from "react";
import { loginHref } from "../client";

const noopSubscribe = () => () => {};

/** "/login?next=<current url>" — resolved after hydration so SSR'd deep links hydrate cleanly. */
export function SignInLink({ children = "Sign in", className = "vtc-link" }: { children?: React.ReactNode; className?: string }) {
  const href = useSyncExternalStore(noopSubscribe, loginHref, () => "/login");
  return (
    <a className={className} href={href}>
      {children}
    </a>
  );
}
