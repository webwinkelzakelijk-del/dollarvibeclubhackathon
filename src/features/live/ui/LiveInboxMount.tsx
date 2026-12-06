"use client";
import dynamic from "next/dynamic";

/** R-3: the owner doorbell pop-up, loaded lazily on every page (root layout) so it never weighs on first paint. */
const LiveInbox = dynamic(() => import("./LiveInbox").then((m) => m.LiveInbox), { ssr: false });

export function LiveInboxMount() {
  return <LiveInbox />;
}
