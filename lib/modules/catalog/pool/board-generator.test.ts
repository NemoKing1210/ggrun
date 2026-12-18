import { describe, expect, it } from "vitest";

import { DEFAULT_SEASON_CONFIG } from "../../../engine/config/defaults";
import { bypassForPlayer, plannedBypassRanges } from "../../../engine/board/bypass";
import { courseForks, forkKey, forkWalk, landingDestination } from "../../../engine/board/forks";
import { applyCellEffect } from "../../../engine/board/cell-effects";
import type { SeasonConfig } from "../../../engine/types/season";
import type { CellType } from "../../../engine/types/board";
import {
  boardMatchesConfig,
  boardShapeChanged,
  boardShapeOf,
  cellTypeCounts,
  generateBoardCells,
} from "./board-generator";

function cfg(board: Partial<SeasonConfig["board"]> = {}): SeasonConfig {
  const base = structuredClone(DEFAULT_SEASON_CONFIG);
  return { ...base, board: { ...base.board, ...board } };
}

/** The flat board `createSeason` used to write. */
function flatBoard(size = 40): CellType[] {
  return Array.from({ length: size }, (_, i) =>
    i === 0 ? "start" : i === size - 1 ? "finish" : "normal",
  ) as CellType[];
}

describe("generateBoardCells", () => {
  it.each([
    { size: 4, loop: false, pos: 1, target: 3 },
    { size: 5, loop: false, pos: 2, target: 0 },
    { size: 4, loop: true, pos: 2, target: 0 },
    { size: 40, loop: false, pos: 2, target: 5 },
  ])("gives a size-$size board a reachable teleport (loop=$loop)", ({ size, loop, pos, target }) => {
    const board = cfg({
      size, loop, bonusCount: loop ? pos : pos - 1, penaltyCount: 0, teleportCount: 1,
      eventCount: 0, distribution: "manual",
    });
    const cells = generateBoardCells(board, () => 0);
    expect(cells[pos]).toMatchObject({ cellType: "teleport", config: { target } });
  });
  it("produces exactly `size` cells with start and finish at the ends", () => {
    const cells = generateBoardCells(cfg({ size: 30 }));
    expect(cells).toHaveLength(30);
    expect(cells[0]!.cellType).toBe("start");
    expect(cells[29]!.cellType).toBe("finish");
  });

  it("honours the configured special counts", () => {
    const counts = cellTypeCounts(
      generateBoardCells(
        cfg({ size: 40, bonusCount: 7, penaltyCount: 3, teleportCount: 5, eventCount: 2 }),
      ).map((c) => c.cellType),
    );
    expect(counts.bonus).toBe(7);
    expect(counts.penalty).toBe(3);
    expect(counts.teleport).toBe(5);
    expect(counts.event).toBe(2);
  });

  it("gives bonus and penalty cells an amount, teleports a target", () => {
    const cells = generateBoardCells(cfg({ size: 40, bonusCount: 5, penaltyCount: 5, teleportCount: 5 }));
    for (const c of cells) {
      if (c.cellType === "bonus" || c.cellType === "penalty") expect(typeof c.config.amount).toBe("number");
      if (c.cellType === "teleport") expect(typeof c.config.target).toBe("number");
    }
  });
});

describe("generateBoardCells — with the caller's randomness", () => {
  /** A repeatable stream: the sandbox lays a board out from its seed. */
  const stream = (seed: number) => {
    let x = seed;
    return () => {
      x = (x * 1103515245 + 12345) % 2147483648;
      return x / 2147483648;
    };
  };

  it("the same stream lays out the same board, another stream another", () => {
    const a = generateBoardCells(cfg(), stream(7));
    expect(generateBoardCells(cfg(), stream(7))).toEqual(a);
    expect(generateBoardCells(cfg(), stream(8))).not.toEqual(a);
  });

  it("spreads rewards and risks across all four biomes of a long expedition", () => {
    const config = cfg({ size: 120, crossroads: true, distribution: "even",
      bonusCount: 24, penaltyCount: 16, teleportCount: 0, eventCount: 0 });
    const cells = generateBoardCells(config, stream(3));
    const signs = (start: number, length: number) => cellTypeCounts(cells.slice(start, start + length).map((c) => c.cellType));
    expect(signs(0, 120)).toEqual({ start: 1, bonus: 24, penalty: 16, normal: 78, finish: 1 });
    expect(cells.filter(c => c.cellType === "penalty" && c.config.steps === 1)).toHaveLength(16);
    for (const offset of [0, 30, 60, 90]) {
      expect(signs(offset, 30)).toMatchObject({ bonus: 6, penalty: 4 });
    }
    const danger = new Set<number>();
    for (const fork of courseForks(config.board)) {
      const main = forkWalk(config.board, fork.start, 4).map((n) => cells[n]);
      const short = forkWalk(config.board, fork.start, 2, forkKey(fork)).map((n) => cells[n]);
      const reward = main.find((cell) => cell.cellType === "bonus")!;
      const risk = short.find((cell) => cell.cellType === "penalty")!;
      expect(main.every((cell) => cell.cellType !== "penalty")).toBe(true);
      expect(short.every((cell) => cell.cellType !== "bonus")).toBe(true);
      expect(applyCellEffect(reward, reward.position, 6).balancePoints).toBeGreaterThan(6);
      expect(applyCellEffect(risk, risk.position, 6).balancePoints).toBeLessThan(6);
      const empty = applyCellEffect(risk, risk.position, 0);
      expect(empty).toMatchObject({ balancePoints: 0, ledgerDelta: 0 });
      const prior = short.indexOf(risk) === 0 ? fork.start : short[0].position;
      expect(landingDestination(config.board, risk.position, empty.position, risk.cellType)).toBe(prior);
      danger.add(short.indexOf(risk));
    }
    expect(danger).toEqual(new Set([0, 1]));
  });

  it.each(["random", "even", "clustered"] as const)("keeps %s fork choices playable with events and portals", (distribution) => {
    const config = cfg({ size: 60, crossroads: true, bypasses: true, distribution,
      bonusCount: 10, penaltyCount: 8, teleportCount: 5, eventCount: 4 });
    config.points.bonusAddsToRollOnPass = false;
    const forks = courseForks(config.board);
    for (const seed of [0, 3, 42]) {
      const cells = generateBoardCells(config, stream(seed));
      expect(cells).toEqual(generateBoardCells(config, stream(seed)));
      expect(cellTypeCounts(cells.map((cell) => cell.cellType))).toEqual({
        start: 1, bonus: 10, penalty: 8, teleport: 5, event: 4, normal: 31, finish: 1,
      });
      const shortPenalties = cells.filter((cell) => cell.cellType === "penalty" &&
        forks.some((f) => cell.position > f.mainEnd && cell.position < f.end));
      expect(cells.filter((cell) => cell.config.steps)).toEqual(shortPenalties);
      expect(shortPenalties.every((cell) => cell.config.steps === 1)).toBe(true);
      for (const fork of forks) {
        expect(cells.slice(fork.start + 1, fork.mainEnd + 1).map((cell) => cell.cellType).sort())
          .toEqual(["bonus", "normal", "normal", "normal"]);
        expect(cells.slice(fork.mainEnd + 1, fork.end).map((cell) => cell.cellType).sort())
          .toEqual(["normal", "penalty"]);
      }
      for (const cell of cells.filter((cell) => cell.cellType === "teleport")) {
        const to = cell.config.target as number;
        expect(forks.some((f) => cell.position >= f.start && cell.position <= f.end)).toBe(false);
        expect(forks.some((f) => to > f.start && to < f.end)).toBe(false);
        expect(cells[to].cellType).not.toBe("teleport");
        expect(Math.abs(to - cell.position)).toBeLessThanOrEqual(6);
      }
    }
  });

  it("keeps an exact capped pool even on densely populated or sparse forks", () => {
    for (const counts of [
      { bonusCount: 0, penaltyCount: 1, teleportCount: 2, eventCount: 1 },
      { bonusCount: 19, penaltyCount: 13, teleportCount: 0, eventCount: 0 },
      { bonusCount: 0, penaltyCount: 0, teleportCount: 24, eventCount: 0 },
      { bonusCount: 12, penaltyCount: 10, teleportCount: 0, eventCount: 0 },
      { bonusCount: 0, penaltyCount: 0, teleportCount: 0, eventCount: 30 },
    ]) {
      const config = cfg({ size: 24, ...counts });
      const expected = cellTypeCounts(generateBoardCells(config, stream(1)).map((c) => c.cellType));
      config.board.crossroads = true;
      const cells = generateBoardCells(config, stream(1));
      expect(cellTypeCounts(cells.map((c) => c.cellType))).toEqual(expected);
      for (const { position, config: rule } of cells.filter((c) => c.cellType === "teleport")) {
        expect(rule.target).toBeGreaterThan(0);
        expect(rule.target).toBeLessThan(23);
        expect(rule.target).not.toBe(position);
      }
    }
  });

  it("uses events as flexible slots before planting the opposite sign on a crowded lane", () => {
    const config = cfg({ size: 60, crossroads: true, distribution: "even",
      bonusCount: 32, penaltyCount: 6, teleportCount: 0, eventCount: 20 });
    const cells = generateBoardCells(config, stream(3));
    expect(cellTypeCounts(cells.map((cell) => cell.cellType))).toEqual({
      start: 1, bonus: 32, penalty: 6, event: 20, finish: 1,
    });
    for (const { start, mainEnd, end } of courseForks(config.board)) {
      expect(cells.slice(start + 1, mainEnd + 1).some((cell) => cell.cellType === "penalty")).toBe(false);
      expect(cells.slice(mainEnd + 1, end).some((cell) => cell.cellType === "bonus")).toBe(false);
    }
  });

  it("keeps manual, loop and undersized boards untouched", () => {
    for (const config of [cfg({ distribution: "manual" }), cfg({ loop: true }), cfg({ size: 10 })]) {
      const original = generateBoardCells(config, stream(3));
      config.board.crossroads = true;
      expect(generateBoardCells(config, stream(3))).toEqual(original);
    }
  });

  it("keeps ordinary boards free of shortcut retreats", () => {
    const config = cfg({ size: 120, distribution: "even", penaltyCount: 16 });
    const penalties = generateBoardCells(config, stream(3)).filter((cell) => cell.cellType === "penalty");
    expect(penalties).toHaveLength(16);
    for (const cell of penalties) {
      expect(applyCellEffect(cell, cell.position, 0).position).toBe(cell.position);
    }
  });

  it.each(["random", "even", "clustered"] as const)("keeps %s boards playable in every planned sector", (distribution) => {
    const config = cfg({ size: 24, bypasses: true, distribution, bonusCount: 6, penaltyCount: 4, teleportCount: 4, eventCount: 3 });
    for (const seed of [1, 7, 42, 84]) {
      const cells = generateBoardCells(config, stream(seed));
      expect(cells).toEqual(generateBoardCells(config, stream(seed)));
      expect(cellTypeCounts(cells.map((cell) => cell.cellType))).toEqual({
        start: 1, bonus: 6, penalty: 4, teleport: 4, event: 3, normal: 5, finish: 1,
      });
      for (const position of [0, 6, 12, 18]) {
        const lane = bypassForPlayer(config, { position, balancePoints: 0 }, cells)!;
        expect(cells[lane.bonus].cellType).toBe("bonus");
        expect(cells[lane.penalty].cellType).toBe("penalty");
        expect(lane.bonusSteps).toBeUndefined();
        expect(lane.penaltySteps).toBeUndefined();
      }
      for (const { position, config: rule, cellType } of cells) {
        if (cellType === "teleport") expect(Math.abs((rule.target as number) - position)).toBeGreaterThanOrEqual(3);
      }
    }
  });

  it("uses the actual dice and opening balance and leaves a short final sector clear", () => {
    const config = cfg({ size: 16, bypasses: true, bonusCount: 3, penaltyCount: 3, distribution: "clustered" });
    config.dice = { ...config.dice, passDiceCount: 2, sides: 2 };
    config.points.startingBalance = 1;
    expect(plannedBypassRanges(config)).toEqual([
      { position: 0, balance: 1, first: 3, last: 5 },
      { position: 6, balance: 0, first: 8, last: 10 },
    ]);
    const cells = generateBoardCells(config, stream(3));
    for (const [position, balancePoints] of [[0, 1], [6, 0]]) {
      const lane = bypassForPlayer(config, { position, balancePoints }, cells)!;
      expect([2, 3, 4]).toContain(lane.bonusSum);
      expect([2, 3, 4]).toContain(lane.penaltySum);
    }
    expect(bypassForPlayer(config, { position: 12, balancePoints: 0 }, cells)).toBeUndefined();
  });

  it("offers a real first move trade at zero points and limits step effects to the reserved pairs", () => {
    const config = cfg({ size: 24, bypasses: true, bonusCount: 4, penaltyCount: 2, teleportCount: 0, eventCount: 0 });
    config.points.bonusAddsToRollOnPass = false;
    for (let seed = 0; seed < 35; seed++) {
      const cells = generateBoardCells(config, stream(seed));
      const shifted = [];
      for (const position of [0, 12]) {
        const lane = bypassForPlayer(config, { position, balancePoints: 0 }, cells)!;
        expect(lane).toMatchObject({ bonusSteps: 1, penaltySteps: -1 });
        expect(applyCellEffect(cells[lane.bonus], lane.bonus, 0).position).toBe(lane.bonus + 1);
        expect(applyCellEffect(cells[lane.penalty], lane.penalty, 0).position).toBe(lane.penalty - 1);
        shifted.push(lane.bonus, lane.penalty);
      }
      expect(cells.filter((cell) => cell.config.steps).map((cell) => cell.position))
        .toEqual(shifted.sort((a, b) => a - b));
    }
  });

  it("keeps a portal off a fork entrance and attaches steps to the first visible pair after swaps", () => {
    const config = cfg({ size: 13, bypasses: true, distribution: "clustered", bonusCount: 2, penaltyCount: 6, teleportCount: 3, eventCount: 0 });
    config.points.bonusAddsToRollOnPass = false;
    const cells = generateBoardCells(config, stream(3));
    expect(cells[6].cellType).not.toBe("teleport");
    for (const position of [0, 6]) {
      expect(bypassForPlayer(config, { position, balancePoints: 0 }, cells)).toMatchObject({ bonusSteps: 1, penaltySteps: -1 });
    }
    expect(cells.filter((cell) => cell.cellType === "teleport")).toHaveLength(3);
  });

  it("honours the type cap on overfull boards without creating extra penalties", () => {
    const config = cfg({ size: 12, bypasses: true, bonusCount: 9, penaltyCount: 7 });
    const cells = generateBoardCells(config, stream(9));
    expect(cellTypeCounts(cells.map((cell) => cell.cellType))).toEqual({ start: 1, bonus: 9, penalty: 1, finish: 1 });
    expect(bypassForPlayer(config, { position: 0, balancePoints: 0 }, cells)?.penalty).toBeLessThan(6);
  });

  it("does not rearrange loops, manual layouts or impossible pairs", () => {
    for (const config of [cfg({ loop: true }), cfg({ distribution: "manual" }), cfg({ bonusCount: 0 }),
      cfg({ size: 3 }), cfg({ penaltyCount: 0 }), cfg({ size: 10, bonusCount: 20 })]) {
      const original = generateBoardCells(config, stream(52));
      config.board.bypasses = true;
      expect(plannedBypassRanges(config)).toEqual([]);
      expect(generateBoardCells(config, stream(52))).toEqual(original);
    }
  });
});

describe("boardShapeOf", () => {
  it("keeps only the fields that change the layout", () => {
    expect(Object.keys(boardShapeOf(cfg().board)).sort()).toEqual(
      ["bonusCount", "crossroads", "distribution", "eventCount", "loop", "penaltyCount", "size", "teleportCount"],
    );
  });
});

describe("boardShapeChanged", () => {
  it("regenerates when enabling or disabling generated forks and preserves manual layouts", () => {
    const old = cfg().board;
    const forked = cfg({ crossroads: true }).board;
    expect(boardShapeChanged(old, forked)).toBe(true);
    expect(boardShapeChanged(forked, old)).toBe(true);
    expect(boardShapeChanged(old, cfg({ crossroads: false }).board)).toBe(false);
    expect(boardShapeChanged(cfg({ distribution: "manual" }).board, cfg({ distribution: "manual", crossroads: true }).board)).toBe(false);
  });
  it("is true when a special count changes", () => {
    expect(boardShapeChanged(cfg().board, cfg({ bonusCount: 9 }).board)).toBe(true);
  });

  it("is true when size, loop or distribution change", () => {
    expect(boardShapeChanged(cfg().board, cfg({ size: 50 }).board)).toBe(true);
    expect(boardShapeChanged(cfg().board, cfg({ loop: true }).board)).toBe(true);
    expect(boardShapeChanged(cfg().board, cfg({ distribution: "even" }).board)).toBe(true);
  });

  it("is false for fields that do not affect the layout", () => {
    expect(boardShapeChanged(cfg().board, cfg({ perCellGenre: true }).board)).toBe(false);
    expect(boardShapeChanged(cfg().board, cfg({ regenerateOnSave: true }).board)).toBe(false);
    expect(boardShapeChanged(cfg().board, cfg({ bypasses: true }).board)).toBe(false);
  });

  it("is false when nothing changed", () => {
    expect(boardShapeChanged(cfg().board, cfg().board)).toBe(false);
  });

  it("treats a missing previous config as changed", () => {
    expect(boardShapeChanged(null, cfg().board)).toBe(true);
  });
});

describe("boardMatchesConfig", () => {
  // Regression: a season created before the fix has a flat board while its
  // config asks for specials. That mismatch is what triggers the one-off
  // regeneration on the next save of a draft.
  it("rejects the flat board a fresh season used to get", () => {
    expect(boardMatchesConfig(cfg(), flatBoard(40))).toBe(false);
  });

  it("accepts cells the generator itself produced", () => {
    const c = cfg({ size: 36, bonusCount: 3, penaltyCount: 4, teleportCount: 1, eventCount: 2 });
    const types = generateBoardCells(c).map((x) => x.cellType);
    expect(boardMatchesConfig(c, types)).toBe(true);
  });

  it("stays satisfied when more specials are asked for than fit, so saves do not loop", () => {
    // 10 cells, 8 inner — far more specials than positions.
    const c = cfg({ size: 10, bonusCount: 20, penaltyCount: 20, teleportCount: 20, eventCount: 20 });
    const types = generateBoardCells(c).map((x) => x.cellType);
    expect(boardMatchesConfig(c, types)).toBe(true);
  });

  it("notices a size change", () => {
    const types = generateBoardCells(cfg({ size: 40 })).map((x) => x.cellType);
    expect(boardMatchesConfig(cfg({ size: 50 }), types)).toBe(false);
  });
});
