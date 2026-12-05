/* Code-made line icons (1.6px strokes, currentColor). */
type P = { size?: number };
const S = ({ size = 18, children }: P & { children: React.ReactNode }) => (
  <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.7} strokeLinecap="round" strokeLinejoin="round" aria-hidden focusable="false">
    {children}
  </svg>
);

export const InboxIcon = (p: P) => (
  <S {...p}>
    <path d="M4 13.5 6.2 6.4A2 2 0 0 1 8.1 5h7.8a2 2 0 0 1 1.9 1.4L20 13.5" />
    <path d="M4 13.5V17a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-3.5h-4.6l-1.2 2h-4.4l-1.2-2z" />
  </S>
);
export const PeopleIcon = (p: P) => (
  <S {...p}>
    <circle cx="9" cy="8.5" r="3.2" />
    <path d="M3.5 19c.6-3.2 2.8-5 5.5-5s4.9 1.8 5.5 5" />
    <circle cx="16.8" cy="9.5" r="2.5" />
    <path d="M15.6 14.2c2.4-.4 4.4 1 4.9 4" />
  </S>
);
export const ChatIcon = (p: P) => (
  <S {...p}>
    <path d="M5 5.5h14a1.5 1.5 0 0 1 1.5 1.5v8.5A1.5 1.5 0 0 1 19 17h-7l-4.5 3.2V17H5a1.5 1.5 0 0 1-1.5-1.5V7A1.5 1.5 0 0 1 5 5.5z" />
  </S>
);
export const ConnectIcon = (p: P) => (
  <S {...p}>
    <circle cx="9.5" cy="8.5" r="3.2" />
    <path d="M4 19c.6-3.2 2.8-5 5.5-5 1.4 0 2.6.4 3.6 1.2" />
    <path d="M18 13v6M15 16h6" />
  </S>
);
export const CheckIcon = (p: P) => (
  <S {...p}>
    <path d="m5 12.5 4.2 4L19 7" />
  </S>
);
export const CloseIcon = (p: P) => (
  <S {...p}>
    <path d="M6 6l12 12M18 6 6 18" />
  </S>
);
export const BackIcon = (p: P) => (
  <S {...p}>
    <path d="M14.5 6 8.5 12l6 6" />
  </S>
);
export const SendIcon = (p: P) => (
  <S {...p}>
    <path d="M4.5 11.6 19.5 4.5l-4.7 15-3.2-6.3z" />
    <path d="m11.6 13.2 7.9-8.7" />
  </S>
);
export const PinIcon = (p: P) => (
  <S {...p}>
    <path d="M12 21s6-5.6 6-10.5A6 6 0 0 0 6 10.5C6 15.4 12 21 12 21z" />
    <circle cx="12" cy="10.5" r="2.2" />
  </S>
);
export const GroupIcon = (p: P) => (
  <S {...p}>
    <circle cx="12" cy="7.5" r="2.6" />
    <circle cx="5.8" cy="10" r="2.1" />
    <circle cx="18.2" cy="10" r="2.1" />
    <path d="M7.5 18.5c.5-2.8 2.3-4.4 4.5-4.4s4 1.6 4.5 4.4M2.8 17.2c.3-1.8 1.4-2.9 3-3.1M21.2 17.2c-.3-1.8-1.4-2.9-3-3.1" />
  </S>
);
export const TeamIcon = (p: P) => (
  <S {...p}>
    <path d="M4 20V9.5L12 4l8 5.5V20" />
    <path d="M9.5 20v-5.5h5V20" />
    <path d="M8 11h.01M16 11h.01" />
  </S>
);
export const GearIcon = (p: P) => (
  <S {...p}>
    <circle cx="12" cy="12" r="3" />
    <path d="M12 3.5v2.2M12 18.3v2.2M20.5 12h-2.2M5.7 12H3.5M18 6l-1.6 1.6M7.6 16.4 6 18M18 18l-1.6-1.6M7.6 7.6 6 6" />
  </S>
);
export const PlusIcon = (p: P) => (
  <S {...p}>
    <path d="M12 5v14M5 12h14" />
  </S>
);
export const GoIcon = (p: P) => (
  <S {...p}>
    <path d="M5 12h13M13 6.5l5.5 5.5-5.5 5.5" />
  </S>
);
export const BlockIcon = (p: P) => (
  <S {...p}>
    <circle cx="12" cy="12" r="8" />
    <path d="m6.4 6.4 11.2 11.2" />
  </S>
);
export const BotIcon = (p: P) => (
  <S {...p}>
    <rect x="5" y="8" width="14" height="10" rx="3" />
    <path d="M12 4.5V8M9.5 13h.01M14.5 13h.01" />
  </S>
);
