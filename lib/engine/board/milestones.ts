import { resolveBoardTheme } from "../config/board-theme";
import type { BiomeSlot, BoardTheme } from "../types/board";
import type { ChallengeTrack } from "../types/iee";
import type { SeasonConfig } from "../types/season";
import { routeSections } from "./route";

export type RouteChapter = { position: number; slot: BiomeSlot; track: ChallengeTrack; theme: BoardTheme };

// Both settings share the same four slots. Changes of artwork alone never change the offer.
const TRACKS: Record<BiomeSlot, ChallengeTrack> = {
  0: "discovery", 1: "mastery", 2: "discovery", 3: "community",
};

/** Multiple illustrated sectors can show one region. Only its entrance starts a chapter. */
function entrances({ board }: SeasonConfig) {
  if (board.loop || board.size < 8) return [];
  return routeSections(board.size, board.route)
    .filter(({ slot, start }, i, sections) => i > 0 && start < board.size - 1 && sections[i - 1].slot !== slot)
    .map(({ slot, start }) => ({ position: start, slot }));
}

export function routeChapters(config: SeasonConfig): RouteChapter[] {
  const { enabled, milestones, routeChapters } = config.iee;
  if (!enabled || !milestones || !routeChapters) return [];
  const theme = resolveBoardTheme(config);
  return entrances(config).map(({ position, slot }) => ({ position, slot, track: TRACKS[slot], theme }));
}

/** Once launched, a saved crossing must still refer to the same region after any settings edit. */
export function chapterLayoutChanged(before: SeasonConfig, after: SeasonConfig): boolean {
  if (!!before.iee.routeChapters !== !!after.iee.routeChapters) return true;
  if (!before.iee.routeChapters) return false;
  const a = entrances(before);
  const b = entrances(after);
  return a.length !== b.length || a.some(({ position, slot }, i) => position !== b[i].position || slot !== b[i].slot);
}

/** Milestones are stops on a linear route. The finish is a separate goal. */
export function milestonePositions(config: SeasonConfig): number[] {
  if (!config.iee.enabled || !config.iee.milestones || config.board.loop) return [];
  if (config.iee.routeChapters) return entrances(config).map(({ position }) => position);
  return [6, 12, 18].filter((position) => position < config.board.size - 1);
}

/** Count forward progress after all landing effects, including teleports. */
export function crossedMilestones(config: SeasonConfig, from: number, to: number): number[] {
  return milestonePositions(config).filter((position) => from < position && position <= to);
}
