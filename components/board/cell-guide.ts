import { getCellEffect } from "@/lib/engine/board/cell-effects/registry";
import { normalizePosition } from "@/lib/engine/board/movement";
import type { SeasonConfig } from "@/lib/engine/types";
import type { AdventureCell } from "./adventure/layout";

export type InspectableCell = AdventureCell & { config?: unknown };

export function cellGuideSettings(config: SeasonConfig) {
  const { size, loop, perCellGenre } = config.board;
  return { size, loop, perCellGenre, wheels: config.iee.enabled, challenges: config.iee.enabled && config.iee.events.length > 0 };
}

export type CellGuideSettings = ReturnType<typeof cellGuideSettings>;

export function cellRule(cell: InspectableCell, settings?: CellGuideSettings) {
  const cfg = (cell.config ?? {}) as Record<string, unknown>;
  const key = typeof cfg.effectKey === "string" ? cfg.effectKey : cell.cellType;
  const numeric = key === "penalty" || key === "bonus"
    ? getCellEffect(key)({ cell: { ...cell, config: cfg }, landingPosition: cell.position, balancePoints: 0 })
    : null;
  const target = key === "teleport" && typeof cfg.target === "number"
    ? (settings ? normalizePosition(cfg.target, settings) : cfg.target) : undefined;
  return { cfg, key, target, points: typeof cfg.amount === "number" ? numeric?.balanceDelta : undefined, steps: numeric?.steps };
}
