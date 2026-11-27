/** Board generation strategy for special cells. */
export type BoardDistribution = "random" | "even" | "clustered" | "manual";

export const BOARD_VISUAL_THEMES = ["auto", "expedition", "fantasy"] as const;
export type BoardVisualTheme = (typeof BOARD_VISUAL_THEMES)[number];
export type BoardTheme = Exclude<BoardVisualTheme, "auto">;

export type BiomeSlot = 0 | 1 | 2 | 3;
export type RouteTemplate = "trail" | "highlands" | "waterways";

/** An illustrated route. Slots select the corresponding landscape in either world. */
export interface BoardRoute {
  template: RouteTemplate;
  stopsPerSector: number;
  biomes: { slot: BiomeSlot; weight: number }[];
}

/** Cell types for MVP (PLAN.md 6.2), extensible via cell `config` JSONB. */
export type CellType =
  | "start"
  | "finish"
  | "normal"
  | "penalty"
  | "bonus"
  | "event"
  | "teleport"
  | "custom";

/** Shape of a board cell as consumed by the engine (`cells` row projection). */
export interface CellLike {
  position: number;
  cellType: CellType;
  config: Record<string, unknown>;
  label?: string | null;
}

export interface CellEffectContext {
  cell: CellLike;
  landingPosition: number;
  balancePoints: number;
}

export interface CellEffectResult {
  position?: number;
  steps?: number;
  balanceDelta?: number;
  reason?: string;
  eventKey?: string;
}

/** A walk carries its signed distance so a complete lap keeps its direction and length. */
export interface JourneySegment {
  kind: "walk" | "teleport" | "push" | "relocate";
  from: number;
  to: number;
  steps: number;
}

/** A committed move projected for the participant or the public season board. */
export interface BoardJourney {
  id: string;
  seasonId: string;
  seasonPlayerId: string;
  from: number;
  to: number;
  outcome: "passed" | "dropped" | "relocated";
  dice: number[];
  segments: JourneySegment[];
  cellType: CellType | null;
  landing: "applied" | "absorbed" | "hidden" | "none";
  cancelled: boolean;
}
