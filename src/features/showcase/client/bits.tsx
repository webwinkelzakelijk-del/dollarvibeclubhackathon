"use client";
import type { ReactNode } from "react";

export function DemoTag() {
  return (
    <span className="vts-demo-tag" title="Demo content based on the brief — the owner can replace it">
      Demo
    </span>
  );
}
export function Empty({ children, action }: { children: ReactNode; action?: ReactNode }) {
  return (
    <div className="vts-empty">
      <p>{children}</p>
      {action}
    </div>
  );
}
export function Loading() {
  return (
    <div className="vts-loading" aria-busy="true" aria-label="Loading">
      <i />
      <i />
      <i />
    </div>
  );
}
export function ManageLink({ slug, section }: { slug: string; section: string }) {
  return (
    <p className="vts-manage">
      <a href={`/dashboard/showcase?room=${encodeURIComponent(slug)}#${section}`}>Manage this showcase →</a>
    </p>
  );
}
