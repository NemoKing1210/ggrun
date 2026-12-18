import { describe, expect, it } from "vitest";

import { DEFAULT_SEASON_CONFIG } from "../config/defaults";
import { emptyModifiers } from "../iee/resolve/hooks";
import type { TurnHook } from "../iee/resolve/live";
import type { HookTurnContext, IeeModifiers, SeasonConfig } from "../types";
import type { ObjectAnswer } from "../iee/dsl/runtime";
import { playTurn, polarityForCell, walkPath, type PlayTurnInput, type TurnCell, type TurnObject } from "./index";

/** A season where points never ride on a roll, so a move is exactly its dice. */
const CONFIG: SeasonConfig = {
  ...DEFAULT_SEASON_CONFIG,
  points: { startingBalance: 0, bonusAddsToRollOnPass: false, resetBalanceAfterUse: false },
};

/** Statuses that answer each hook with the given modifiers and remember being asked. */
function statuses(answers: Partial<Record<TurnHook, Partial<IeeModifiers>>> = {}) {
  const calls: { hook: TurnHook; turn: HookTurnContext }[] = [];
  const hooks = (hook: TurnHook, turn: HookTurnContext): IeeModifiers => {
    calls.push({ hook, turn });
    return { ...emptyModifiers(), ...(answers[hook] ?? {}) };
  };
  return { hooks, calls, asked: () => calls.map((c) => c.hook) };
}

/** Every cell plain unless named. */
function board(special: Record<number, Omit<TurnCell, "position">> = {}) {
  return (position: number): TurnCell => {
    const named = special[position];
    return named ? { position, ...named } : { position, cellType: "normal", config: {} };
  };
}

/** Dice that show `face` on every die. */
const showing = (face: number) => (dice: { count: number; sides: number }) => () => (face - 0.5) / dice.sides;

function play(over: Partial<PlayTurnInput> = {}) {
  return playTurn({
    position: 10,
    balancePoints: 5,
    streakPass: 0,
    streakDrop: 0,
    config: CONFIG,
    turn: { rollSeq: 5, outcome: "passed" },
    cellAt: board(),
    hooks: statuses().hooks,
    diceRng: showing(4),
    ...over,
  });
}

describe("playTurn — bypass", () => {
  const config = { ...CONFIG, board: { ...CONFIG.board, bypasses: true } };
  const cellAt = board({
    2: { cellType: "bonus", config: { amount: 4 } },
    4: { cellType: "penalty", config: { amount: 3 } },
    5: { cellType: "event", config: {} },
  });
  const input = { config, position: 0, cellAt };
  it("compares all six throws with and without the lane, including the lost reward", () => {
    const main = [];
    for (let face = 1; face <= 6; face++) {
      const base = { ...input, diceRng: showing(face) };
      const primary = play(base);
      const alternate = play({ ...base, bypass: "2:4" });
      main.push([primary.finalBalance, primary.wheel]);
      expect(alternate.finalPosition).toBe(primary.finalPosition);
      expect(alternate.finalBalance).toBe(5);
      expect(alternate.wheel).toBeNull();
      expect(alternate.moveLedger).toBeNull();
      if (face === 2 || face === 4) {
        expect(alternate.bypassed).toBe(true);
        expect(alternate.landed?.cellType).toBe("normal");
      } else {
        expect(alternate).toEqual(primary);
      }
    }
    expect(main).toEqual([[5, null], [9, "positive"], [5, null], [2, "negative"], [5, null], [5, null]]);
  });

  it("does not suppress effects on a stale, conflicting or forced route", () => {
    const lane = { ...input, bypass: "2:4" };
    for (const turn of [
      play({ ...lane, bypass: "4:2" }),
      play({ ...lane, config: CONFIG }),
      play({ ...lane, stopAt: 3 }),
      play({ ...lane, hooks: statuses({ afterMovement: { forcedPosition: 4 } }).hooks }),
    ]) {
      expect(turn.bypassed).toBe(false);
      expect(turn.finalBalance).toBe(2);
      expect(turn.wheel).toBe("negative");
    }
  });
});

describe("playTurn — a plain turn", () => {
  it("moves by the dice and lands on the cell where the move ends", () => {
    const turn = play();
    expect(turn.dice).toEqual({ count: 1, sides: 6 });
    expect(turn.diceResults).toEqual([4]);
    expect(turn.movedTo).toBe(14);
    expect(turn.finalPosition).toBe(14);
    expect(turn.landed).toEqual({ position: 14, cellType: "normal", config: {} });
    expect(turn.moveLedger).toBeNull();
    expect(turn.later).toEqual([]);
    expect(turn.finalBalance).toBe(5);
    expect(turn.wheel).toBeNull();
    expect(turn.reachedFinish).toBe(false);
  });

  it("a dropped game moves back by two dice", () => {
    const turn = play({ turn: { rollSeq: 5, outcome: "dropped" } });
    expect(turn.dice).toEqual({ count: 2, sides: 6 });
    expect(turn.movedTo).toBe(2);
    expect(turn.newStreakDrop).toBe(1);
    expect(turn.newStreakPass).toBe(0);
  });

  it("asks the statuses at every hook, in turn order", () => {
    const s = statuses();
    play({ hooks: s.hooks });
    expect(s.asked()).toEqual([
      "beforeMovement",
      "afterDice",
      "afterMovement",
      "beforeCellEffect",
      "afterCellEffect",
      "onOutcome",
      "onTick",
    ]);
  });

  it("tells each hook what the turn knows by then", () => {
    const s = statuses();
    play({ hooks: s.hooks, cellAt: board({ 14: { cellType: "event", config: { x: 1 } } }) });
    const at = (hook: TurnHook) => s.calls.find((c) => c.hook === hook)!.turn;
    expect(at("beforeMovement")).toEqual({ rollSeq: 5, outcome: "passed" });
    expect(at("afterMovement")).toMatchObject({ diceResults: [4], fromPosition: 10, toPosition: 14, balancePoints: 5 });
    expect(at("beforeCellEffect")).toMatchObject({ toPosition: 14, cellType: "event", cellConfig: { x: 1 } });
    expect(at("onOutcome")).toEqual({ rollSeq: 5, outcome: "passed", toPosition: 14, cellType: "event" });
    expect(at("onTick")).toEqual({ rollSeq: 5, outcome: "passed" });
  });
});

describe("playTurn — what the statuses change", () => {
  it("composes the dice before they are thrown, and hands the composition to the dice", () => {
    const seen: { count: number; sides: number }[] = [];
    const turn = play({
      hooks: statuses({ beforeMovement: { diceSidesDelta: 2, diceCountDelta: 1 } }).hooks,
      diceRng: (dice) => {
        seen.push(dice);
        return showing(8)(dice);
      },
    });
    expect(seen).toEqual([{ count: 2, sides: 8 }]);
    expect(turn.dice).toEqual({ count: 2, sides: 8 });
    expect(turn.movedTo).toBe(26);
  });

  it("step modifiers change the move but never reverse it", () => {
    expect(play({ hooks: statuses({ afterMovement: { stepsDelta: 2 } }).hooks }).movedTo).toBe(16);
    expect(play({ hooks: statuses({ afterMovement: { stepsDelta: -9 } }).hooks }).movedTo).toBe(10);
  });

  it("a cancelled move stays put: no cell, no wheel, no cell hooks", () => {
    const s = statuses({ afterMovement: { cancelMove: true } });
    const turn = play({ hooks: s.hooks, cellAt: board({ 10: { cellType: "penalty", config: { amount: 3 } } }) });
    expect(turn.moveCancelled).toBe(true);
    expect(turn.movedTo).toBe(10);
    expect(turn.landed).toBeNull();
    expect(turn.wheel).toBeNull();
    expect(s.asked()).toEqual(["beforeMovement", "afterDice", "afterMovement", "onOutcome", "onTick"]);
  });

  it("a penalty cell takes its points and spins the penalty wheel", () => {
    const turn = play({ cellAt: board({ 14: { cellType: "penalty", config: { amount: 3 } } }) });
    expect(turn.moveLedger).toEqual({ delta: -3, reason: "penalty" });
    expect(turn.moveBalance).toBe(2);
    expect(turn.wheel).toBe("negative");
  });

  it("distinguishes a penalty displacement from a portal on a custom cell", () => {
    const displaced = play({ cellAt: board({ 14: { cellType: "penalty", config: { steps: 3 } } }) });
    expect(displaced.segments.at(-1)).toEqual({ kind: "relocate", from: 14, to: 11, steps: 0 });
    const portalled = play({ cellAt: board({ 14: { cellType: "custom", config: { effectKey: "teleport", target: 11 } } }) });
    expect(portalled.segments.at(-1)).toEqual({ kind: "teleport", from: 14, to: 11, steps: 0 });
  });

  it("an absorbed landing takes nothing and spins no wheel", () => {
    const s = statuses({ beforeCellEffect: { skipCellEffect: true } });
    const turn = play({ hooks: s.hooks, cellAt: board({ 14: { cellType: "penalty", config: { amount: 3 } } }) });
    expect(turn.cellAbsorbed).toBe(true);
    expect(turn.moveLedger).toBeNull();
    expect(turn.finalBalance).toBe(5);
    expect(turn.wheel).toBeNull();
    expect(s.asked()).toContain("afterCellEffect");
  });

  it("points after the landing join the move's ledger line, as far as they go", () => {
    const toll = play({ hooks: statuses({ afterCellEffect: { balanceDelta: -1 } }).hooks });
    expect(toll.moveLedger).toEqual({ delta: -1, reason: "iee_effect" });
    expect(toll.moveBalance).toBe(4);

    const broke = play({ balancePoints: 0, hooks: statuses({ afterCellEffect: { balanceDelta: -1 } }).hooks });
    expect(broke.moveLedger).toBeNull();
    expect(broke.finalBalance).toBe(0);
  });

  it("onOutcome and onTick move points on lines of their own", () => {
    const turn = play({
      balancePoints: 1,
      hooks: statuses({
        onOutcome: { balanceDelta: 2, reasons: ["effect:momentum"] },
        onTick: { balanceDelta: -5 },
      }).hooks,
    });
    expect(turn.later).toEqual([
      { hook: "onOutcome", delta: 2, reason: "effect:momentum", balance: 3 },
      { hook: "onTick", delta: -3, reason: "iee_effect", balance: 0 },
    ]);
    expect(turn.moveBalance).toBe(1);
    expect(turn.finalBalance).toBe(0);
  });
});

describe("playTurn — wheels spun once more (wave B, spec §6.12)", () => {
  it("after the landing's own, in the order the rules asked: the end of the move, then the game's", () => {
    const turn = play({
      cellAt: board({ 14: { cellType: "bonus", config: { amount: 2 } } }),
      hooks: statuses({ afterCellEffect: { extraSpins: ["positive"] }, onOutcome: { extraSpins: ["negative"] } }).hooks,
    });
    expect(turn.wheel).toBe("positive");
    expect(turn.extraWheels).toEqual(["positive", "negative"]);
  });

  it("a cancelled move lands nowhere, but the game's own still spins one more", () => {
    const turn = play({
      hooks: statuses({ afterMovement: { cancelMove: true }, afterCellEffect: { extraSpins: ["positive"] }, onOutcome: { extraSpins: ["negative"] } }).hooks,
    });
    expect(turn.wheel).toBeNull();
    expect(turn.extraWheels).toEqual(["negative"]);
  });

  it("none unless a rule asks", () => {
    expect(play().extraWheels).toEqual([]);
  });
});

describe("playTurn — the board", () => {
  it("a teleport onto the finish finishes the run", () => {
    const turn = play({
      cellAt: board({ 14: { cellType: "teleport", config: { target: 39 } }, 39: { cellType: "finish", config: {} } }),
    });
    expect(turn.segments).toEqual([
      { kind: "walk", from: 10, to: 14, steps: 4 },
      { kind: "teleport", from: 14, to: 39, steps: 0 },
    ]);
    expect(turn.movedTo).toBe(14);
    expect(turn.finalPosition).toBe(39);
    expect(turn.reachedFinish).toBe(true);
  });

  it("a season without a board moves the token and fires nothing", () => {
    const s = statuses();
    const turn = play({ hooks: s.hooks, cellAt: () => null });
    expect(turn.finalPosition).toBe(14);
    expect(turn.landed).toBeNull();
    expect(s.asked()).toEqual(["beforeMovement", "afterDice", "afterMovement", "onOutcome", "onTick"]);
  });

  it("only bonus and penalty cells spin a wheel", () => {
    expect(polarityForCell("bonus")).toBe("positive");
    expect(polarityForCell("penalty")).toBe("negative");
    for (const cell of ["normal", "event", "teleport", "finish", null]) expect(polarityForCell(cell)).toBeNull();
  });
});

describe("playTurn — the dice pipeline (spec §7.2)", () => {
  /** Faces drawn in order — the first throw, then each reroll or second throw. */
  const drawing =
    (...faces: number[]) =>
    (dice: { count: number; sides: number }) => {
      let next = 0;
      return () => (faces[Math.min(next++, faces.length - 1)]! - 0.5) / dice.sides;
    };

  it("asks the statuses about the first throw, and moves by what is left of it", () => {
    const s = statuses({ afterDice: { rerollValues: [1] } });
    const turn = play({ hooks: s.hooks, diceRng: drawing(1, 5) });
    const at = (hook: TurnHook) => s.calls.find((c) => c.hook === hook)?.turn;
    expect(at("afterDice")).toEqual({ rollSeq: 5, outcome: "passed", diceResults: [1], diceCount: 1, diceSides: 6 });
    expect(turn.diceResults).toEqual([5]);
    expect(turn.throws).toEqual([[5]]);
    expect(turn.movedTo).toBe(15);
    expect(at("afterMovement")).toMatchObject({ diceResults: [5], diceCount: 1, diceSides: 6 });
  });

  it("a second throw is drawn after the first, and the better one counts", () => {
    const turn = play({ hooks: statuses({ afterDice: { bestOfTwo: true } }).hooks, diceRng: drawing(2, 6) });
    expect(turn.throws).toEqual([[2], [6]]);
    expect(turn.movedTo).toBe(16);
  });

  it("the result modifiers shape the move; step modifiers come after them", () => {
    const boots = play({ hooks: statuses({ afterDice: { resultDelta: -2 } }).hooks, diceRng: drawing(2) });
    expect([boots.result, boots.movedTo]).toEqual([1, 11]);
    const capped = play({
      hooks: statuses({ afterDice: { resultCap: 3 }, afterMovement: { stepsDelta: 1 } }).hooks,
      diceRng: drawing(6),
    });
    expect([capped.result, capped.movedTo]).toEqual([3, 14]);
  });

  it("a direction rule can send a passed game back", () => {
    const compass = statuses({ afterDice: { reverseLowerHalf: true } });
    const low = play({ hooks: compass.hooks, diceRng: drawing(2) });
    expect([low.direction, low.movedTo]).toEqual(["back", 8]);
    const high = play({ hooks: compass.hooks, diceRng: drawing(5) });
    expect([high.direction, high.movedTo]).toEqual(["forward", 15]);
    // A step modifier shortens the move back; it never turns it around.
    const shoes = play({ hooks: statuses({ afterDice: { reverseLowerHalf: true }, afterMovement: { stepsDelta: 5 } }).hooks, diceRng: drawing(3) });
    expect(shoes.movedTo).toBe(10);
  });
});

describe("playTurn — the reaction window, step 4 (wave B, spec §7.4)", () => {
  /** Dice that show these faces, draw by draw; the last repeats. */
  const faces = (...shown: number[]) => (dice: { count: number; sides: number }) => {
    let i = 0;
    return () => (shown[Math.min(i++, shown.length - 1)]! - 0.5) / dice.sides;
  };

  it("asks once, after the statuses' rerolls, with the throw the player sees", () => {
    const seen: unknown[] = [];
    // «Удача» rerolls a 1: the window shows the throw after it.
    const s = statuses({ afterDice: { rerollValues: [1] } });
    const turn = play({
      hooks: s.hooks,
      diceRng: faces(1, 3),
      react: (view) => {
        seen.push({ faces: [...view.faces], throws: view.throws.map((t) => [...t]), outcome: view.outcome, dice: view.dice });
        return null;
      },
    });
    expect(seen).toEqual([{ faces: [3], throws: [[3]], outcome: "passed", dice: { count: 1, sides: 6 } }]);
    expect(turn.reaction).toBeNull();
    expect(turn.diceResults).toEqual([3]);
    expect(turn.movedTo).toBe(13);
  });

  it("a throw again replaces the throw before anything reads it: the move, the hooks, the cell", () => {
    const s = statuses();
    const turn = play({ hooks: s.hooks, diceRng: faces(2, 6), react: () => ({ reroll: true, bestOfTwo: false, rerollValues: [], resultDelta: 0, resultCap: null }) });
    expect(turn.reaction).toEqual({ before: [2], thrown: [[6]], after: [6], result: { before: 2, after: 6 } });
    expect(turn.diceResults).toEqual([6]);
    expect(turn.throws).toEqual([[2], [6]]);
    expect(turn.movedTo).toBe(16);
    expect(s.calls.find((c) => c.hook === "afterMovement")?.turn.diceResults).toEqual([6]);
  });

  it("its result modifiers join the statuses' at step 5", () => {
    // «Тяжёлые ботинки»: −2; the elixir: +1 — a 4 moves 3.
    const s = statuses({ afterDice: { resultDelta: -2 } });
    const turn = play({ hooks: s.hooks, react: () => ({ reroll: false, bestOfTwo: false, rerollValues: [], resultDelta: 1, resultCap: null }) });
    // No new throw: the faces stand, the result moves.
    expect(turn.reaction).toEqual({ before: [4], thrown: [], after: [4], result: { before: 2, after: 3 } });
    expect(turn.result).toBe(3);
    expect(turn.movedTo).toBe(13);
  });

  it("the better of two keeps the first when the second is worse: both throws are told", () => {
    const turn = play({ diceRng: faces(5, 2), react: () => ({ reroll: false, bestOfTwo: true, rerollValues: [], resultDelta: 0, resultCap: null }) });
    expect(turn.reaction).toEqual({ before: [5], thrown: [[2]], after: [5], result: { before: 5, after: 5 } });
    expect(turn.throws).toEqual([[5], [2]]);
  });

  it("no answer, no reaction: the turn plays straight through", () => {
    expect(play({ react: () => null }).reaction).toBeNull();
    expect(play().reaction).toBeNull();
  });
});

const STOP_CONFIG: SeasonConfig = { ...CONFIG, iee: { ...CONFIG.iee, enabled: true, tacticalStops: true } };

describe("playTurn — crossroads", () => {
  const config: SeasonConfig = {
    ...STOP_CONFIG,
    board: { ...CONFIG.board, crossroads: true, bypasses: true },
    dice: { ...CONFIG.dice, dropDiceCount: 1 },
  };
  const cellAt = board({
    3: { cellType: "bonus", config: { amount: 4 } },
    4: { cellType: "penalty", config: { amount: 3 } },
    7: { cellType: "penalty", config: { amount: 2 } },
    8: { cellType: "event", config: {} },
  });
  const main = { config, position: 0, cellAt };
  const shortcut = { ...main, bypass: "fork:2" };
  const dropped = { rollSeq: 5, outcome: "dropped" } as const;

  it("only enters a lane after crossing the fork and resolves its actual landing", () => {
    const roll = (face: number, bypass?: string) => play({ ...main, bypass, diceRng: showing(face) });
    expect(roll(2, "fork:2")).toEqual(roll(2));
    expect(roll(3)).toMatchObject({ movedTo: 3, wheel: "positive", finalBalance: 9 });
    expect(roll(3, "fork:2")).toMatchObject({ movedTo: 7, wheel: "negative", finalBalance: 3, bypassed: false });
    expect(roll(3, "3:4")).toEqual(roll(3));
    expect(roll(3, "fork:17")).toEqual(roll(3));
    expect(roll(4, "fork:2").landed?.cellType).toBe("event");
    expect(roll(6, "fork:2").segments).toEqual([
      { kind: "walk", from: 0, to: 2, steps: 2 },
      { kind: "walk", from: 2, to: 7, steps: 1 },
      { kind: "walk", from: 7, to: 10, steps: 3 },
    ]);
  });

  it("stays on the current lane and walks back along it on a drop", () => {
    expect(play({ ...main, position: 5, diceRng: showing(2) }).segments).toEqual([
      { kind: "walk", from: 5, to: 6, steps: 1 },
      { kind: "walk", from: 6, to: 9, steps: 1 },
    ]);
    expect(play({ ...main, position: 7, diceRng: showing(2) }).movedTo).toBe(9);
    expect(play({ ...main, position: 8, turn: dropped, diceRng: showing(3) }).segments).toEqual([
      { kind: "walk", from: 8, to: 7, steps: -1 },
      { kind: "walk", from: 7, to: 2, steps: -1 },
      { kind: "walk", from: 2, to: 1, steps: -1 },
    ]);
    expect(play({ ...main, position: 9, turn: dropped, diceRng: showing(1) }).movedTo).toBe(6);
  });

  it("uses the corrected roll and actual board positions for hooks, even when direction changes", () => {
    const s = statuses({ afterMovement: { stepsDelta: 1 } });
    const result = play({
      ...shortcut, hooks: s.hooks,
      react: () => ({ reroll: false, bestOfTwo: false, rerollValues: [], resultDelta: -1, resultCap: null }),
    });
    expect(result).toMatchObject({ result: 3, movedTo: 8 });
    expect(s.calls.find((c) => c.hook === "afterMovement")?.turn.toPosition).toBe(7);
    expect(s.calls.find((c) => c.hook === "beforeCellEffect")?.turn.toPosition).toBe(8);
    const reverse = statuses({ afterDice: { reverseLowerHalf: true } });
    expect(play({ ...shortcut, hooks: reverse.hooks, turn: dropped })).toMatchObject({ direction: "forward", movedTo: 4 });
    expect(play({ ...shortcut, hooks: reverse.hooks, position: 7, diceRng: showing(1) })).toMatchObject({ direction: "back", movedTo: 2 });
  });

  it("spends a tactical stop only when the chosen course would actually pass the target", () => {
    const move = { ...main, position: 5, diceRng: showing(3) };
    expect(play({ ...move, stopAt: 7 })).toMatchObject({ movedTo: 10, stoppedByChoice: false });
    expect(play({ ...move, stopAt: 9 })).toMatchObject({ movedTo: 9, stoppedByChoice: true });
    expect(play({ ...move, stopAt: 10 })).toMatchObject({ movedTo: 10, stoppedByChoice: false });
    expect(play({ ...move, position: 7, stopAt: 8 })).toMatchObject({ movedTo: 8, stoppedByChoice: true });
    expect(play({ ...shortcut, stopAt: 3 })).toMatchObject({ movedTo: 3, stoppedByChoice: true });
  });

  it("shortens an overshooting roll from the actual route edge in either direction", () => {
    const forward = statuses({ afterMovement: { stepsDelta: -1 } });
    const backward = statuses({ afterMovement: { stepsDelta: 1 } });
    const extended = { ...config, board: { ...config.board, size: 41 } };
    expect(play({ ...main, config: extended, position: 36, hooks: forward.hooks }).movedTo).toBe(39);
    expect(forward.calls.find((c) => c.hook === "afterMovement")?.turn.toPosition).toBe(40);
    expect(play({ ...main, position: 7, turn: dropped, hooks: backward.hooks }).movedTo).toBe(1);
    expect(backward.calls.find((c) => c.hook === "afterMovement")?.turn.toPosition).toBe(0);
  });

  it("resolves numeric pushes along the lane and absolute teleports directly", () => {
    const move = { ...main, position: 5, diceRng: showing(1) };
    const effect = (cfg: Record<string, unknown>) => board({ 6: { cellType: "custom", config: cfg } });
    expect(play({ ...move, cellAt: effect({ effectKey: "bonus", steps: 1 }) })).toMatchObject({ movedTo: 6, finalPosition: 9 });
    expect(play({ ...move, cellAt: effect({ effectKey: "teleport", target: 7 }) })).toMatchObject({ movedTo: 6, finalPosition: 7 });
    expect(play({ ...shortcut, diceRng: showing(3), cellAt: board({ 7: { cellType: "penalty", config: { steps: 1 } } }) }))
      .toMatchObject({ movedTo: 7, finalPosition: 2 });
  });

  it("does not enter any intermediate cell on cancellation or an explicit destination", () => {
    const input = { ...shortcut, objectAt: () => { throw new Error("unexpected walk"); } };
    expect(play({ ...input, hooks: statuses({ afterMovement: { cancelMove: true } }).hooks }))
      .toMatchObject({ movedTo: 0, landed: null, segments: [] });
    expect(play({ ...input, hooks: statuses({ afterMovement: { forcedPosition: 3 } }).hooks }))
      .toMatchObject({ movedTo: 3, wheel: "positive", segments: [{ kind: "relocate", from: 0, to: 3, steps: 0 }] });
  });

  it("lets a spring extend the same lane through a second junction and checks only visited objects", () => {
    const visited: number[] = [];
    const result = play({
      ...shortcut, diceRng: showing(1),
      objectAt: (position) => {
        visited.push(position);
        if (position === 1) return {
          instanceId: "spring",
          enter: (turn) => {
            expect(turn.toPosition).toBe(1);
            return { stop: false, push: 0, spin: null, extend: 100_000 };
          },
        };
        return null;
      },
    });
    expect(visited.slice(0, 6)).toEqual([1, 2, 7, 8, 9, 10]);
    expect(visited.filter((p) => p > 17 && p <= 24)).toEqual([18, 19, 20, 21, 24]);
    expect(result.segments.reduce((count, s) => count + s.steps, 0)).toBe(visited.length);
    expect(result.finalPosition).toBe(39);
  });

  it("honours a trap on the chosen lane before landing, including a push back across the junction", () => {
    const turn = play({
      ...shortcut,
      objectAt: (n) => (n === 3 || n === 7)
        ? { instanceId: String(n), enter: () => ({ stop: true, extend: 0, push: -1, spin: "negative" }) }
        : null,
    });
    expect(turn.objects.map((o) => o.position)).toEqual([7]);
    expect(turn).toMatchObject({ movedTo: 2, landed: null, wheel: "negative" });
    expect(turn.segments.at(-1)).toEqual({ kind: "push", from: 7, to: 2, steps: 0 });
  });
});

function planned(over: Partial<PlayTurnInput> = {}) {
  return play({ config: STOP_CONFIG, stopAt: 12, ...over });
}

describe("playTurn — tactical stops", () => {
  it("shortens the walk without changing the throw, then resolves the chosen cell", () => {
    const s = statuses();
    const turn = planned({
      hooks: s.hooks,
      cellAt: board({ 12: { cellType: "bonus", config: { amount: 2 } } }),
    });
    expect(turn).toMatchObject({
      stoppedByChoice: true, diceResults: [4], result: 4, movedTo: 12, finalPosition: 12,
      moveLedger: { delta: 2, reason: "bonus" }, finalBalance: 7, wheel: "positive",
    });
    expect(turn.segments).toEqual([{ kind: "walk", from: 10, to: 12, steps: 2 }]);
    expect(s.calls.find((c) => c.hook === "onOutcome")?.turn.toPosition).toBe(12);
  });

  it("records the walk to the target separately from a teleport to the finish", () => {
    const turn = planned({ cellAt: board({
      12: { cellType: "teleport", config: { target: 39 } },
      39: { cellType: "finish", config: {} },
    }) });
    expect(turn).toMatchObject({ stoppedByChoice: true, movedTo: 12, finalPosition: 39, reachedFinish: true });
    expect(turn.segments).toEqual([
      { kind: "walk", from: 10, to: 12, steps: 2 },
      { kind: "teleport", from: 12, to: 39, steps: 0 },
    ]);
  });

  it.each([1, 2])("keeps the charge on a short or exact throw of %d", (face) => {
    expect(planned({ diceRng: showing(face) })).toMatchObject({ stoppedByChoice: false, movedTo: 10 + face });
  });

  it("checks the distance after a reaction and all step modifiers", () => {
    const react = () => ({ reroll: false, bestOfTwo: false, rerollValues: [], resultDelta: -2, resultCap: null });
    expect(planned({ react })).toMatchObject({ stoppedByChoice: false, movedTo: 12 });
    const longer = statuses({ afterMovement: { stepsDelta: 1 } });
    expect(planned({ react, hooks: longer.hooks })).toMatchObject({ stoppedByChoice: true, movedTo: 12 });
    const shorter = statuses({ afterMovement: { stepsDelta: -3 } });
    expect(planned({ hooks: shorter.hooks })).toMatchObject({ stoppedByChoice: false, movedTo: 11 });
  });

  it("ignores an absent or invalid target, including a missing cell and a finish", () => {
    for (const stopAt of [undefined, 9, 10, 11.5, 39, 40, NaN]) {
      expect(planned({ stopAt })).toMatchObject({ stoppedByChoice: false, movedTo: 14 });
    }
    expect(planned({ cellAt: () => null })).toMatchObject({ stoppedByChoice: false, movedTo: 14 });
    const finish = board({ 12: { cellType: "finish", config: {} } });
    expect(planned({ cellAt: finish })).toMatchObject({ stoppedByChoice: false, movedTo: 14 });
  });

  it("keeps the ordinary turn when either feature is off or the board loops", () => {
    for (const config of [
      { ...STOP_CONFIG, iee: { ...STOP_CONFIG.iee, enabled: false } },
      { ...STOP_CONFIG, iee: { ...STOP_CONFIG.iee, tacticalStops: false } },
      { ...STOP_CONFIG, board: { ...STOP_CONFIG.board, loop: true } },
    ]) {
      expect(planned({ config })).toEqual(play({ config }));
    }
  });

  it("requires a regular forward pass even when a direction rule turns a drop forward", () => {
    const hooks = statuses({ afterDice: { reverseLowerHalf: true } }).hooks;
    const drop = planned({ hooks, turn: { outcome: "dropped", rollSeq: 5 } });
    expect(drop).toMatchObject({ direction: "forward", stoppedByChoice: false, movedTo: 18 });
    expect(planned({ hooks, diceRng: showing(2) })).toMatchObject({ direction: "back", stoppedByChoice: false, movedTo: 8 });
    const forced = statuses({ afterMovement: { forcedPosition: 18 } });
    expect(planned({ hooks: forced.hooks })).toMatchObject({ stoppedByChoice: false, movedTo: 18 });
    const cancelled = statuses({ afterMovement: { cancelMove: true } });
    expect(planned({ hooks: cancelled.hooks })).toMatchObject({ stoppedByChoice: false, movedTo: 10, landed: null });
  });
});

describe("playTurn — objects on the way (wave D, spec §7.7)", () => {
  /** An object that answers every move the same way and remembers what it was told. */
  function object(instanceId: string, answer: Partial<ObjectAnswer> = {}) {
    const told: HookTurnContext[] = [];
    const it: TurnObject = {
      instanceId,
      enter: (turn) => {
        told.push(turn);
        return { stop: false, push: 0, extend: 0, spin: null, ...answer };
      },
    };
    return Object.assign(it, { told });
  }
  const standing = (objects: Record<number, TurnObject>) => (position: number) => objects[position] ?? null;

  it.each([11, 12])("an object stopping the walk at %d takes precedence over a tactical stop", (at) => {
    const trap = object("trap", { stop: true, push: -1, spin: "negative" });
    const turn = planned({ objectAt: standing({ [at]: trap }) });
    expect(turn).toMatchObject({ stoppedByChoice: false, movedTo: at - 1, landed: null, wheel: "negative" });
    expect(trap.told).toHaveLength(1);
  });

  it.each([11, 12])("a spring at %d can turn an exact landing into a tactical stop", (at) => {
    const spring = object("spring", { extend: 2 });
    const beyond = object("beyond", { stop: true });
    const turn = planned({ diceRng: showing(2), objectAt: standing({ [at]: spring, 13: beyond }) });
    expect(turn).toMatchObject({ stoppedByChoice: true, movedTo: 12, landed: { position: 12 } });
    expect(spring.told).toHaveLength(1);
    expect(beyond.told).toHaveLength(0);
  });

  it("counts complete laps in either direction and stops at the first object on the path", () => {
    const config = { ...CONFIG, board: { ...CONFIG.board, size: 4, loop: true } };
    expect(play({ position: 1, config }).segments).toEqual([{ kind: "walk", from: 1, to: 1, steps: 4 }]);
    const backwards = play({ position: 1, config, turn: { outcome: "dropped", rollSeq: 1 } });
    expect(backwards.segments).toEqual([{ kind: "walk", from: 1, to: 1, steps: -8 }]);
    const intercepted = play({ position: 1, config, objectAt: standing({ 3: object("mine", { stop: true, push: -1 }) }) });
    expect(intercepted.segments).toEqual([
      { kind: "walk", from: 1, to: 3, steps: 2 },
      { kind: "push", from: 3, to: 2, steps: 0 },
    ]);
    expect(intercepted.landed).toBeNull();
  });

  it("checks at most one orbit of objects for a very long move", () => {
    const config = { ...CONFIG, board: { ...CONFIG.board, size: 5, loop: true } };
    let lookups = 0;
    const spring = object("spring", { extend: 100_000 });
    const turn = play({
      position: 1, config, objectAt: (position) => {
        lookups += 1;
        return position === 2 ? spring : null;
      },
    });
    expect(lookups).toBe(5);
    expect(spring.told).toHaveLength(1);
    expect(turn.segments).toEqual([{ kind: "walk", from: 1, to: 0, steps: 100_004 }]);
  });

  it("the first object on the way stops the move there: no landing, no cell hooks, no wheel", () => {
    const mine = object("mine", { stop: true });
    const s = statuses();
    const turn = play({ hooks: s.hooks, objectAt: standing({ 12: mine, 13: object("behind", { stop: true }) }), cellAt: board({ 12: { cellType: "penalty", config: { amount: 3 } } }) });
    expect(turn.movedTo).toBe(12);
    expect(turn.finalPosition).toBe(12);
    expect(turn.landed).toBeNull();
    expect(turn.wheel).toBeNull();
    expect(turn.finalBalance).toBe(5);
    expect(turn.objects).toEqual([{ instanceId: "mine", position: 12, answer: { stop: true, push: 0, extend: 0, spin: null } }]);
    expect(s.asked()).not.toContain("beforeCellEffect");
    expect(s.asked()).not.toContain("afterCellEffect");
  });

  it("a stop pushes the mover on from the object's cell — back no further than the start", () => {
    expect(play({ objectAt: standing({ 12: object("snare", { stop: true, push: -3 }) }) }).finalPosition).toBe(9);
    expect(play({ position: 1, objectAt: standing({ 2: object("snare", { stop: true, push: -5 }) }) }).finalPosition).toBe(0);
    const pushed = play({ objectAt: standing({ 11: object("snare", { stop: true, push: 2 }) }) });
    expect(pushed.segments).toEqual([
      { kind: "walk", from: 10, to: 11, steps: 1 },
      { kind: "push", from: 11, to: 13, steps: 0 },
    ]);
    expect(pushed.finalPosition).toBe(13);
    // A push is no walk: nothing on its way acts, and no cell fires where it ends.
    expect(pushed.landed).toBeNull();
  });

  it("a stop may spin a wheel in place of the cell", () => {
    const turn = play({ objectAt: standing({ 13: object("pit", { stop: true, spin: "negative" }) }), cellAt: board({ 13: { cellType: "bonus", config: { amount: 2 } } }) });
    expect(turn.wheel).toBe("negative");
    expect(turn.finalBalance).toBe(5);
  });

  it("an object on the cell the move ends on acts too; one on the start or past the end is not met", () => {
    const start = object("start", { stop: true });
    const past = object("past", { stop: true });
    const end = object("end", { push: 0 });
    const turn = play({ objectAt: standing({ 10: start, 14: end, 15: past }) });
    expect(turn.objects.map((o) => o.instanceId)).toEqual(["end"]);
    expect(turn.finalPosition).toBe(14);
    expect(turn.landed).toEqual({ position: 14, cellType: "normal", config: {} });
    expect(start.told).toEqual([]);
    expect(past.told).toEqual([]);
  });

  it("a longer move goes on: its cells are added, and the landing fires where it ends", () => {
    const spring = object("spring", { extend: 2 });
    const turn = play({ objectAt: standing({ 12: spring }), cellAt: board({ 16: { cellType: "bonus", config: { amount: 2 } } }) });
    expect(turn.movedTo).toBe(16);
    expect(turn.landed?.position).toBe(16);
    expect(turn.wheel).toBe("positive");
    expect(turn.objects).toEqual([{ instanceId: "spring", position: 12, answer: { stop: false, push: 0, extend: 2, spin: null } }]);
  });

  it("the objects met first act first, each once, until one stops the move", () => {
    const turn = play({ objectAt: standing({ 11: object("a", { extend: 1 }), 13: object("b"), 15: object("c", { stop: true }), 16: object("d", { stop: true }) }) });
    expect(turn.objects.map((o) => [o.instanceId, o.position])).toEqual([
      ["a", 11],
      ["b", 13],
      ["c", 15],
    ]);
    expect(turn.finalPosition).toBe(15);
  });

  it("a move back walks back through the objects", () => {
    const turn = play({ turn: { rollSeq: 5, outcome: "dropped" }, objectAt: standing({ 5: object("mine", { stop: true }), 12: object("ahead", { stop: true }) }) });
    expect(turn.movedTo).toBe(5);
    expect(turn.objects.map((o) => o.instanceId)).toEqual(["mine"]);
  });

  it("a cancelled move walks nowhere", () => {
    const mine = object("mine", { stop: true });
    const turn = play({ hooks: statuses({ afterMovement: { cancelMove: true } }).hooks, objectAt: standing({ 11: mine }) });
    expect(turn.segments).toEqual([]);
    expect(turn.objects).toEqual([]);
    expect(mine.told).toEqual([]);
    expect(turn.finalPosition).toBe(10);
  });

  it("tells the object what the turn knows: the roll, the outcome, the dice and the move", () => {
    const mine = object("mine", { stop: true });
    play({ objectAt: standing({ 12: mine }) });
    expect(mine.told[0]).toMatchObject({ rollSeq: 5, outcome: "passed", diceResults: [4], diceCount: 1, diceSides: 6, fromPosition: 10, toPosition: 14 });
  });
});

describe("walkPath — the move's walk (wave D, spec §7.7)", () => {
  const turn: HookTurnContext = { rollSeq: 1, outcome: "passed" };
  const loop = { ...DEFAULT_SEASON_CONFIG.board, size: 10, loop: true };
  const line = { ...DEFAULT_SEASON_CONFIG.board, size: 10, loop: false };
  const meets = (cells: number[], answer: Partial<ObjectAnswer> = {}) => {
    const met: number[] = [];
    return {
      met,
      objectAt: (position: number): TurnObject | null =>
        cells.includes(position)
          ? {
              instanceId: `o${position}`,
              enter: () => {
                met.push(position);
                return { stop: false, push: 0, extend: 0, spin: null, ...answer };
              },
            }
          : null,
    };
  };

  it("crosses a looping board's seam, both ways", () => {
    const forward = meets([9, 0, 1]);
    expect(walkPath({ from: 8, to: 1, back: false, board: loop, cancelled: false, objectAt: forward.objectAt, turn }).end).toBe(1);
    expect(forward.met).toEqual([9, 0, 1]);
    const back = meets([0, 9]);
    walkPath({ from: 1, to: 8, back: true, board: loop, cancelled: false, objectAt: back.objectAt, turn });
    expect(back.met).toEqual([0, 9]);
  });

  it("a longer move on a board that does not loop ends at its edge", () => {
    const spring = meets([8], { extend: 5 });
    expect(walkPath({ from: 7, to: 9, back: false, board: line, cancelled: false, objectAt: spring.objectAt, turn }).end).toBe(9);
  });

  it("an object is met once, however far a longer move goes", () => {
    const spring = meets([3], { extend: 20 });
    const walk = walkPath({ from: 2, to: 4, back: false, board: loop, cancelled: false, objectAt: spring.objectAt, turn });
    expect(spring.met).toEqual([3]);
    expect(walk.fired).toHaveLength(1);
    expect(walk.end).toBe(4 + 20 - 10 * 2);
  });

  it("no objects, no move or a cancelled move: the walk ends where the move does", () => {
    expect(walkPath({ from: 2, to: 5, back: false, board: line, cancelled: false, turn })).toEqual({ end: 5, steps: 3, stoppedAt: null, stoppedByChoice: false, push: 0, spin: null, fired: [] });
    expect(walkPath({ from: 2, to: 2, back: false, board: line, cancelled: false, objectAt: meets([2]).objectAt, turn }).fired).toEqual([]);
    expect(walkPath({ from: 2, to: 5, back: false, board: line, cancelled: true, objectAt: meets([3]).objectAt, turn }).fired).toEqual([]);
  });
});

