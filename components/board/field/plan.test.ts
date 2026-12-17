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
