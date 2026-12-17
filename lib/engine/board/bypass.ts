import type { SeasonConfig } from "../types/season";
import { getCellEffect } from "./cell-effects/registry";

type Cell = { position: number; cellType: string; config?: unknown };
type Board = Pick<SeasonConfig["board"], "size" | "loop" | "bypasses">;
type Rules = Pick<SeasonConfig["dice"], "sides" | "passDiceCount">
  & Pick<SeasonConfig["points"], "bonusAddsToRollOnPass">;

export interface Bypass {
  key: string;
  bonus: number;
  penalty: number;
  /** Base dice sums, before any status or reaction changes the throw. */
  bonusSum: number;
  penaltySum: number;
  /** Signed shifts on the main path, including any custom step amounts. */
  bonusSteps?: number;
  penaltySteps?: number;
}

const SECTOR_SIZE = 6;

/** The same reach limits apply to generated pairs, map previews and actual passes. */
function bypassRange(board: Board, rules: Rules, position: number, balancePoints: number) {
  if (!board.bypasses || board.loop || !Number.isInteger(position) || position < 0) return;
  const { passDiceCount: count, sides, bonusAddsToRollOnPass } = rules;
  const base = position + (bonusAddsToRollOnPass ? Math.max(0, balancePoints) : 0);
  const end = Math.min(board.size - 1, (Math.floor(position / SECTOR_SIZE) + 1) * SECTOR_SIZE);
  const first = base + count;
  const last = Math.min(end - 1, base + count * sides);
  if (first < last) return { base, first, last };
}

/**
 * Spread pairs across the course, starting with the first eligible sector.
 * Only the opening balance is known ahead of play. Later sectors use base dice.
 */
export function plannedBypassRanges({ board, dice, points }: SeasonConfig) {
  const ranges: { position: number; balance: number; first: number; last: number }[] = [];
  // The generator caps bonuses before penalties if the board is oversubscribed.
  const pairs = Math.min(board.bonusCount, board.penaltyCount, board.size - 2 - board.bonusCount);
  if (board.bypasses && !board.loop && board.distribution !== "manual" && pairs > 0) {
    for (let position = 0; position < board.size - 1; position += SECTOR_SIZE) {
      const balance = position === 0 ? points.startingBalance : 0;
      const range = bypassRange(board, { ...dice, ...points }, position, balance);
      if (range) ranges.push({ position, balance, first: range.first, last: range.last });
    }
  }
  const count = Math.max(0, Math.min(pairs, ranges.length));
  return Array.from({ length: count }, (_, i) => ranges[Math.floor(i * ranges.length / count)]!);
}

function stepShift(cell: Cell, cellType: "bonus" | "penalty") {
  const config = (cell.config ?? {}) as Record<string, unknown>;
  return getCellEffect(cellType)({
    cell: { position: cell.position, cellType, config }, landingPosition: cell.position, balancePoints: 0,
  }).steps;
}

/**
 * A lane forks before two ordinary special cells and rejoins after them.
 * Offer it only when both the risk and the reward are in range on this pass.
 * The pair is ordered by kind so a changed board cannot silently swap them.
 */
export function findBypass(
  board: Board, rules: Rules, position: number, balancePoints: number,
  cellAt: (position: number) => Cell | null | undefined,
): Bypass | undefined {
  const range = bypassRange(board, rules, position, balancePoints);
  if (!range) return;
  const { base, first, last } = range;
  let previous: Cell | undefined;
  for (let n = first; n <= last; n++) {
    const cell = cellAt(n);
    const effect = (cell?.config as { effectKey?: unknown } | null)?.effectKey;
    if (!cell || (typeof effect === "string" && effect !== cell.cellType)) {
      previous = undefined;
      continue;
    }
    if (cell.cellType === "normal") continue;
    if (cell.cellType !== "bonus" && cell.cellType !== "penalty") {
      previous = undefined;
      continue;
    }
    if (previous && previous.cellType !== cell.cellType) {
      const bonus = cell.cellType === "bonus" ? n : previous.position;
      const penalty = cell.cellType === "penalty" ? n : previous.position;
      const bonusSteps = stepShift(cell.cellType === "bonus" ? cell : previous, "bonus");
      const penaltySteps = stepShift(cell.cellType === "penalty" ? cell : previous, "penalty");
      return {
        key: `${bonus}:${penalty}`, bonus, penalty, bonusSum: bonus - base, penaltySum: penalty - base,
        ...(bonusSteps && { bonusSteps }), ...(penaltySteps && { penaltySteps }),
      };
    }
    previous = cell;
  }
}

export function bypassForPlayer(config: SeasonConfig, player: { position: number; balancePoints: number }, cells: readonly Cell[]) {
  return findBypass(config.board, { ...config.dice, ...config.points }, player.position, player.balancePoints,
    (n) => cells.find((cell) => cell.position === n));
}
