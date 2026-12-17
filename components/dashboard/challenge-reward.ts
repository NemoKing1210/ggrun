import type { EventReward } from "@/lib/engine/iee/events";
import type { Dictionary } from "@/lib/i18n/dictionaries";
import { format } from "@/lib/i18n/format";

/** Present exactly the same reward in the offer and the assigned challenge. */
export function challengeReward(
  reward: EventReward,
  labels: Dictionary["iee"]["events"],
  itemNames: Record<string, string>,
  effectNames: Record<string, string>,
  earnsStop = false,
) {
  const parts: string[] = [];
  if (reward.points) parts.push(format(labels.rewardPoints, { count: reward.points }));
  if (reward.itemKey) parts.push(itemNames[reward.itemKey] ?? reward.itemKey);
  if (reward.effectKey) parts.push(effectNames[reward.effectKey] ?? reward.effectKey);
  if (earnsStop) parts.push(labels.rewardStop);
  return parts.length > 0 ? parts.join(" · ") : labels.noReward;
}
