import { normalizePosition } from "@/lib/engine/board/movement";
import { milestonePositions } from "@/lib/engine/board/milestones";
import { findBypass } from "@/lib/engine/board/bypass";
import { expeditionKeys, expeditionLocations } from "@/lib/engine/board/expedition";
import type { SeasonConfig } from "@/lib/engine/types";

export type SeasonReadinessWarning =
  | { code: "eventsDisabled" | "noActiveEvents" | "noEventCells" | "singleTemplate" | "invalidMilestones" | "noChapters" | "noBypasses" }
  | { code: "smallMilestonePool"; available: number; required: number }
  | { code: "unavailableEvents"; keys: string[] }
  | { code: "missingOpener" }
  | { code: "noExpeditionRoute" }
  | { code: "smallExpeditionRoster"; count: number; target: number }
  | { code: "longPortals"; maxPass: number; portals: { from: number; to: number }[] };

/** Advisory checks against the actual layout, which the host may have edited after generation. */
export function seasonReadiness(
  config: SeasonConfig,
  cells: readonly { position: number; cellType: string; config: unknown }[],
  activeEventKeys: readonly string[],
  humanCount?: number,
): SeasonReadinessWarning[] {
  const warnings: SeasonReadinessWarning[] = [];
  const { iee, board, dice } = config;
  const hasEvents = cells.some((cell) => cell.cellType === "event");
  if (hasEvents && !iee.enabled) {
    warnings.push({ code: "eventsDisabled" });
  } else if (iee.enabled) {
    const active = new Set(activeEventKeys);
    const dedicated = expeditionKeys(config);
    const sites = expeditionLocations(config);
    const hasSite = sites.some(({ key }) => active.has(key));
    if (dedicated.length && !sites.length) warnings.push({ code: "noExpeditionRoute" });
    if (sites.length && humanCount !== undefined && humanCount < sites[0].target) {
      warnings.push({ code: "smallExpeditionRoster", count: humanCount, target: sites[0].target });
    }
    const pool = [...new Set(iee.events)];
    const missing = pool.filter((key) => !active.has(key));
    const available = pool.length - missing.length;
    const checkpoints = milestonePositions(config).length;
    const pinned = iee.challengeOnFirstRoll && iee.firstRollEvent;
    const skipOpener = !!pinned && (!pool.includes(pinned) || !active.has(pinned));
    if (skipOpener) warnings.push({ code: "missingOpener" });
    const required = checkpoints + Number(iee.challengeOnFirstRoll && !skipOpener);
    if (iee.milestones && !checkpoints) warnings.push({ code: iee.routeChapters ? "noChapters" : "invalidMilestones" });
    if (!available) {
      if (hasEvents || required || (!hasSite && (iee.lighthouse || iee.tacticalStops))) warnings.push({ code: "noActiveEvents" });
    } else {
      if (!hasEvents && !required && !iee.milestones) warnings.push({ code: "noEventCells" });
      if (checkpoints && available < required) {
        warnings.push({ code: "smallMilestonePool", available, required });
      } else if (hasEvents && iee.challengeOnFirstRoll && !skipOpener && available === 1) {
        warnings.push({ code: "singleTemplate" });
      }
    }
    const unavailable = [...(available ? missing : []), ...dedicated.filter((key) => !active.has(key))];
    if (unavailable.length) warnings.push({ code: "unavailableEvents", keys: unavailable });
  }

  // On a loop, adjacent cells can be a whole board apart by number.
  if (board.loop) return warnings;
  if (board.bypasses) {
    const byPosition = new Map(cells.map((cell) => [cell.position, cell]));
    const hasLane = cells.some(({ position }) =>
      findBypass(board, { ...dice, ...config.points }, position, 0, (n) => byPosition.get(n)));
    if (!hasLane) warnings.push({ code: "noBypasses" });
  }
  const maxPass = dice.passDiceCount * dice.sides;
  const portals: { from: number; to: number }[] = [];
  for (const cell of cells) {
    const cfg = (cell.config ?? {}) as Record<string, unknown>;
    const effect = typeof cfg.effectKey === "string" ? cfg.effectKey : cell.cellType;
    if (effect !== "teleport" || typeof cfg.target !== "number" || !Number.isInteger(cfg.target)) continue;
    const to = normalizePosition(cfg.target, board);
    if (Math.abs(to - cell.position) > maxPass) portals.push({ from: cell.position, to });
  }
  if (portals.length) warnings.push({ code: "longPortals", maxPass, portals });
  return warnings;
}
