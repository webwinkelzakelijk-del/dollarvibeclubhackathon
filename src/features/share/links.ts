/** Share URLs + prefilled copy. Pure, client + server safe. */

export type ShareTarget = {
  id: string;
  label: string;
  href: string;
};

export type ShareText = { url: string; title: string; text: string };

export function possessive(name: string): string {
  return /s$/i.test(name.trim()) ? `${name.trim()}'` : `${name.trim()}'s`;
}

export function profilePath(slug: string): string {
  return `/p/${encodeURIComponent(slug)}`;
}

export function roomShareText(origin: string, room: { slug: string; profile: { name: string; tagline: string } }): ShareText {
  return {
    url: `${origin}${profilePath(room.slug)}`,
    title: `${room.profile.name} on Vibe Tribe`,
    text: `Step inside ${possessive(room.profile.name)} room on Vibe Tribe: ${room.profile.tagline}`,
  };
}

export function worldShareText(origin: string, roomCount?: number): ShareText {
  return {
    url: `${origin}/`,
    title: "Vibe Tribe",
    text: `Explore Vibe Tribe, the virtual business district where any brand can open a room${roomCount ? ` (${roomCount} businesses and counting)` : ""}.`,
  };
}
