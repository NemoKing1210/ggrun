import { applyCellEffect } from "@/lib/engine/board/cell-effects";
import { normalizePosition } from "@/lib/engine/board/movement";
import { canStopAt } from "@/lib/engine/board/tactical-stops";
import { findBypass, type Bypass } from "@/lib/engine/board/bypass";
import type { SeasonConfig } from "@/lib/engine/types";
import { cellRule, type CellGuideSettings, type InspectableCell } from "../cell-guide";

/** Only the public movement settings needed by the field cross the server boundary. */
export type PassRules = Pick<SeasonConfig["dice"], "passDiceCount" | "sides">
  & Pick<SeasonConfig["points"], "bonusAddsToRollOnPass">
  & { stopAvailable?: boolean; bypasses?: boolean };

export function passRules({ dice, points, board }: SeasonConfig, stopAvailable = false): PassRules {
  return {
    passDiceCount: dice.passDiceCount,
    sides: dice.sides,
    bonusAddsToRollOnPass: points.bonusAddsToRollOnPass,
    ...(stopAvailable ? { stopAvailable } : {}),
    ...(board.bypasses && !board.loop ? { bypasses: true } : {}),
  };
}

interface RouteInput {
  cells: readonly InspectableCell[];
  settings: Pick<CellGuideSettings, "size" | "loop">;
  origin: number;
  target?: number | null;
  rules?: PassRules;
  balancePoints?: number;
}

export interface RoutePlan {
  /** Forward distance along numbered cells. A target behind a runner on a straight board has no forward path. */
  distance: number | null;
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
  bonus: number;
}

/**
 * The line on the map is a ruler. A single pass may end elsewhere, including
 * behind the player after a teleport. Enumerate totals without rolling dice.
 * The server still resolves player effects, reactions and objects on the path.
 */
export function planRoute({ cells, settings, origin, target, rules, balancePoints = 0 }: RouteInput): RoutePlan {
  const { size, loop } = settings;
  const landings = new Map<number, number[]>();
  const via = new Map<number, number>();
  const plan: RoutePlan = { distance: null, path: [], risks: [], landings, via, sums: [], bonus: 0 };
  const valid = (pos: number) => Number.isInteger(pos) && pos >= 0 && pos < size;
  if (!Number.isSafeInteger(size) || !valid(origin) || cells.length === 0) return plan;

  const byPosition = new Map(cells.map((cell) => [cell.position, cell]));
  if (target != null && valid(target) && (loop || target >= origin)) {
    plan.distance = normalizePosition(target - origin, settings);
    for (let step = 1; step <= plan.distance; step++) {
      const position = normalizePosition(origin + step, settings);
      plan.path.push(position);
      const cell = byPosition.get(position);
      if (!cell) continue;
      const { key, target: portal } = cellRule(cell);
      if (cell.cellType === "penalty" || key === "penalty" ||
          (portal !== undefined && normalizePosition(portal, settings) < position)) {
        plan.risks.push(position);
      }
    }
  }

  if (!rules) return plan;
  const { passDiceCount: count, sides, bonusAddsToRollOnPass } = rules;
  const max = count * sides;
  // The wizard allows up to 5d20. Avoid blocking the UI on unbounded legacy settings.
  if (!Number.isInteger(count) || count < 0 || !Number.isInteger(sides) || sides < 2 ||
      !Number.isSafeInteger(max) || max - count > 10_000) return plan;

  plan.bonus = bonusAddsToRollOnPass && balancePoints > 0 ? balancePoints : 0;
  if (rules.bypasses) {
    plan.bypass = findBypass({ size, loop, bypasses: true }, rules, origin, balancePoints, (n) => byPosition.get(n));
  }
  function landing(position: number) {
    const cell = byPosition.get(position);
    // The engine applies only the first landing, even if it sends us onto another special cell.
    return cell
      ? normalizePosition(applyCellEffect({
          ...cell, config: (cell.config ?? {}) as Record<string, unknown>,
        }, position, 0).position, settings)
      : position;
  }
  for (let total = count; total <= max; total++) {
    const position = normalizePosition(origin + total + plan.bonus, settings);
    via.set(total, position);
    const end = landing(position);
    const totals = landings.get(end);
    if (totals) totals.push(total);
    else landings.set(end, [total]);
  }
  if (target != null) plan.sums = landings.get(target) ?? [];
  if (rules.stopAvailable && !loop && canStopAt(target, origin, size - 1)) {
    const marker = byPosition.get(target);
    const sums = [...via].filter(([, position]) => position > target).map(([total]) => total);
    if (marker && marker.cellType !== "finish" && sums.length) plan.stop = { sums, end: landing(target) };
  }
  return plan;
}
