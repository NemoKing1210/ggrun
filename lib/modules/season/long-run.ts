import { routeFromTemplate } from "@/lib/engine/board/route";

/** Creation overrides for the four-biome expedition. Saved seasons keep their own layout. */
export const LONG_RUN_PRESET = {
  board: {
    size: 120,
    loop: false,
    visualTheme: "expedition",
    route: routeFromTemplate("trail"),
    bonusCount: 24,
    penaltyCount: 16,
    eventCount: 0,
    teleportCount: 0,
    distribution: "even",
    bypasses: false,
    crossroads: true,
  },
  dice: { sides: 6, passDiceCount: 1, dropDiceCount: 1, dropStreakMultiplier: false },
  points: { bonusAddsToRollOnPass: true },
} as const;
