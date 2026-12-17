/** Creation overrides only. The season schema supplies the remaining defaults. */
export const SHORT_RUN_PRESET = {
  board: {
    size: 24,
    loop: false,
    bonusCount: 4,
    penaltyCount: 2,
    teleportCount: 0,
    eventCount: 0,
  },
  dice: { sides: 6, passDiceCount: 1, dropDiceCount: 1, dropStreakMultiplier: false },
  points: { bonusAddsToRollOnPass: false },
} as const;
