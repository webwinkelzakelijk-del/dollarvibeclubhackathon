import { cx } from "./cx";

export type ButtonVariant = "primary" | "teal" | "outline" | "ghost" | "danger";
export type ButtonSize = "sm" | "md" | "lg";

const VARIANT: Record<ButtonVariant, string> = {
  primary: "hp-btn hp-btn--primary",
  teal: "hp-btn hp-btn--teal",
  outline: "hp-btn text-[#DCE6FF]",
  ghost: "hp-btn hp-btn--ghost text-[#DCE6FF]/80 hover:text-[#DCE6FF]",
  danger: "hp-btn hp-btn--danger",
};
const SIZE: Record<ButtonSize, string> = {
  sm: "h-8 px-3 text-[10.5px] gap-1.5",
  md: "h-10 px-4 text-[11.5px] gap-2",
  lg: "h-12 px-6 text-[12.5px] gap-2",
};

/** HOLO chamfered button (styles in ui.css: .hp-btn). Same API as before so every form keeps working. */
export function buttonClass(variant: ButtonVariant = "primary", size: ButtonSize = "md", extra?: string) {
  return cx(
    "inline-flex select-none items-center justify-center focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#5FB6FF] disabled:pointer-events-none disabled:opacity-45",
    VARIANT[variant],
    SIZE[size],
    extra,
  );
}

