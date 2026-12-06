"use client";
/**
 * R-3 REALTIME BRAND SPACE — public API (`@/features/live`).
 *
 * UI (mount these):
 *   <LiveInbox />                                  once, in the root layout: owner/co-owner doorbell pop-ups anywhere
 *   <LiveDoor slug onEnter={(slug) => …} />        on the FIRST room view (C-3): OPEN -> Step inside, RING -> Ring the bell,
 *                                                  LOCKED -> notice; hosts get the OPEN/RING/LOCKED switch. onEnter = STEP INSIDE.
 *   <LiveSpace slug onLeave={() => …} />           over the walk-in brand space (R-1): joins it, presence, chat, reactions,
 *                                                  typing, toasts, audio/video dock, tile grid + meeting screen, host controls.
 *   /live/<slug>                                   standalone fallback (door -> 2D floor + LiveSpace).
 *
 * For R-1's 3D space (no React needed, zero allocations per frame):
 *   setLocalPose(x, z, yaw, anim?)                 every frame or on change; sent ~5 Hz only when it moved
 *   stepRemotes(dt); for (const r of remotes.values()) …   eased remote poses {pid, x, z, r, anim}
 *   getLive().space?.roster                        Participant[] (name, avatar {color, initials, kind}, host, media)
 *   subscribeLive(cb)                              roster / chat / floaters changed (getLive().floaters: emoji reactions by pid)
 *   liveMeetingVideo()                             <video> showing the current screen share -> new THREE.VideoTexture(v)
 *   onMeetingChange((video | null, {pid, name} | null) => …)   show / hide the meeting screen
 *   mesh.streamsOf(participant).cam                a participant's camera MediaStream (for in-world video bubbles)
 */
export { LiveDoor } from "./ui/LiveDoor";
export { LiveInbox } from "./ui/LiveInbox";
export { LiveSpace } from "./ui/LiveSpace";
export { LiveBrandSpace } from "./ui/LiveBrandSpace";
export { getLive, subscribeLive, useLive, setLocalPose, stepRemotes, remotes, fetchDoor } from "./client/store";
export { mesh, useMesh } from "./client/rtc";
export type { Participant, ChatMsg, DoorState, LiveAccess } from "./shared";

import { mesh } from "./client/rtc";
export const liveMeetingVideo = () => mesh.meetingVideo();
export const onMeetingChange = (cb: Parameters<typeof mesh.onMeetingChange>[0]) => mesh.onMeetingChange(cb);
