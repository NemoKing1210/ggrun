import { DIFFICULTY_STEPS } from "@/lib/engine/board/difficulty-challenge";
import { applyCellEffect } from "@/lib/engine/board/cell-effects";
import { normalizePosition } from "@/lib/engine/board/movement";
import { canStopAt } from "@/lib/engine/board/tactical-stops";
import { findBypass, type Bypass } from "@/lib/engine/board/bypass";
import { forkKey, forkWalk, landingDestination, nextFork, type Fork } from "@/lib/engine/board/forks";
import type { SeasonConfig } from "@/lib/engine/types";
import { cellRule, type CellGuideSettings, type InspectableCell } from "../cell-guide";

/** Only the public movement settings needed by the field cross the server boundary. */
export type PassRules = Pick<SeasonConfig["dice"], "passDiceCount" | "sides">
  & Pick<SeasonConfig["points"], "bonusAddsToRollOnPass">
  & { maxDifficulty?: boolean; stopAvailable?: boolean; bypasses?: boolean; crossroads?: boolean };

export function passRules({ dice, points, board }: SeasonConfig, stopAvailable = false, maxDifficulty = false): PassRules {
  return {
    passDiceCount: dice.passDiceCount,
    sides: dice.sides,
    bonusAddsToRollOnPass: points.bonusAddsToRollOnPass,
    ...(maxDifficulty ? { maxDifficulty: true } : {}),
    ...(stopAvailable ? { stopAvailable } : {}),
    ...(board.crossroads && !board.loop ? { crossroads: true } : {}),
    ...(board.bypasses && !board.crossroads && !board.loop ? { bypasses: true } : {}),
  };
}

interface RouteInput {
  cells: readonly InspectableCell[];
  settings: Pick<CellGuideSettings, "size" | "loop">;
  origin: number;
  target?: number | null;
  rules?: PassRules;
  balancePoints?: number;
  /** Preview the short lane at this junction. A new origin can invalidate it. */
  choice?: string;
}

export interface RoutePlan {
  /** Steps on the selected path. A target behind the runner or on the other lane has no forward path. */
  distance: number | null;
  offRoute?: boolean;
  /** Ordered positions after the origin up to and including the target. */
  path: number[];
  /** Penalties and backward portals along the path. Only landing on one activates its rule. */
  risks: number[];
  /** End position after the landing rule, grouped by the dice totals that reach it. */
  landings: Map<number, number[]>;
  /** Dice total to first landing, before a teleport or a step adjustment. */
  via: Map<number, number>;
  /** Possible dice totals that finish this pass on the target, before adding points. */
  sums: number[];
  /** Only throws that would actually spend a stop, with the marked cell's effect applied. */
  stop?: { sums: number[]; end: number };
  bypass?: Bypass;
  fork?: Fork;
  bonus: number;
}

function diceRange(rules?: PassRules) {
  if (!rules) return;
  const { passDiceCount: count, sides } = rules;
  const max = count * sides;
  // The wizard allows up to 5d20. Avoid blocking the UI on unbounded legacy settings.
  if (!Number.isInteger(count) || count < 0 || !Number.isInteger(sides) || sides < 2 ||
      !Number.isSafeInteger(max) || max - count > 10_000) return;
  return { count, max };
}

/**
 * The line on the map is a ruler. A single pass may end elsewhere, including
 * behind the player after a teleport. Enumerate totals without rolling dice.
 * The server still resolves player effects, reactions and objects on the path.
 */
export function planRoute({ cells, settings, origin, target, rules, balancePoints = 0, choice }: RouteInput): RoutePlan {
  const { size, loop } = settings;
  const landings = new Map<number, number[]>();
  const via = new Map<number, number>();
  const plan: RoutePlan = { distance: null, path: [], risks: [], landings, via, sums: [], bonus: 0 };
  const valid = (pos: number) => Number.isInteger(pos) && pos >= 0 && pos < size;
  if (!Number.isSafeInteger(size) || !valid(origin) || cells.length === 0) return plan;

  const byPosition = new Map(cells.map((cell) => [cell.position, cell]));
  const board = { size, loop, crossroads: rules?.crossroads && !loop };
  const dice = diceRange(rules);
  if (dice && rules) {
    plan.bonus = rules.bonusAddsToRollOnPass && balancePoints > 0 ? balancePoints : 0;
    if (rules.maxDifficulty) plan.bonus += DIFFICULTY_STEPS;
    if (board.crossroads) plan.fork = nextFork(board, origin, dice.max + plan.bonus);
    else if (rules.bypasses) {
      plan.bypass = findBypass({ size, loop, bypasses: true }, rules, origin, balancePoints, (n) => byPosition.get(n));
    }
  }
  const selected = plan.fork && forkKey(plan.fork) === choice ? choice : undefined;
  const route = board.crossroads ? forkWalk(board, origin, size, selected) : undefined;
  if (target != null && valid(target) && (loop || target >= origin)) {
    if (route) {
      const end = route.indexOf(target);
      if (end < 0 && target !== origin) plan.offRoute = true;
      else plan.path = route.slice(0, end + 1);
    } else {
      const distance = normalizePosition(target - origin, settings);
      for (let step = 1; step <= distance; step++) plan.path.push(normalizePosition(origin + step, settings));
    }
    if (!plan.offRoute) plan.distance = plan.path.length;
    for (const position of plan.path) {
      const cell = byPosition.get(position);
      if (!cell) continue;
      const { key, target: portal } = cellRule(cell);
      if (cell.cellType === "penalty" || key === "penalty" ||
          (portal !== undefined && normalizePosition(portal, settings) < position)) {
        plan.risks.push(position);
      }
    }
  }

  if (!dice || !rules) return plan;

  function landing(position: number) {
    const cell = byPosition.get(position);
    if (!cell) return position;
    // The engine applies only the first landing, even if it sends us onto another special cell.
    const config = (cell.config ?? {}) as Record<string, unknown>;
    const effect = applyCellEffect({ ...cell, config }, position, 0);
    const key = typeof config.effectKey === "string" ? config.effectKey : cell.cellType;
    return landingDestination(board, position, effect.position, key);
  }
  for (let total = dice.count; total <= dice.max; total++) {
    const steps = total + plan.bonus;
    const position = route
      ? route[Math.min(steps, route.length) - 1] ?? origin
      : normalizePosition(origin + steps, settings);
    via.set(total, position);
    const end = landing(position);
    const totals = landings.get(end);
    if (totals) totals.push(total);
    else landings.set(end, [total]);
  }
  if (target != null) plan.sums = landings.get(target) ?? [];
  if (rules.stopAvailable && !selected && !plan.offRoute && !loop && canStopAt(target, origin, size - 1)) {
    const marker = byPosition.get(target);
    const sums = [...via].filter(([, position]) => position > target).map(([total]) => total);
    if (marker && marker.cellType !== "finish" && sums.length) plan.stop = { sums, end: landing(target) };
  }
  return plan;
}
