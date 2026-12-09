/**
 * Small motion helpers (Phase 2 micro-animations). No library: the Web Animations
 * API and CSS only. Everything is skipped when the person asks for reduced motion.
 */
import { useEffect, useLayoutEffect, useRef, useState, type RefObject } from "react";

// useLayoutEffect warns during server rendering; motion only matters in the browser.
const useIsoLayoutEffect = typeof window === "undefined" ? useEffect : useLayoutEffect;

export const prefersReducedMotion = () =>
  typeof window !== "undefined" && window.matchMedia("(prefers-reduced-motion: reduce)").matches;

const EASE = "cubic-bezier(0.2, 0.8, 0.2, 1)";

type Box = { top: number; left: number; width: number; height: number };
/**
 * Where each indicator group last was, and where its last move started. A group that
 * remounts (the sidebar on a new page) glides from there instead of appearing in place.
 */
const memory = new Map<string, { box: Box; from: Box | null; at: number }>();
const same = (a: Box, b: Box) =>
  Math.abs(a.top - b.top) < 0.5 && Math.abs(a.left - b.left) < 0.5 && Math.abs(a.width - b.width) < 0.5 && Math.abs(a.height - b.height) < 0.5;
const frame = (x: Box) => ({ transform: `translate(${x.left}px, ${x.top}px)`, width: `${x.width}px`, height: `${x.height}px` });

/**
 * A highlight that slides to the selected item of a group (sidebar, segmented
 * filters, tabs). Attach the returned ref to an element with the `nav-indicator`
 * class inside `container`; `selector` finds the selected item (e.g. `[aria-current="page"]`).
 * Moves use explicit from → to keyframes, so the slide always starts from the
 * previous item, never from the corner.
 */
export function useSlidingIndicator<T extends HTMLElement = HTMLSpanElement>(
  container: RefObject<HTMLElement | null>,
  selector: string,
  deps: unknown[],
  memoryKey?: string,
) {
  const indicator = useRef<T>(null);
  const shown = useRef<Box | null>(null);
  useIsoLayoutEffect(() => {
    const root = container.current;
    const pill = indicator.current;
    if (!root || !pill) return;
    const measure = (animate: boolean) => {
      const el = root.querySelector<HTMLElement>(selector);
      if (!el || el.offsetParent === null) {
        pill.style.opacity = "0";
        shown.current = null;
        return;
      }
      const a = el.getBoundingClientRect();
      const r = root.getBoundingClientRect();
      const box = { top: a.top - r.top + root.scrollTop, left: a.left - r.left + root.scrollLeft, width: a.width, height: a.height };
      // Start point: where it is on screen now (mid-slide), where it was, or where the last page left it.
      let from: Box | null = shown.current;
      if (from && pill.getAnimations().some((x) => x.playState === "running")) {
        const p = pill.getBoundingClientRect();
        from = { top: p.top - r.top + root.scrollTop, left: p.left - r.left + root.scrollLeft, width: p.width, height: p.height };
      }
      if (!from && memoryKey) {
        const m = memory.get(memoryKey);
        // A move that started a moment ago on the page being left: replay it from its start.
        if (m) from = m.from && performance.now() - m.at < 600 ? m.from : m.box;
      }
      Object.assign(pill.style, frame(box), { opacity: "1" });
      const moved = !!from && !same(from, box);
      if (animate && moved && from && !prefersReducedMotion()) {
        pill.getAnimations().forEach((x) => x.cancel());
        pill.animate([frame(from), frame(box)], { duration: 360, easing: EASE });
      }
      if (memoryKey && (moved || !memory.has(memoryKey)))
        memory.set(memoryKey, { box, from: moved ? from : null, at: performance.now() });
      else if (memoryKey) memory.set(memoryKey, { ...memory.get(memoryKey)!, box });
      shown.current = box;
    };
    measure(true);
    // Size changes (sidebar collapsed, window resized) snap; selection changes slide.
    const ro = new ResizeObserver(() => measure(false));
    ro.observe(root);
    // The selection can change without a re-render of this component (Radix tabs).
    const mo = new MutationObserver(() => measure(true));
    mo.observe(root, { subtree: true, attributes: true, attributeFilter: ["aria-current", "aria-pressed", "aria-selected"] });
    return () => {
      ro.disconnect();
      mo.disconnect();
    };
  }, deps);
  return indicator;
}

/**
 * Table rows that move: rows already shown glide to their new place when the list
 * is filtered or re-sorted (FLIP), new rows fade up, and a row or two that disappear
 * (deleted, voided) fade out instead of vanishing. Attach to a <table> or any
 * element holding a <tbody>.
 */
export function useRowMotion(ref: RefObject<HTMLElement | null>) {
  const positions = useRef(new WeakMap<Element, number>());
  // Every render: compare each row's offset with the last one and animate the difference.
  useIsoLayoutEffect(() => {
    const root = ref.current;
    if (!root || prefersReducedMotion()) return;
    const rows = root.querySelectorAll<HTMLElement>("tbody > tr:not([data-row-ghost])");
    rows.forEach((row) => {
      const top = row.offsetTop;
      const before = positions.current.get(row);
      positions.current.set(row, top);
      if (before !== undefined && before !== top && Math.abs(before - top) < 2000) {
        row.animate(
          [{ transform: `translateY(${before - top}px)` }, { transform: "translateY(0)" }],
          { duration: 280, easing: EASE },
        );
      }
    });
  });
  // Removed rows: when only a few go (a delete, not a filter change), leave a fading copy behind.
  // The table body can appear later (after loading), so check each render which body is watched.
  const watched = useRef<{ body: Element; observer: MutationObserver } | null>(null);
  useEffect(() => {
    const body = ref.current?.querySelector("tbody") ?? null;
    if (watched.current?.body === body) return;
    watched.current?.observer.disconnect();
    watched.current = null;
    if (!body || typeof MutationObserver === "undefined") return;
    const observer = new MutationObserver((records) => {
      if (prefersReducedMotion()) return;
      const removed = records.flatMap((r) =>
        [...r.removedNodes]
          .filter(
            (n): n is HTMLTableRowElement =>
              n instanceof HTMLTableRowElement && !n.hasAttribute("data-row-ghost"),
          )
          .map((row) => ({ row, next: r.nextSibling })),
      );
      const added = records.reduce(
        (n, r) =>
          n +
          [...r.addedNodes].filter(
            (x) => x instanceof HTMLTableRowElement && !x.hasAttribute("data-row-ghost"),
          ).length,
        0,
      );
      if (!removed.length || removed.length > 2 || added > 0) return;
      for (const { row, next } of removed) {
        const ghost = row.cloneNode(true) as HTMLTableRowElement;
        ghost.setAttribute("data-row-ghost", "");
        ghost.setAttribute("aria-hidden", "true");
        ghost.style.pointerEvents = "none";
        body.insertBefore(ghost, next && next.parentNode === body ? next : null);
        ghost
          .animate(
            [
              { opacity: 1, transform: "translateX(0)" },
              { opacity: 0, transform: "translateX(-12px)" },
            ],
            { duration: 220, easing: "ease-in", fill: "forwards" },
          )
          .finished.catch(() => undefined)
          .finally(() => {
            // Rows below close the gap smoothly.
            const rows = [
              ...body.querySelectorAll<HTMLElement>(":scope > tr:not([data-row-ghost])"),
            ].map((r) => [r, r.offsetTop] as const);
            ghost.remove();
            for (const [r, top] of rows) {
              const delta = top - r.offsetTop;
              if (delta)
                r.animate(
                  [{ transform: `translateY(${delta}px)` }, { transform: "translateY(0)" }],
                  { duration: 240, easing: EASE },
                );
              positions.current.set(r, r.offsetTop);
            }
          });
      }
    });
    observer.observe(body, { childList: true });
    watched.current = { body, observer };
  });
  useEffect(() => () => watched.current?.observer.disconnect(), []);
}

/** Counts a number up from zero when it first appears (and eases to new values). */
export function useCountUp(target: number, duration = 900, initial = 0) {
  // Starts at `initial` (zero by default, also on the server), so the first paint never flashes the final figure.
  const [value, setValue] = useState(initial);
  const from = useRef(initial);
  useEffect(() => {
    if (prefersReducedMotion() || !Number.isFinite(target)) {
      setValue(target);
      from.current = target;
      return;
    }
    const start = performance.now();
    const origin = from.current;
    let frame = 0;
    const tick = (now: number) => {
      const t = Math.min(1, (now - start) / duration);
      const eased = 1 - (1 - t) ** 3;
      setValue(origin + (target - origin) * eased);
      if (t < 1) frame = requestAnimationFrame(tick);
      else from.current = target;
    };
    frame = requestAnimationFrame(tick);
    return () => {
      cancelAnimationFrame(frame);
      from.current = target;
    };
  }, [target, duration]);
  return value;
}
