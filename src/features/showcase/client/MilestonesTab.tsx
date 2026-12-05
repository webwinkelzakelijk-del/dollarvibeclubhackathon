"use client";
import type { RoomProps } from "@/extensions/types";
import { fmtDay } from "../types";
import { useRoomShowcase } from "./store";
import { DemoTag, Empty, Loading, ManageLink } from "./bits";
import "./showcase.css";

/** Profile tab "milestones": a dated timeline, newest first. */
export function MilestonesTab({ room }: RoomProps) {
  const { data, error } = useRoomShowcase(room.slug);
  const p = room.profile;
  if (error) return <Empty>Couldn&apos;t load the timeline right now.</Empty>;
  if (!data) return <Loading />;
  const today = new Date().toISOString().slice(0, 10);
  return (
    <div className="vts-tab" style={{ ["--vts-brand" as string]: p.brand?.primary ?? "#F2C06B" }}>
      {data.milestones.length ? (
        <ol className="vts-timeline">
          {data.milestones.map((m, i) => (
            <li key={m.id} className={i === 0 ? "is-latest" : ""}>
              <time dateTime={m.date}>
                {fmtDay(m.date)}
                {m.date > today && <em> · upcoming</em>}
              </time>
              <span className="vts-node" aria-hidden />
              <div className="vts-ms">
                <h3>
                  {m.title} {m.isDemo && <DemoTag />}
                </h3>
                {m.body && <p>{m.body}</p>}
                {m.url && (
                  <a href={m.url} target="_blank" rel="noopener noreferrer nofollow">
                    Read more ↗
                  </a>
                )}
              </div>
            </li>
          ))}
        </ol>
      ) : (
        <Empty>No milestones yet. Shipped v1, 100 users, first customer — {p.ownerName || p.name}&apos;s story will land here.</Empty>
      )}
      {data.canManage && <ManageLink slug={room.slug} section="milestones" />}
    </div>
  );
}
