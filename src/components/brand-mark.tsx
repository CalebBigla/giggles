/** The Giggles "G" mark used on the sign-in and onboarding pages. */
export function BrandMark({ className = "" }: { className?: string }) {
  return (
    <span
      className={`grid shrink-0 place-items-center rounded-xl bg-primary text-primary-foreground shadow-sm ring-2 ring-destructive/70 ring-offset-2 ring-offset-sidebar ${className}`}
    >
      <span
        className="font-[family-name:var(--font-display)] text-lg font-bold leading-none"
        aria-hidden="true"
      >
        G
      </span>
    </span>
  );
}
