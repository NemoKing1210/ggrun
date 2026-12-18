import type { SeasonConfig } from "../types/season";

/** The stake is measured in route steps and never changes the faces shown on the dice. */
export const DIFFICULTY_STEPS = 3;

export function difficultyChallengeEnabled(config: SeasonConfig): boolean {
  return !!(config.iee.enabled && config.iee.milestones && config.iee.routeChapters && !config.board.loop);
}
