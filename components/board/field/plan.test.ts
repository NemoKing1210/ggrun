import { describe, expect, it } from "vitest";

import { DEFAULT_SEASON_CONFIG } from "@/lib/engine/config/defaults";
import { emptyModifiers } from "@/lib/engine/iee/resolve/hooks";
import { playTurn, type TurnCell } from "@/lib/engine/turn";
import type { SeasonConfig } from "@/lib/engine/types";
import { cellGuideSettings } from "../cell-guide";
import { passRules, planRoute } from "./plan";

const settings = { size: 10, loop: false };
const cells: TurnCell[] = Array.from({ length: settings.size }, (_, position) => ({
  position, cellType: "normal", config: {},
}));
cells[1] = { position: 1, cellType: "penalty", config: { steps: 2 } };
cells[3] = { position: 3, cellType: "custom", config: { effectKey: "teleport", target: 7 } };
cells[4] = { position: 4, cellType: "bonus", config: { steps: 2 } };
cells[6] = { position: 6, cellType: "custom", config: { effectKey: "penalty", amount: 1 } };
cells[7] = { position: 7, cellType: "teleport", config: { target: 2 } };
const rules = passRules(DEFAULT_SEASON_CONFIG);

describe("measuring a forward path", () => {
  it("counts a committed difficulty challenge in the pass preview and the cost of a stop", () => {
    const plan = planRoute({ cells, settings, origin: 0, target: 5, rules: passRules(DEFAULT_SEASON_CONFIG, true, true) });
    expect(plan.sums).toEqual([2]);
    expect(plan.stop).toEqual({ sums: [3, 4, 5, 6], end: 5 });
  });

  it("prices only overshoots, including balance and the first landing effect", () => {
    const input = { cells, settings, origin: 0, target: 3, rules: passRules(DEFAULT_SEASON_CONFIG, true) };
    expect(planRoute(input).stop).toEqual({ sums: [4, 5, 6], end: 7 });
    expect(planRoute({ ...input, balancePoints: 2 }).stop).toEqual({ sums: [2, 3, 4, 5, 6], end: 7 });
    expect(planRoute({ ...input, rules }).stop).toBeUndefined();
    expect(planRoute({ ...input, target: 6 }).stop).toBeUndefined();
    expect(planRoute({ ...input, settings: { ...settings, loop: true } }).stop).toBeUndefined();
  });

  it("counts from the next cell, marking penalties and backward portals in travel order", () => {
    const plan = planRoute({ cells: [...cells].reverse(), settings, origin: 1, target: 7 });
    expect(plan.distance).toBe(6);
    expect(plan.path).toEqual([2, 3, 4, 5, 6, 7]);
    expect(plan.risks).toEqual([6, 7]);
    expect(plan.landings.size).toBe(0);
  });

  it("crosses the start on a loop and distinguishes the current stop from a full lap", () => {
    const ring = { cells, settings: { ...settings, loop: true }, origin: 8 };
    expect(planRoute({ ...ring, target: 1 })).toMatchObject({ distance: 3, path: [9, 0, 1], risks: [1] });
    expect(planRoute({ ...ring, target: 8 })).toMatchObject({ distance: 0, path: [], risks: [] });
  });

  it("allows a portal to reach a cell behind the runner without inventing a forward path", () => {
    const plan = planRoute({ cells, settings, origin: 5, target: 2, rules });
    expect(plan.distance).toBeNull();
    expect(plan.path).toEqual([]);
    expect(plan.sums).toEqual([2]);
    expect(plan.via.get(2)).toBe(7);
  });

  it("does not draw a route from a stale position or to an invalid target", () => {
    const input = { cells, settings, origin: 2, target: 3, rules };
    expect(planRoute({ ...input, origin: -1 }).landings.size).toBe(0);
    expect(planRoute({ ...input, cells: [] }).landings.size).toBe(0);
    expect(planRoute({ ...input, target: 10 })).toMatchObject({ distance: null, path: [], sums: [] });
  });
});

describe("pass preview", () => {
  it("previews all destinations without a selected goal, including overshoots", () => {
    const plan = planRoute({ cells, settings, origin: 7, rules });
    expect(plan.distance).toBeNull();
    expect(plan.sums).toEqual([]);
    expect(plan.landings).toEqual(new Map([[8, [1]], [9, [2, 3, 4, 5, 6]]]));
  });

  it("groups totals after a single cell effect, including a portal onto a second portal", () => {
    const plan = planRoute({ cells, settings, origin: 0, target: 6, rules });
    expect(plan.landings).toEqual(new Map([[0, [1]], [2, [2]], [7, [3]], [6, [4, 6]], [5, [5]]]));
    expect(plan.sums).toEqual([4, 6]);
    expect(plan.via.get(4)).toBe(4);
    expect(plan.via.get(6)).toBe(6);
  });

  it("counts points only when enabled and keeps dice totals separate from steps", () => {
    const input = { cells, settings, origin: 2, target: 8, balancePoints: 3 };
    expect(planRoute({ ...input, rules })).toMatchObject({ bonus: 3, sums: [3] });
    expect(planRoute({ ...input, rules: { ...rules, bonusAddsToRollOnPass: false } }))
      .toMatchObject({ bonus: 0, sums: [6] });
    expect(planRoute({ ...input, balancePoints: -2, rules })).toMatchObject({ bonus: 0, sums: [6] });
  });

  it("permits movement from points with no pass dice", () => {
    const plan = planRoute({
      cells, settings, origin: 1, target: 7, balancePoints: 2, rules: { ...rules, passDiceCount: 0 },
    });
    expect(plan.landings).toEqual(new Map([[7, [0]]]));
    expect(plan.via.get(0)).toBe(3);
  });

  it("keeps the path available if legacy dice settings cannot be enumerated safely", () => {
    const plan = planRoute({ cells, settings, origin: 4, target: 6, rules: { ...rules, sides: 1e9 } });
    expect(plan.path).toEqual([5, 6]);
    expect(plan.landings.size).toBe(0);
  });

  it.each([true, false])("matches actual passed turns for every 2d3 face pair with loop=%s", (loop) => {
    const config: SeasonConfig = {
      ...DEFAULT_SEASON_CONFIG,
      board: { ...DEFAULT_SEASON_CONFIG.board, size: cells.length, loop },
      dice: { ...DEFAULT_SEASON_CONFIG.dice, sides: 3, passDiceCount: 2 },
    };
    for (const origin of [0, 4, 9]) {
      const plan = planRoute({
        cells, settings: cellGuideSettings(config), origin, rules: passRules(config), balancePoints: 1,
      });
      for (const a of [1, 2, 3]) {
        for (const b of [1, 2, 3]) {
          const faces = [a, b];
          const turn = playTurn({
            position: origin, balancePoints: 1, streakPass: 0, streakDrop: 0, config,
            turn: { rollSeq: 1, outcome: "passed" },
            hooks: () => emptyModifiers(),
            cellAt: (position) => cells[position] ?? null,
            diceRng: ({ sides }) => () => (faces.shift()! - 0.5) / sides,
          });
          expect(plan.via.get(a + b)).toBe(turn.movedTo);
          expect(plan.landings.get(turn.finalPosition)).toContain(a + b);
        }
      }
    }
  });
});

describe("crossroads preview", () => {
  const config: SeasonConfig = {
    ...DEFAULT_SEASON_CONFIG,
    board: { ...DEFAULT_SEASON_CONFIG.board, size: 31, crossroads: true, bypasses: true },
    iee: { ...DEFAULT_SEASON_CONFIG.iee, enabled: true, tacticalStops: true },
  };
  const course: TurnCell[] = Array.from({ length: 31 }, (_, position) => ({ position, cellType: "normal", config: {} }));
  course[3] = { position: 3, cellType: "bonus", config: { amount: 2 } };
  course[4] = { position: 4, cellType: "penalty", config: { amount: 1 } };
  course[5] = { position: 5, cellType: "teleport", config: { target: 7 } };
  course[6] = { position: 6, cellType: "custom", config: { effectKey: "bonus", steps: 1 } };
  course[7] = { position: 7, cellType: "custom", config: { effectKey: "penalty", steps: 1 } };
  course[8] = { position: 8, cellType: "custom", config: { effectKey: "teleport", target: 3 } };
  course[30] = { position: 30, cellType: "finish", config: {} };
  const input = { cells: course, settings: cellGuideSettings(config), origin: 0, rules: passRules(config, true) };
  const choice = "fork:2";

  it("measures physical steps to the merge and shows only risks on the selected lane", () => {
    expect(input.rules.crossroads).toBe(true);
    expect(input.rules.bypasses).toBeUndefined();
    const main = planRoute({ ...input, target: 9 });
    expect(main.bypass).toBeUndefined();
    expect(main.fork).toEqual({ start: 2, mainEnd: 6, end: 9 });
    expect(main).toMatchObject({ distance: 7, path: [1, 2, 3, 4, 5, 6, 9], risks: [4], sums: [6] });
    expect(main.via.get(6)).toBe(6);
    const short = planRoute({ ...input, target: 9, choice });
    expect(short).toMatchObject({ distance: 5, path: [1, 2, 7, 8, 9], risks: [7, 8], sums: [5] });
    expect(short.via.get(3)).toBe(7);
    expect(short.landings.get(2)).toEqual([2, 3]);
    expect(short.landings.get(3)).toEqual([4]);
    expect(short.via.get(5)).toBe(9);
  });

  it("identifies an unwalkable marker but keeps any portal landing to that cell", () => {
    const alternate = planRoute({ ...input, target: 7 });
    expect(alternate).toMatchObject({ distance: null, offRoute: true, path: [], risks: [], sums: [5] });
    expect(alternate.via.get(5)).toBe(5);
    expect(planRoute({ ...input, choice, target: 4 })).toMatchObject({ distance: null, offRoute: true, path: [], sums: [] });
    expect(planRoute({ ...input, origin: 4, target: 7 })).toMatchObject({ distance: null, offRoute: true });
    expect(planRoute({ ...input, origin: 4, target: 4 })).toMatchObject({ distance: 0, path: [] });
    expect(planRoute({ ...input, origin: 4, target: 3 }).offRoute).toBeUndefined();
  });

  it("requires enough reach to enter a lane and drops a stale choice when the runner moves", () => {
    const near = { ...input, origin: 11, target: 22, choice: "fork:17" };
    expect(planRoute(near).fork).toBeUndefined();
    expect(planRoute(near).offRoute).toBe(true);
    const extra = planRoute({ ...near, balancePoints: 1 });
    expect(extra.fork?.start).toBe(17);
    expect(extra.path).toEqual([12, 13, 14, 15, 16, 17, 22]);
    expect(extra.sums).toEqual([6]);
    expect(planRoute({ ...input, choice, origin: 17 }).via.get(1)).toBe(18);
    expect(planRoute({ ...input, choice, origin: 7, target: 10 }).path).toEqual([8, 9, 10]);
    expect(passRules({ ...config, board: { ...config.board, loop: true } }).crossroads).toBeUndefined();
  });

  it("prices stops on physically visited markers and excludes the competing choice", () => {
    expect(planRoute({ ...input, origin: 5, target: 7 }).stop).toBeUndefined();
    expect(planRoute({ ...input, origin: 5, target: 9 }).stop).toEqual({ sums: [3, 4, 5, 6], end: 9 });
    expect(planRoute({ ...input, origin: 7, target: 8 }).stop).toEqual({ sums: [2, 3, 4, 5, 6], end: 3 });
    expect(planRoute({ ...input, choice, target: 7 }).stop).toBeUndefined();
    expect(planRoute({ ...input, origin: 4, target: 6 }).stop).toEqual({ sums: [3, 4, 5, 6], end: 9 });
  });

  it("agrees with the server on each d6 face, including lane interiors, repeated junctions and finish overshoots", () => {
    for (const { position: origin } of course) {
      for (const bypass of [undefined, choice, "fork:17"]) {
        const preview = planRoute({ ...input, origin, choice: bypass, balancePoints: 1 });
        for (let face = 1; face <= 6; face++) {
          const turn = playTurn({
            position: origin, balancePoints: 1, streakPass: 0, streakDrop: 0, config, bypass,
            turn: { rollSeq: 1, outcome: "passed" },
            hooks: () => emptyModifiers(),
            cellAt: (position) => course[position] ?? null,
            diceRng: ({ sides }) => () => (face - 0.5) / sides,
          });
          expect(preview.via.get(face)).toBe(turn.movedTo);
          expect(preview.landings.get(turn.finalPosition)).toContain(face);
        }
      }
    }
  });
});
