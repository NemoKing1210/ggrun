import type { SeasonConfig } from "../types/season";
import { DIFFICULTY_STEPS } from "./difficulty-challenge";
import { forkWalk, nextFork, type Fork } from "./forks";

/** Offer only a junction a base pass can actually leave. The server still rolls the dice. */
export function forkForPlayer(
  config: SeasonConfig, player: { position: number; balancePoints: number }, maxDifficulty = false,
): Fork | undefined {
  const bonus = config.points.bonusAddsToRollOnPass ? Math.max(0, player.balancePoints) : 0;
  return nextFork(config.board, player.position, config.dice.passDiceCount * config.dice.sides + bonus + (maxDifficulty ? DIFFICULTY_STEPS : 0));
}

/** Spending a stop precludes a new lane choice. Respect a lane the player already entered. */
export function canReachOnMain(
  board: Pick<SeasonConfig["board"], "size" | "loop" | "crossroads">, from: number, target: number,
): boolean {
  if (!Number.isInteger(target) || target <= from || target >= board.size || board.loop) return false;
  return !board.crossroads || forkWalk(board, from, board.size).includes(target);
}
