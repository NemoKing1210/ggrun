import { describe, expect, it } from "vitest";

import { courseForks, forkKey, forkWalk, nextFork, stepsToCross } from "./forks";

const board = { size: 31, loop: false, crossroads: true };

describe("crossroads", () => {
  it("keeps both lanes between real junctions, before the finish", () => {
    expect(courseForks({ ...board, size: 10 })).toEqual([]);
    expect(courseForks({ ...board, size: 11 })).toEqual([{ start: 2, mainEnd: 6, end: 9 }]);
    expect(courseForks(board)).toEqual([
      { start: 2, mainEnd: 6, end: 9 },
      { start: 17, mainEnd: 21, end: 24 },
    ]);
    expect(courseForks({ ...board, size: 120 })).toHaveLength(8);
    expect(courseForks({ ...board, loop: true })).toEqual([]);
    expect(courseForks({ size: 80, loop: false })).toEqual([]);
  });

  it("offers a lane only when the player can enter it on this move", () => {
    expect(nextFork(board, 0, 2)).toBeUndefined();
    expect(nextFork(board, 0, 3)).toEqual({ start: 2, mainEnd: 6, end: 9 });
    expect(forkKey(nextFork(board, 2, 1)!)).toBe("fork:2");
    expect(nextFork(board, 3, 6)).toBeUndefined();
    expect(nextFork(board, 6, 9)).toBeUndefined();
    expect(nextFork(board, 6, 10)?.start).toBe(17);
    expect(nextFork(board, 7, 10)).toBeUndefined();
    expect(nextFork(board, 12, 6)?.start).toBe(17);
    expect(nextFork(board, 18, 30)).toBeUndefined();
    expect(nextFork(board, -1, 10)).toBeUndefined();
  });

  it("rejoins two steps earlier and never changes lanes midway", () => {
    expect(forkWalk(board, 0, 8)).toEqual([1, 2, 3, 4, 5, 6, 9, 10]);
    expect(forkWalk(board, 0, 6, "fork:2")).toEqual([1, 2, 7, 8, 9, 10]);
    expect(forkWalk(board, 4, 3, "fork:2")).toEqual([5, 6, 9]);
    expect(forkWalk(board, 7, 3)).toEqual([8, 9, 10]);
    expect(forkWalk(board, 8, -5)).toEqual([7, 2, 1, 0]);
    expect(forkWalk(board, 10, -8, "fork:2")).toEqual([9, 6, 5, 4, 3, 2, 1, 0]);
  });

  it("applies a single choice to the first fork and discards a stale or future key", () => {
    const main = forkWalk(board, 0, 100_000);
    expect(main).toHaveLength(26);
    expect(main.at(-1)).toBe(30);
    expect(forkWalk(board, 0, 100_000, "fork:17")).toEqual(main);
    expect(forkWalk(board, 0, 100_000, "2:4")).toEqual(main);
    const short = forkWalk(board, 0, 100_000, "fork:2");
    expect(short).toHaveLength(24);
    expect(short.slice(-12)).toEqual([17, 18, 19, 20, 21, 24, 25, 26, 27, 28, 29, 30]);
    expect(forkWalk(board, 15, 5, "fork:17")).toEqual([16, 17, 22, 23, 24]);
  });

  it("counts a checkpoint on the first step that reaches or passes it on the default route", () => {
    expect(stepsToCross(board, 6, 8)).toBe(1);
    expect(stepsToCross(board, 7, 9)).toBe(2);
    expect(stepsToCross(board, 0, 25)).toBe(21);
    expect(stepsToCross(board, 10, 8)).toBe(0);
    expect(stepsToCross({ ...board, crossroads: false }, 0, 25)).toBe(25);
  });

  it("stays within the board and preserves ordinary stretches", () => {
    expect(forkWalk({ ...board, crossroads: false }, 5, 4, "fork:2")).toEqual([6, 7, 8, 9]);
    expect(forkWalk(board, 30, 2)).toEqual([]);
    expect(forkWalk(board, 0, -2)).toEqual([]);
    expect(forkWalk(board, 8, 0)).toEqual([]);
    expect(forkWalk(board, 3.5, 4)).toEqual([]);
  });
});
