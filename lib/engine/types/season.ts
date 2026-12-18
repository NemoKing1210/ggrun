import type { GamePoolConfig } from "./game-pool";
import type { IeeConfig } from "./iee";

/** Season configuration, stored as JSONB `seasons.config`. */
export interface SeasonConfig {
  dice: {
    sides: number;
    passDiceCount: number;
    dropDiceCount: number;
    dropStreakMultiplier: boolean;
  };
  points: {
    startingBalance: number;
    bonusAddsToRollOnPass: boolean;
    resetBalanceAfterUse: boolean;
  };
  board: {
    visualTheme: import("./board").BoardVisualTheme;
    /** Absent on seasons that use the original six-stop sector allocation. */
    route?: import("./board").BoardRoute;
    size: number;
    loop: boolean;
    bypasses?: boolean;
    /** Two distinct numbered roads with a shared entrance and exit. */
    crossroads?: boolean;
    bonusCount: number;
    penaltyCount: number;
    teleportCount: number;
    eventCount: number;
    distribution: import("./board").BoardDistribution;
    regenerateOnSave: boolean;
    perCellGenre: boolean;
  };
  rerolls: { allowed: boolean; limitPerGame: number; requireApproval: boolean; technicalReplacements?: boolean };
  moderation: { completionRequireApproval: boolean };
  gamePool: GamePoolConfig;
  rules: { mode: "auto" | "manual" };
  /** Items / Effects / Events pool and tuning — see types/iee.ts. */
  iee: IeeConfig;
}

export type RollOutcome = "passed" | "dropped" | "rerolled";
