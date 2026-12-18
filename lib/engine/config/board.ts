import { z } from "zod";
import { DEFAULT_SEASON_CONFIG } from "./defaults";
import { int } from "./helpers";
import { BOARD_VISUAL_THEMES } from "../types/board";
import { BIOME_SLOTS, ROUTE_TEMPLATES } from "../board/route";

const BoardRouteSchema = z.object({
  template: z.enum(ROUTE_TEMPLATES),
  stopsPerSector: int(3).max(6),
  biomes: z.array(z.object({ slot: z.literal(BIOME_SLOTS), weight: int(1).max(5) })).min(1).max(4)
    .refine((biomes) => new Set(biomes.map(({ slot }) => slot)).size === biomes.length, "Each biome must appear once"),
});

export const BoardConfigSchema = z.object({
  visualTheme: z.enum(BOARD_VISUAL_THEMES).default("auto"),
  route: BoardRouteSchema.optional(),
  size: int(1).max(200).default(DEFAULT_SEASON_CONFIG.board.size),
  loop: z.boolean().default(DEFAULT_SEASON_CONFIG.board.loop),
  bypasses: z.boolean().optional(),
  crossroads: z.boolean().optional(),
  bonusCount: int(0).max(100).default(DEFAULT_SEASON_CONFIG.board.bonusCount),
  penaltyCount: int(0).max(100).default(DEFAULT_SEASON_CONFIG.board.penaltyCount),
  teleportCount: int(0).max(100).default(DEFAULT_SEASON_CONFIG.board.teleportCount),
  eventCount: int(0).max(100).default(DEFAULT_SEASON_CONFIG.board.eventCount),
  distribution: z.enum(["random", "even", "clustered", "manual"]).default(DEFAULT_SEASON_CONFIG.board.distribution),
  regenerateOnSave: z.boolean().default(DEFAULT_SEASON_CONFIG.board.regenerateOnSave),
  perCellGenre: z.boolean().default(DEFAULT_SEASON_CONFIG.board.perCellGenre),
});
