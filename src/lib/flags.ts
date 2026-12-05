/**
 * Product feature flags (build-time, NEXT_PUBLIC_* so client and server agree).
 * SHOW_PEOPLE: walking visitors, residents, team tags, reactions and decorative human
 * figures on the map (2D + 3D). Off for now (Kevin, 5 Dec); set NEXT_PUBLIC_SHOW_PEOPLE=1 to restore.
 */
export const SHOW_PEOPLE = process.env.NEXT_PUBLIC_SHOW_PEOPLE === "1";
