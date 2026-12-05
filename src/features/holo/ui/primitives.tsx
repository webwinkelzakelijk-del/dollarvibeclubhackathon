"use client";
/**
 * HOLO primitives: Panel, Card, Button, Tag, Chip, Input, Label, Sq, Glyph.
 * All visuals live in src/styles/holo.css; these only pick classes.
 *
 * Corners: pass `cut` as a string of corner codes, e.g. "tl", "br", "tl br", "tr bl".
 */
import { forwardRef, type ButtonHTMLAttributes, type HTMLAttributes, type InputHTMLAttributes, type ReactNode } from "react";
import { sfxProps, type HoloSfx } from "./sound";

export function cx(...c: (string | false | null | undefined)[]) {
  return c.filter(Boolean).join(" ");
}

export type Corners = string; // "tl" | "tr" | "br" | "bl" combos, space-separated

/** Classes for a chamfered shape with an optional hairline that follows it. */
export function cutClasses(cut: Corners = "", hair: boolean | "strong" | "glow" | "gold" = true, size?: "sm" | "lg") {
  const corners = cut.split(/\s+/).filter(Boolean).map((c) => `holo-cut-${c}`);
  return cx(
    "holo-cut",
    ...corners,
    size === "sm" && "holo-cut-sm",
    size === "lg" && "holo-cut-lg",
    hair && "holo-hair",
    hair === "strong" && "holo-hair-strong",
    hair === "glow" && "holo-hair-glow",
    hair === "gold" && "holo-hair-gold",
  );
}

type PanelProps = HTMLAttributes<HTMLDivElement> & {
  cut?: Corners;
  hair?: boolean | "strong" | "glow" | "gold";
  /** glass = blurred (static panels only), solid = opaque, sheen = gradient, none = transparent */
  surface?: "glass" | "solid" | "sheen" | "none";
  size?: "sm" | "lg";
};

export const Panel = forwardRef<HTMLDivElement, PanelProps>(function Panel(
  { cut = "tl br", hair = true, surface = "glass", size, className, ...rest },
  ref,
) {
  return (
    <div
      ref={ref}
      className={cx(cutClasses(cut, hair, size), surface !== "none" && `holo-${surface}`, className)}
      {...rest}
    />
  );
});

/** A numbered card (how-to, room tiles): tag "001" top-right with a square marker. */
export function Card({
  index,
  cut = "tl br",
  className,
  children,
  ...rest
}: PanelProps & { index?: number }) {
  return (
    <Panel cut={cut} surface="sheen" className={cx("holo-card", className)} {...rest}>
      {index != null && (
        <span className="holo-card-index holo-num">
          <i className="holo-sq" />
          {String(index).padStart(3, "0")}
        </span>
      )}
      {children}
    </Panel>
  );
}

type ButtonProps = ButtonHTMLAttributes<HTMLButtonElement> & {
  variant?: "primary" | "glass" | "ghost" | "gold" | "line";
  size?: "sm" | "md" | "lg";
  cut?: Corners;
  /** show the pixel ▸ glyph before the label */
  glyph?: boolean | "menu" | "list" | "filter";
  sfx?: HoloSfx | false;
};

export const Button = forwardRef<HTMLButtonElement, ButtonProps>(function Button(
  { variant = "line", size = "md", cut = "tr", glyph = false, sfx = "click", className, children, type = "button", ...rest },
  ref,
) {
  const hair = variant === "ghost" ? false : variant === "primary" || variant === "gold" ? false : true;
  return (
    <button
      ref={ref}
      type={type}
      className={cx(
        "holo-btn",
        variant !== "ghost" && cutClasses(cut, hair),
        variant === "primary" && "holo-btn-primary",
        variant === "glass" && "holo-btn-glass",
        variant === "gold" && "holo-btn-gold",
        variant === "ghost" && "holo-btn-ghost",
        size === "sm" && "holo-btn-sm",
        size === "lg" && "holo-btn-lg",
        className,
      )}
      {...(sfx ? sfxProps(sfx) : {})}
      {...rest}
    >
      {glyph && <Glyph kind={glyph === true ? "play" : glyph} />}
      <span>{children}</span>
    </button>
  );
});

/** Tiny pixel glyphs drawn with squares (no icon font). */
export function Glyph({ kind = "play" }: { kind?: "play" | "menu" | "list" | "filter" }) {
  const map: Record<string, number[]> = {
    // 3x3 grids, 1 = on
    play: [1, 0, 0, 1, 1, 0, 1, 0, 0],
    menu: [1, 0, 1, 0, 0, 0, 1, 0, 1],
    list: [1, 1, 1, 0, 0, 0, 1, 1, 1],
    filter: [0, 1, 0, 1, 1, 1, 0, 1, 0],
  };
  return (
    <span className="holo-glyph" style={{ gridTemplateColumns: "repeat(3, 2px)", gridAutoRows: "2px" }} aria-hidden>
      {map[kind].map((on, i) => (
        <i key={i} style={{ opacity: on }} />
      ))}
    </span>
  );
}

export function Tag({
  tone = "glow",
  className,
  ...rest
}: HTMLAttributes<HTMLSpanElement> & { tone?: "glow" | "gold" | "teal" | "dim" }) {
  return <span className={cx("holo-tag holo-cut holo-cut-tr holo-cut-sm", tone !== "glow" && `holo-tag-${tone}`, className)} {...rest} />;
}

export function Chip({
  active = false,
  count,
  className,
  children,
  ...rest
}: ButtonHTMLAttributes<HTMLButtonElement> & { active?: boolean; count?: number }) {
  return (
    <button type="button" aria-pressed={active} className={cx("holo-chip", cutClasses("tr", true, "sm"), className)} {...sfxProps("tick")} {...rest}>
      <i className={cx("holo-sq", !active && "holo-sq-hollow")} style={{ width: 5, height: 5 }} />
      <span>{children}</span>
      {count != null && <span className="holo-dim">{String(count).padStart(2, "0")}</span>}
    </button>
  );
}

export const Input = forwardRef<HTMLInputElement, InputHTMLAttributes<HTMLInputElement> & { wrapClassName?: string; icon?: ReactNode }>(
  function Input({ className, wrapClassName, icon, ...rest }, ref) {
    return (
      <span className={cx(cutClasses("tl"), "holo-input-wrap", wrapClassName)}>
        {icon && <span className="holo-input-icon">{icon}</span>}
        <input ref={ref} className={cx("holo-input", !!icon && "holo-input-has-icon", className)} {...rest} />
      </span>
    );
  },
);

export function Label({ className, dim, sm, ...rest }: HTMLAttributes<HTMLSpanElement> & { dim?: boolean; sm?: boolean }) {
  return <span className={cx("holo-label", sm && "holo-label-sm", dim && "holo-dim", className)} {...rest} />;
}

export function Sq({ hollow, className, size = 6 }: { hollow?: boolean; className?: string; size?: number }) {
  return <i className={cx("holo-sq", hollow && "holo-sq-hollow", className)} style={{ width: size, height: size }} aria-hidden />;
}
