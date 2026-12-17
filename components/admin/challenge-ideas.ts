import type { ChallengeTrack } from "@/lib/engine/types";

/** Suggested drafts only. The catalog and the season keep the host's final choices. */
export const CHALLENGE_IDEAS = [
  { key: "gg_first_move", track: "discovery", item: "genre_pick" },
  { key: "gg_read_the_signs", track: "discovery", item: "treasure_map" },
  { key: "gg_plan_b", track: "mastery", item: "second_chance" },
  { key: "gg_clean_run", track: "mastery", item: "lucky_coin" },
  { key: "gg_rookie_tip", track: "community", item: "spare_die" },
  { key: "gg_game_pitch", track: "community", item: "genre_veto" },
] as const satisfies readonly { key: string; track: ChallengeTrack; item: string }[];

export function availableIdeaKey(key: string, templates: readonly { key: string }[]) {
  const taken = new Set(templates.map((template) => template.key));
  if (!taken.has(key)) return key;
  let suffix = 2;
  while (taken.has(`${key}_${suffix}`)) suffix++;
  return `${key}_${suffix}`;
}

/** A host can opt into this suggestion even for a numbered copy. */
export function suggestedChallengeTrack(key: string): ChallengeTrack | undefined {
  const base = key.replace(/_\d+$/, "");
  return CHALLENGE_IDEAS.find((idea) => idea.key === base)?.track;
}
