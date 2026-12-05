"use client";
import { useEffect } from "react";
import { usePathname } from "next/navigation";

/**
 * Content-page motion (never mounted on the world page): Lenis smooth scroll synced to GSAP ScrollTrigger
 * through gsap.ticker, ScrollTrigger reveals for [data-reveal] / panels, SplitText line+char reveals for
 * [data-split] headings. Everything is loaded lazily, reverted on route change, and skipped for
 * prefers-reduced-motion. Mounted from SiteHeader and AuthShell; a ref count keeps one instance per page.
 */
let owners = 0;

const PANEL_SEL = "main .vt-ink, main .vt-ink-strong, main [data-reveal], .vt-console-body .vt-ink, .vt-console-body .vt-ink-strong, .vt-console-body [data-reveal]";

export function HoloMotion() {
  const path = usePathname();
  useEffect(() => {
    if (owners++ > 0) return () => void owners--;
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return () => void owners--;
    let disposed = false;
    let cleanup = () => {};
    (async () => {
      const [{ gsap }, { ScrollTrigger }, { SplitText }, { default: Lenis }] = await Promise.all([
        import("gsap"),
        import("gsap/ScrollTrigger"),
        import("gsap/SplitText"),
        import("lenis"),
      ]);
      if (disposed) return;
      gsap.registerPlugin(ScrollTrigger, SplitText);
      const root = document.documentElement;

      // smooth scroll, driven by GSAP's ticker so ScrollTrigger and Lenis share one frame loop
      const lenis = new Lenis({ duration: 1.05, easing: (t) => Math.min(1, 1.001 - Math.pow(2, -10 * t)), touchMultiplier: 1.2, prevent: (node: HTMLElement) => !!node.closest?.("[role='dialog'], [data-lenis-prevent], .overflow-auto, .overflow-y-auto, .overflow-x-auto") });
      lenis.on("scroll", ScrollTrigger.update);
      const tick = (time: number) => lenis.raf(time * 1000);
      gsap.ticker.add(tick);
      gsap.ticker.lagSmoothing(0);

      const counters: [HTMLElement, string][] = [];
      const ctx = gsap.context(() => {
        // SplitText headings: masked line rise + a quick char flicker
        const splits: SplitText[] = [];
        document.querySelectorAll<HTMLElement>("[data-split]").forEach((el) => {
          if (el.closest("[data-split-done]")) return;
          const st = SplitText.create(el, { type: "lines,chars", mask: "lines", linesClass: "hp-line" });
          splits.push(st);
          el.setAttribute("data-split-done", "");
          const inView = el.getBoundingClientRect().top < window.innerHeight;
          gsap.from(st.chars, {
            yPercent: 110,
            opacity: 0,
            duration: 0.9,
            ease: "expo.out",
            stagger: { each: 0.012, from: "start" },
            scrollTrigger: inView ? undefined : { trigger: el, start: "top 88%", once: true },
            onComplete: () => {
              st.revert();
              el.removeAttribute("data-split-done");
            },
          });
        });

        // panels + marked blocks: rise, unblur, staggered per batch
        const items = gsap.utils.toArray<HTMLElement>(PANEL_SEL).filter((el) => !el.closest(".fixed, [role='dialog']") && !el.parentElement?.closest(PANEL_SEL));
        root.classList.add("hp-motion");
        gsap.set(items, { opacity: 0, y: 26 });
        ScrollTrigger.batch(items, {
          start: "top 92%",
          once: true,
          onEnter: (batch) =>
            gsap.to(batch, {
              opacity: 1,
              y: 0,
              duration: 0.9,
              ease: "power3.out",
              stagger: 0.08,
              clearProps: "transform,opacity",
              onComplete: () => batch.forEach((b) => b.classList.add("hp-in")),
            }),
        });
        // HUD counters: numbers count up from 0 the first time they scroll into view
        document.querySelectorAll<HTMLElement>("[data-count]").forEach((el) => {
          const target = Number(el.textContent?.replace(/[^0-9.]/g, ""));
          if (!Number.isFinite(target) || target <= 0) return;
          counters.push([el, el.textContent ?? ""]);
          const o = { v: 0 };
          gsap.to(o, {
            v: target,
            duration: 1.4,
            ease: "expo.out",
            scrollTrigger: { trigger: el, start: "top 95%", once: true },
            onUpdate: () => void (el.textContent = String(Math.round(o.v))),
            onComplete: () => void (el.textContent = String(target)),
          });
        });

        // anything already above the fold when the trigger can't fire
        requestAnimationFrame(() => ScrollTrigger.refresh());
      });

      cleanup = () => {
        ctx.revert();
        counters.forEach(([el, text]) => (el.textContent = text));
        gsap.ticker.remove(tick);
        lenis.destroy();
        root.classList.remove("hp-motion");
      };
    })().catch(() => {});
    return () => {
      disposed = true;
      owners--;
      cleanup();
    };
  }, [path]);
  return null;
}
