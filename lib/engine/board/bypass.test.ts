import { describe, expect, it } from "vitest";
import { findBypass } from "./bypass";

const board = { size: 24, loop: false, bypasses: true };
const rules = { sides: 6, passDiceCount: 1, bonusAddsToRollOnPass: true };
const cells = (n: number) => ({ position: n, cellType: n === 2 ? "bonus" : n === 4 ? "penalty" : "normal" });

describe("a choice of routes for one pass", () => {
  it("shows a real trade when both cells are in reach, accounting for balance and dice count", () => {
    expect(findBypass(board, rules, 0, 1, cells)).toEqual({ key: "2:4", bonus: 2, penalty: 4, bonusSum: 1, penaltySum: 3 });
    expect(findBypass(board, rules, 0, 2, cells)).toBeUndefined();
    expect(findBypass(board, { ...rules, passDiceCount: 2 }, 1, 0, cells)).toBeUndefined();
    expect(findBypass(board, { ...rules, sides: 3 }, 0, 0, cells)).toBeUndefined();
    expect(findBypass(board, { ...rules, bonusAddsToRollOnPass: false }, 0, 3, cells)?.key).toBe("2:4");
    expect(findBypass(board, rules, 2, 0, cells)).toBeUndefined();
  });

  it("keeps the finish, sector boundaries, custom effects and gaps off the alternate path", () => {
    expect(findBypass({ ...board, loop: true }, rules, 0, 0, cells)).toBeUndefined();
    expect(findBypass({ ...board, bypasses: false }, rules, 0, 0, cells)).toBeUndefined();
    expect(findBypass({ ...board, size: 5 }, rules, 0, 0, cells)).toBeUndefined();
    for (const cellType of ["event", "custom", "teleport"]) {
      expect(findBypass(board, rules, 0, 0, (n) => n === 3 ? { position: n, cellType } : cells(n))).toBeUndefined();
    }
    expect(findBypass(board, rules, 0, 0, (n) => n === 3 ? null : cells(n))).toBeUndefined();
    expect(findBypass(board, rules, 0, 0, (n) => n === 4
      ? { ...cells(n), config: { effectKey: "teleport" } } : cells(n))).toBeUndefined();
    expect(findBypass(board, rules, 3, 0, (n) => ({ ...cells(n - 3), position: n }))).toBeUndefined();
  });

  it("pairs the nearest consecutive opposite signs in either order in later sectors", () => {
    const lane = findBypass(board, rules, 6, 0, (n) => ({ position: n, cellType: n < 9 ? "penalty" : "bonus" }));
    expect(lane).toMatchObject({ key: "9:8", penaltySum: 2, bonusSum: 3 });
  });
});
