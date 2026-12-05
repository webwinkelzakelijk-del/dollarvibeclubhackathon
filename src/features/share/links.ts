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
    text: `Explore Vibe Tribe, a world where any business can open a room${roomCount ? ` (${roomCount} rooms and counting)` : ""}.`,
  };
}

export function shareTargets({ url, title, text }: ShareText): ShareTarget[] {
  const e = encodeURIComponent;
  return [
    { id: "x", label: "X", href: `https://x.com/intent/post?text=${e(text)}&url=${e(url)}` },
    { id: "linkedin", label: "LinkedIn", href: `https://www.linkedin.com/sharing/share-offsite/?url=${e(url)}` },
    { id: "facebook", label: "Facebook", href: `https://www.facebook.com/sharer/sharer.php?u=${e(url)}` },
    { id: "whatsapp", label: "WhatsApp", href: `https://wa.me/?text=${e(`${text} ${url}`)}` },
    { id: "telegram", label: "Telegram", href: `https://t.me/share/url?url=${e(url)}&text=${e(text)}` },
    { id: "reddit", label: "Reddit", href: `https://www.reddit.com/submit?url=${e(url)}&title=${e(text)}` },
    { id: "bluesky", label: "Bluesky", href: `https://bsky.app/intent/compose?text=${e(`${text} ${url}`)}` },
    { id: "email", label: "Email", href: `mailto:?subject=${e(title)}&body=${e(`${text}\n\n${url}`)}` },
  ];
}

export function embedSnippets(origin: string, slug: string): { iframe: string; script: string } {
  const src = `${origin}/embed/${encodeURIComponent(slug)}`;
  return {
    script: `<script src="${origin}/embed.js" data-room="${slug}" async></script>`,
    iframe: `<iframe src="${src}" title="Vibe Tribe room" width="100%" height="220" style="border:0;max-width:560px;border-radius:18px;overflow:hidden" loading="lazy" allow="clipboard-write"></iframe>`,
  };
}
