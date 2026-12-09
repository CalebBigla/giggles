/**
 * Light / dark theme. The choice is per device (localStorage); "system" follows
 * the operating system. The `dark` class on <html> switches every colour token
 * in styles.css. THEME_BOOT_SCRIPT applies it before the first paint, so a dark
 * page never flashes white.
 */
import { useEffect, useSyncExternalStore } from "react";
import { MIGRATE_STORAGE_SNIPPET, STORAGE_KEYS } from "@/lib/storage-keys";

export type ThemeChoice = "light" | "dark" | "system";

const KEY = STORAGE_KEYS.theme;
const listeners = new Set<() => void>();

function read(): ThemeChoice {
  try {
    const v = window.localStorage.getItem(KEY);
    return v === "light" || v === "dark" ? v : "system";
  } catch {
    return "system";
  }
}

const systemDark = () => window.matchMedia("(prefers-color-scheme: dark)").matches;

/**
 * Phone browser bar colour (<meta name="theme-color">): the page background of each
 * mode, --background in styles.css. A meta tag needs a literal colour, not a token.
 */
export const BROWSER_BAR = { light: "#FFFFFF", dark: "#141414" } as const;

/** Put the resolved theme on <html>. */
function apply(choice: ThemeChoice) {
  const dark = choice === "dark" || (choice === "system" && systemDark());
  const root = document.documentElement;
  root.classList.toggle("dark", dark);
  root.style.colorScheme = dark ? "dark" : "light";
  document
    .querySelector('meta[name="theme-color"]')
    ?.setAttribute("content", dark ? BROWSER_BAR.dark : BROWSER_BAR.light);
}

export function setTheme(choice: ThemeChoice) {
  try {
    if (choice === "system") window.localStorage.removeItem(KEY);
    else window.localStorage.setItem(KEY, choice);
  } catch {
    // Not remembered (private mode); still applied for this visit.
  }
  apply(choice);
  listeners.forEach((l) => l());
}

const subscribe = (l: () => void) => {
  listeners.add(l);
  return () => listeners.delete(l);
};

// Snapshot = choice + what is showing, so following the OS also re-renders.
const snapshot = () =>
  `${read()}:${document.documentElement.classList.contains("dark") ? "dark" : "light"}`;

/** The current choice, and whether dark is showing. Re-renders on change. */
export function useTheme() {
  const [choice, shown] = useSyncExternalStore(subscribe, snapshot, () => "system:light").split(
    ":",
  ) as [ThemeChoice, string];
  useEffect(() => {
    if (choice !== "system") return;
    // Follow the OS while on "system".
    const mq = window.matchMedia("(prefers-color-scheme: dark)");
    const onChange = () => {
      apply("system");
      listeners.forEach((l) => l());
    };
    mq.addEventListener("change", onChange);
    return () => mq.removeEventListener("change", onChange);
  }, [choice]);
  return { choice, isDark: shown === "dark", setTheme };
}

/** Inline in <head>: moves settings saved under old key names, then applies the saved theme before the page paints. */
export const THEME_BOOT_SCRIPT = `(function(){${MIGRATE_STORAGE_SNIPPET}try{var v=localStorage.getItem("${KEY}");var d=v==="dark"||(v!=="light"&&matchMedia("(prefers-color-scheme: dark)").matches);var r=document.documentElement;if(d)r.classList.add("dark");r.style.colorScheme=d?"dark":"light";var m=document.querySelector('meta[name="theme-color"]');if(m)m.setAttribute("content",d?"${BROWSER_BAR.dark}":"${BROWSER_BAR.light}");}catch(e){}})();`;

type ViewTransitionDoc = Document & { startViewTransition?: (update: () => void) => { ready: Promise<void> } };

/**
 * Switch theme with the new one opening as a circle from `at` (the toggle), where
 * the browser supports view transitions; otherwise (or with reduced motion) it
 * switches at once, exactly like setTheme.
 */
export function setThemeAnimated(choice: ThemeChoice, at?: { x: number; y: number }) {
  const doc = document as ViewTransitionDoc;
  const willBeDark = choice === "dark" || (choice === "system" && systemDark());
  const isDarkNow = document.documentElement.classList.contains("dark");
  const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  if (!doc.startViewTransition || reduced || willBeDark === isDarkNow) {
    setTheme(choice);
    return;
  }
  const x = at?.x ?? window.innerWidth - 48;
  const y = at?.y ?? 32;
  const radius = Math.hypot(Math.max(x, window.innerWidth - x), Math.max(y, window.innerHeight - y));
  const transition = doc.startViewTransition(() => setTheme(choice));
  void transition.ready
    .then(() =>
      document.documentElement.animate(
        { clipPath: [`circle(0px at ${x}px ${y}px)`, `circle(${radius}px at ${x}px ${y}px)`] },
        { duration: 520, easing: "cubic-bezier(0.2, 0.8, 0.2, 1)", pseudoElement: "::view-transition-new(root)" },
      ),
    )
    .catch(() => undefined);
}
