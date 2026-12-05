"use client";
import { base } from "./icons";
import { Icon } from "./modal-icons";

/** Small monochrome glyphs for share targets (drawn, not brand assets). */
export function TargetGlyph({ id }: { id: string }) {
  switch (id) {
    case "x":
      return (
        <svg {...base}>
          <path d="M5 4.5l14 15M19 4.5l-14 15" />
        </svg>
      );
    case "linkedin":
      return (
        <svg {...base}>
          <rect x="3.5" y="3.5" width="17" height="17" rx="3" />
          <path d="M8 10.5v6M8 7.5v.01M12 16.5v-6M12 13a2.5 2.5 0 0 1 5 0v3.5" />
        </svg>
      );
    case "facebook":
      return (
        <svg {...base}>
          <path d="M14.5 20.5v-7.5h2.6l.4-3h-3v-1.8c0-.9.3-1.5 1.6-1.5h1.5V4c-.3 0-1.2-.1-2.2-.1-2.2 0-3.7 1.3-3.7 3.8V10H9v3h2.7v7.5" />
        </svg>
      );
    case "whatsapp":
      return (
        <svg {...base}>
          <path d="M4 20l1.3-4.2A8.5 8.5 0 1 1 8.4 19z" />
          <path d="M9 8.5c0 3.5 3 6.5 6.5 6.5l1-1.6-2-1-1 .9c-1.2-.5-2.3-1.6-2.8-2.8l.9-1-1-2z" />
        </svg>
      );
    case "telegram":
      return (
        <svg {...base}>
          <path d="M20.5 4L3.5 11l5.5 2 2 6 3-3.6 4.5 3.6z" />
          <path d="M9 13l8-6" />
        </svg>
      );
    case "reddit":
      return (
        <svg {...base}>
          <ellipse cx="12" cy="14" rx="7.5" ry="5.5" />
          <path d="M12 8.5l1.2-4.5 4 1" />
          <circle cx="18.5" cy="5.2" r="1.2" />
          <path d="M9 13.5v.01M15 13.5v.01M9.5 16.3c1.5.9 3.5.9 5 0" />
        </svg>
      );
    case "bluesky":
      return (
        <svg {...base}>
          <path d="M12 11c-1.8-3.4-5-6-7-6-1.4 0-1 3.2-.5 5 .6 2 2.7 2.6 4.6 2.3-2.8.5-4 2-2.4 3.7 2.3 2.4 4 .3 5.3-2.6 1.3 2.9 3 5 5.3 2.6 1.6-1.7.4-3.2-2.4-3.7 1.9.3 4-.3 4.6-2.3.5-1.8.9-5-.5-5-2 0-5.2 2.6-7 6z" />
        </svg>
      );
    case "email":
      return (
        <svg {...base}>
          <rect x="3.5" y="5.5" width="17" height="13" rx="2.5" />
          <path d="M4 7l8 6 8-6" />
        </svg>
      );
    default:
      return <Icon.share />;
  }
}
