import type { LucideIcon } from "lucide-react";

/**
 * Two icons in one spot that morph into each other: the outgoing one turns and
 * shrinks away while the incoming one turns in (menu ↔ close, sun ↔ moon,
 * show ↔ hide). `on` picks the second icon. Instant with reduced motion.
 */
export function IconMorph({ on, off: Off, to: On, className = "size-4" }: { on: boolean; off: LucideIcon; to: LucideIcon; className?: string }) {
  const base = `${className} col-start-1 row-start-1 transition-[transform,opacity] duration-300 ease-[var(--ease-out-soft)] motion-reduce:transition-none`;
  return (
    <span aria-hidden="true" className="grid place-items-center">
      <Off className={`${base} ${on ? "rotate-90 scale-50 opacity-0" : "rotate-0 scale-100 opacity-100"}`} />
      <On className={`${base} ${on ? "rotate-0 scale-100 opacity-100" : "-rotate-90 scale-50 opacity-0"}`} />
    </span>
  );
}
