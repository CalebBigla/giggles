import type { CustomerChannel } from "@/lib/rpc";

export const channelLabel: Record<CustomerChannel | "walk_in", string> = {
  modern_trade: "Modern trade",
  general_trade: "General trade",
  walk_in: "Walk-in",
};

export function ChannelBadge({ channel }: { channel: CustomerChannel }) {
  return <span className={`status ${channel === "modern_trade" ? "status-violet" : "status-success"}`}>{channelLabel[channel]}</span>;
}
