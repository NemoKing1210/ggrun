import { describe, expect, it } from "vitest";

import { DEFAULT_SEASON_CONFIG } from "../config/defaults";
import { canReachOnMain, forkForPlayer } from "./fork-choice";

const board = { ...DEFAULT_SEASON_CONFIG.board, size: 120, crossroads: true };
const config = { ...DEFAULT_SEASON_CONFIG, board };

describe("offering a fork", () => {
  it("counts dice and positive balance only if the bonus can carry the pass past the junction", () => {
    const player = { position: 11, balancePoints: 1 };
    expect(forkForPlayer(config, player)).toEqual({ start: 17, mainEnd: 21, end: 24 });
    expect(forkForPlayer(config, { ...player, balancePoints: 0 })).toBeUndefined();
    expect(forkForPlayer({
      ...config, points: { ...config.points, bonusAddsToRollOnPass: false },
    }, player)).toBeUndefined();
    expect(forkForPlayer(config, { position: 12, balancePoints: -5 })?.start).toBe(17);
  });

  it("counts only the cells walked when the current main lane skips the short road", () => {
    const player = { position: 6, balancePoints: 0 };
    expect(forkForPlayer({ ...config, dice: { ...config.dice, sides: 10 } }, player)?.start).toBe(17);
    expect(forkForPlayer({ ...config, dice: { ...config.dice, passDiceCount: 2 } }, player)?.start).toBe(17);
    expect(forkForPlayer(config, player)).toBeUndefined();
  });

  it("leaves loop, legacy and final stretches alone", () => {
    const player = { position: 2, balancePoints: 0 };
    expect(forkForPlayer(DEFAULT_SEASON_CONFIG, player)).toBeUndefined();
    expect(forkForPlayer({ ...config, board: { ...board, loop: true } }, player)).toBeUndefined();
    expect(forkForPlayer(config, { ...player, position: 110 })).toBeUndefined();
  });
});

describe("tactical stops without a new route choice", () => {
  it("follows the main lane or finishes a short road already taken", () => {
    for (const target of [3, 6, 9]) expect(canReachOnMain(board, 2, target)).toBe(true);
    for (const target of [7, 8, 22]) expect(canReachOnMain(board, 2, target)).toBe(false);
    expect(canReachOnMain(board, 7, 8)).toBe(true);
    expect(canReachOnMain(board, 7, 22)).toBe(false);
    expect(canReachOnMain(DEFAULT_SEASON_CONFIG.board, 2, 7)).toBe(true);
  });

  it("rejects a marker behind, off the board, or on a loop", () => {
    for (const target of [1, 2, 2.5, 120]) expect(canReachOnMain(board, 2, target)).toBe(false);
    expect(canReachOnMain({ ...board, loop: true }, 2, 3)).toBe(false);
  });
});
