import { useCountUp } from "@/hooks/use-motion";

const NUMBER = /\d[\d,]*(\.\d+)?/;

/**
 * Shows an already formatted figure ("₦30,591,300", "29", "45.2%", "₦270.1m")
 * counting up to its value, keeping the prefix, suffix, decimals and thousands
 * separators. Screen readers get the final figure only.
 */
export function CountUp({ text }: { text: string }) {
  const match = NUMBER.exec(text);
  const target = match ? Number(match[0].replace(/,/g, "")) : NaN;
  const value = useCountUp(Number.isFinite(target) ? target : 0);
  if (!match || !Number.isFinite(target)) return <>{text}</>;
  const decimals = match[1] ? match[1].length - 1 : 0;
  const shown = value.toLocaleString("en-US", {
    minimumFractionDigits: decimals,
    maximumFractionDigits: decimals,
    useGrouping: match[0].includes(",") || target >= 10_000,
  });
  return (
    <>
      <span className="sr-only">{text}</span>
      <span aria-hidden="true">{text.slice(0, match.index) + shown + text.slice(match.index + match[0].length)}</span>
    </>
  );
}
