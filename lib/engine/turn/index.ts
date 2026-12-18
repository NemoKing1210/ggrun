/**
 * One resolved turn's arithmetic: the dice, the move, the landing cell and the
 * points they move, with the holder's statuses consulted at every hook
 * (docs/IEE_CONSTRUCTOR_SPEC.md §7.1).
 *
 * Pure. The caller loads the holder's statuses once, passes their dispatch in
 * as `hooks`, and writes what comes back. The game's turn
 * (`applyResolvedTurn`) and the simulations — entry scenarios and the sandbox
 * (spec §5.5, §10.5) — all play their turns through this function, so what a
 * scenario proves is the turn players get, not a copy of it.
 */
import { applyCellEffect } from "../board/cell-effects";
import { findBypass } from "../board/bypass";
import { forkWalk, landingDestination } from "../board/forks";
import { canStopAt, tacticalStopsEnabled } from "../board/tactical-stops";
import {
  applyMovementModifiers,
  diceResult,
  finishThrow,
  modifiedDice,
  normalizePosition,
  resolveMovement,
} from "../board/movement";
import { rollDice } from "../dice";
import type { ObjectAnswer } from "../iee/dsl/runtime";
import type { TurnHook } from "../iee/resolve/live";
import { applyReaction, withReaction, type ReactionRules, type ReactionView } from "./reaction";

export * from "./reaction";
import type { CellLike, HookTurnContext, IeeModifiers, JourneySegment, Polarity, SeasonConfig } from "../types";

/** A board cell as the turn reads it. */
export type TurnCell = Pick<CellLike, "position" | "cellType" | "config">;

/** A board object as the turn's walk meets it (wave D, spec §6.18, §7.7). */
export interface TurnObject {
  instanceId: string;
  /** What it does to the mover — its rules at `onObjectEntered` — asked as the walk enters its cell. */
  enter: (turn: HookTurnContext) => ObjectAnswer;
}

/** An object that acted on the turn's move, in the order the walk met them. */
export interface FiredObject {
  instanceId: string;
  position: number;
  answer: ObjectAnswer;
}

export interface PlayTurnInput {
  /** Persisted on the game before reporting. Never inferred from the outcome. */
  maxDifficulty?: boolean;
  /** Where the holder stands and what they hold before the turn. */
  position: number;
  balancePoints: number;
  streakPass: number;
  streakDrop: number;
  config: SeasonConfig;
  /** What every hook reads: the roll being resolved and how it went. */
  turn: { rollSeq: number; outcome: "passed" | "dropped" };
  /** The cell at a position; null where there is none (a season without a board). */
  cellAt: (position: number) => TurnCell | null;
  /** A target the player armed before the throw, backed by an available charge. */
  stopAt?: number;
  /** The bypass pair or junction chosen before the dice, verified again on replay. */
  bypass?: string;
  /** The holder's statuses at one hook — loaded once, queried per hook. */
  hooks: (hook: TurnHook, turn: HookTurnContext) => IeeModifiers;
  /**
   * The dice's randomness, server-side only. It is asked for once the dice are
   * composed, so a simulation can choose the faces.
   */
  diceRng: (dice: { count: number; sides: number }) => () => number;
  /**
   * The reaction window (wave B, spec §7.4): asked once, after step 3, with
   * the throw — what it answers acts at step 4. None, or null: the turn plays
   * straight through.
   */
  react?: (view: ReactionView) => ReactionRules | null;
  /**
   * The board object standing on a cell, if any (wave D, spec §7.7): the move
   * walks to where it ends and the objects on its way act. None: no objects.
   */
  objectAt?: (position: number) => TurnObject | null;
}

export interface LedgerLine {
  delta: number;
  reason: string;
}

export interface PlayedTurn {
  /** The dice thrown, after `beforeMovement`. */
  dice: { count: number; sides: number };
  /** The faces that counted (spec §7.2, after the rerolls and a best- or worst-of-two). */
  diceResults: number[];
  /** Every throw in order, each after its rerolls: one, or two for a best- or worst-of-two, then a reaction's. */
  throws: number[][];
  /**
   * What a reaction did at step 4 (wave B, §7.4): the faces it was used on,
   * the throws it made, the faces that counted, and the dice result before and
   * after it; null for none.
   */
  reaction: { before: number[]; thrown: number[][]; after: number[]; result: { before: number; after: number } } | null;
  /** The dice result after the result modifiers — what the move is made of. */
  result: number;
  /** A direction rule's verdict; null when the outcome decided the direction. */
  direction: "back" | "forward" | null;
  /**
   * Where the move leaves the token before the landing cell acts — its dice and
   * step modifiers, then the objects on its way (wave D): a stop, a push, a
   * longer move.
   */
  movedTo: number;
  /** Actual travel before and after the landing. Object pushes do not enter intervening cells. */
  segments: JourneySegment[];
  /** The objects that acted on the move, in the order the walk met them (wave D, spec §7.7). */
  objects: FiredObject[];
  /** `noMove`: the token stays, so no cell fires and no wheel spins. */
  moveCancelled: boolean;
  /** Spend a stop charge only when the chosen cell shortened the walk. */
  stoppedByChoice: boolean;
  /** The cell the move ended on; null when it was cancelled or there is no board. */
  landed: TurnCell | null;
  bypassed: boolean;
  /** A status vetoed the landing cell (`skipCellEffect`). */
  cellAbsorbed: boolean;
  /** Where the turn leaves the token — a teleport cell may move it again. */
  finalPosition: number;
  /** Points after the move, its cell and `afterCellEffect`: the move's own ledger line. */
  moveBalance: number;
  moveLedger: LedgerLine | null;
  /** `onOutcome`, then `onTick` — each moves points on a ledger line of its own. */
  later: (LedgerLine & { hook: "onOutcome" | "onTick"; balance: number })[];
  /** Points when the turn is over. */
  finalBalance: number;
  newStreakPass: number;
  newStreakDrop: number;
  /** The wheel this landing spins; null when it spins none or a status absorbed it. */
  wheel: Polarity | null;
  /**
   * The wheels spun once more this turn, after the landing's own (wave B,
   * `extraSpin`, spec §6.12): asked for at `afterCellEffect` and `onOutcome`, in order.
   */
  extraWheels: Polarity[];
  /** The token ends on the finish cell. */
  reachedFinish: boolean;
}

/** Cell types that spin a wheel, and the pool each draws from. */
export function polarityForCell(cellType: string | null): Polarity | null {
  if (cellType === "bonus") return "positive";
  if (cellType === "penalty") return "negative";
  return null;
}

function plannedStop(input: PlayTurnInput, back: boolean, afterMove: IeeModifiers): number | undefined {
  const { config, stopAt } = input;
  if (!tacticalStopsEnabled(config)) return;
  if (input.turn.outcome !== "passed" || back || afterMove.cancelMove || afterMove.forcedPosition !== null) return;
  if (!canStopAt(stopAt, input.position, config.board.size - 1)) return;
  const cell = input.cellAt(stopAt);
  if (cell && cell.cellType !== "finish") return stopAt;
}

/** Each edge crossing a gap in cell numbers is one real step, never a walk via the other lane. */
function routeSegments(from: number, route: readonly number[], steps: number): JourneySegment[] {
  const segments: JourneySegment[] = [];
  for (const to of route.slice(0, Math.abs(steps))) {
    const last = segments.at(-1);
    if (last && last.to - last.from === last.steps && Math.abs(to - from) === 1) {
      last.to = to;
      last.steps += to - from;
    } else {
      segments.push({ kind: "walk", from, to, steps: Math.sign(to - from) });
    }
    from = to;
  }
  return segments;
}

export function playTurn(input: PlayTurnInput): PlayedTurn {
  const { config, turn } = input;

  // The dice pipeline (spec §7.2). 1 — composition: the season's dice and
  // what `beforeMovement` makes of them.
  const beforeMove = input.hooks("beforeMovement", turn);
  const dice = modifiedDice(config.dice, turn.outcome, beforeMove);
  const rng = input.diceRng(dice);
  // 2 — the throw, server randomness only.
  const first = rollDice(dice.count, dice.sides, rng);
  // 3 and 5 — what the statuses make of the throw: faces thrown again, a
  // second throw, the result's additions and cap, its sign.
  const afterDice = input.hooks("afterDice", {
    ...turn,
    diceResults: first,
    diceCount: dice.count,
    diceSides: dice.sides,
  });
  const shown = finishThrow(first, dice, turn.outcome, rng, afterDice);
  // 4 — the reaction window (wave B): the holder may act on the throw they see.
  const view: ReactionView = { outcome: turn.outcome, dice, faces: shown.faces, throws: shown.throws, rules: afterDice };
  const reaction = input.react?.(view) ?? null;
  const thrown = reaction ? applyReaction(view, reaction, rng) : shown;
  const result = diceResult(thrown.faces, dice.sides, reaction ? withReaction(afterDice, reaction) : afterDice);
  // 6 — the move the result makes, before the step modifiers.
  const raw = resolveMovement({
    maxDifficulty: input.maxDifficulty,
    currentPosition: input.position,
    balancePoints: input.balancePoints,
    outcome: turn.outcome,
    streakPass: input.streakPass,
    streakDrop: input.streakDrop,
    config,
    rng,
    modifiers: beforeMove,
    dice: { faces: thrown.faces, result: result.result, direction: result.direction },
  });

  const back = result.direction === null ? turn.outcome === "dropped" : result.direction === "back";
  // Keep distance separate from cell numbers. A spring may extend the move all the
  // way to the edge, so resolve the lane once for the whole stretch ahead.
  const crossroads = config.board.crossroads && !config.board.loop;
  const choice = turn.outcome === "passed" && !back && input.stopAt === undefined ? input.bypass : undefined;
  const route = crossroads
    ? forkWalk(config.board, input.position, back ? -config.board.size : config.board.size, choice)
    : undefined;
  const onRoute = (linear: number) => route
    ? route[Math.min(route.length, Math.abs(linear - input.position)) - 1] ?? input.position
    : linear;
  const afterMove = input.hooks("afterMovement", {
    ...turn,
    diceResults: raw.diceResults,
    diceCount: dice.count,
    diceSides: dice.sides,
    fromPosition: input.position,
    toPosition: onRoute(raw.newPosition),
    balancePoints: raw.newBalancePoints,
  });
  // The normal movement pipeline clips to the board edge before applying a
  // step modifier. On a branching course that edge can be fewer steps away.
  const bounded = route && Math.abs(raw.signedSteps) > route.length
    ? { ...raw, newPosition: input.position + (back ? -route.length : route.length) }
    : raw;
  const moved = applyMovementModifiers(bounded, afterMove, config.board, input.position);
  const moveCancelled = afterMove.cancelMove;

  // 7 — the path (wave D, spec §7.7): the move walks to where it ends, and the
  // objects on its way act. An object can prevent the landing. A tactical stop keeps it.
  // Position overrides specify a destination only. A regular move also knows the full
  // distance behind its wrapped destination, including complete circuits of the board.
  const directedSteps = (back ? -1 : 1) * (raw.signedSteps + moved.positionAdjustment);
  const hasLoopDistance = config.board.loop && afterMove.forcedPosition === null && directedSteps >= 0;
  const direct = !!crossroads && afterMove.forcedPosition !== null;
  const destinationPosition = direct ? moved.newPosition : onRoute(moved.newPosition);
  const walk = walkPath({
    from: input.position,
    to: destinationPosition,
    back,
    board: config.board,
    route: route && { cells: route, distance: Math.abs(moved.newPosition - input.position) },
    distance: hasLoopDistance ? directedSteps : undefined,
    cancelled: moveCancelled || direct,
    stopAt: plannedStop(input, back, afterMove),
    objectAt: input.objectAt,
    turn: {
      ...turn,
      diceResults: moved.diceResults,
      diceCount: dice.count,
      diceSides: dice.sides,
      fromPosition: input.position,
      toPosition: destinationPosition,
      balancePoints: moved.newBalancePoints,
    },
  });

  // A push is no walk: it moves the mover from the object's cell, back no further than the start (§6.18).
  let finalPosition = walk.end;
  if (walk.stoppedAt !== null) {
    finalPosition = crossroads
      ? forkWalk(config.board, walk.stoppedAt, walk.push).at(-1) ?? walk.stoppedAt
      : normalizePosition(Math.max(0, walk.stoppedAt + walk.push), config.board);
  }
  const movedTo = finalPosition;
  const segments: JourneySegment[] = route ? routeSegments(input.position, route, walk.steps) : [];
  if (!route && walk.steps !== 0) {
    segments.push({ kind: "walk", from: input.position, to: walk.end, steps: walk.steps });
  } else if (!walk.steps && walk.end !== input.position) {
    // An explicit position can take precedence even when the regular move was cancelled.
    segments.push({ kind: "relocate", from: input.position, to: walk.end, steps: 0 });
  }
  if (movedTo !== walk.end) segments.push({ kind: "push", from: walk.end, to: movedTo, steps: 0 });
  let balance = moved.newBalancePoints;
  let ledgerDelta = 0;
  let ledgerReason: string | undefined;
  let cellAbsorbed = false;
  const extraWheels: Polarity[] = [];

  // A cell fires only at the end of a move: a cancelled one lands nowhere, nor does one an object stopped.
  const destination = moveCancelled || walk.stoppedAt !== null ? null : input.cellAt(finalPosition);
  const lane = !crossroads && input.bypass && input.stopAt === undefined && turn.outcome === "passed" && !back &&
    afterMove.forcedPosition === null && destination
    ? findBypass(config.board, { ...config.dice, ...config.points }, input.position, input.balancePoints, input.cellAt)
    : undefined;
  const bypassed = !!lane && lane.key === input.bypass && (finalPosition === lane.bonus || finalPosition === lane.penalty);
  const landed: TurnCell | null = bypassed ? { position: finalPosition, cellType: "normal", config: {} } : destination;
  if (landed) {
    const cellTurn: HookTurnContext = {
      ...turn,
      diceResults: moved.diceResults,
      diceCount: dice.count,
      diceSides: dice.sides,
      fromPosition: input.position,
      toPosition: finalPosition,
      balancePoints: balance,
      cellType: landed.cellType,
      cellConfig: landed.config,
    };

    // A ward absorbs the landing here, before it is ever applied.
    const beforeCell = input.hooks("beforeCellEffect", cellTurn);
    if (!beforeCell.skipCellEffect) {
      const effect = applyCellEffect(landed, finalPosition, balance);
      const key = typeof landed.config.effectKey === "string" ? landed.config.effectKey : landed.cellType;
      finalPosition = landingDestination(config.board, movedTo, effect.position, key);
      if (finalPosition !== movedTo) {
        // Numeric bonus/penalty steps displace the token too. Only the teleport rule
        // should announce a portal, including when a custom cell uses that rule.
        segments.push({ kind: key === "teleport" ? "teleport" : "relocate", from: movedTo, to: finalPosition, steps: 0 });
      }
      balance = effect.balancePoints;
      ledgerDelta += effect.ledgerDelta;
      if (effect.reason) ledgerReason = effect.reason;
    } else {
      cellAbsorbed = true;
    }

    const afterCell = input.hooks("afterCellEffect", { ...cellTurn, toPosition: finalPosition });
    extraWheels.push(...afterCell.extraSpins);
    if (afterCell.balanceDelta !== 0) {
      // The ledger gets the difference that actually happened, never the one
      // that was asked for: `toll` on a player with nothing left takes nothing.
      const adjusted = Math.max(0, balance + afterCell.balanceDelta);
      ledgerDelta += adjusted - balance;
      balance = adjusted;
      ledgerReason = ledgerReason ?? "iee_effect";
    }
  }
  const moveBalance = balance;
  const moveLedger = ledgerDelta !== 0 && ledgerReason ? { delta: ledgerDelta, reason: ledgerReason } : null;

  // `onOutcome` and `onTick` can move points too — an effect that pays out on
  // a pass. Same rule as the cell: the ledger records what moved.
  const later: PlayedTurn["later"] = [];
  for (const hook of ["onOutcome", "onTick"] as const) {
    const mods = input.hooks(
      hook,
      hook === "onOutcome" ? { ...turn, toPosition: finalPosition, cellType: landed?.cellType } : turn,
    );
    if (hook === "onOutcome") extraWheels.push(...mods.extraSpins);
    if (mods.balanceDelta === 0) continue;
    const adjusted = Math.max(0, balance + mods.balanceDelta);
    later.push({ hook, delta: adjusted - balance, reason: mods.reasons[0] ?? "iee_effect", balance: adjusted });
    balance = adjusted;
  }

  return {
    dice,
    diceResults: moved.diceResults,
    throws: thrown.throws,
    reaction: reaction
      ? {
          before: [...shown.faces],
          thrown: thrown.throws.slice(shown.throws.length).map((t) => [...t]),
          after: [...thrown.faces],
          result: { before: diceResult(shown.faces, dice.sides, afterDice).result, after: result.result },
        }
      : null,
    result: result.result,
    direction: result.direction,
    movedTo,
    segments,
    objects: walk.fired,
    moveCancelled,
    stoppedByChoice: walk.stoppedByChoice,
    bypassed,
    landed,
    cellAbsorbed,
    finalPosition,
    moveBalance,
    moveLedger,
    later,
    finalBalance: balance,
    newStreakPass: moved.newStreakPass,
    newStreakDrop: moved.newStreakDrop,
    // An object that stopped the move may spin a wheel in place of the cell (wave D).
    wheel: walk.stoppedAt !== null ? walk.spin : cellAbsorbed ? null : polarityForCell(landed?.cellType ?? null),
    extraWheels,
    reachedFinish: input.cellAt(finalPosition)?.cellType === "finish",
  };
}

interface WalkResult {
  end: number;
  steps: number;
  /** An object stopped the walk at this cell and replaces its landing. */
  stoppedAt: number | null;
  /** The player shortened the walk and lands on the chosen cell. */
  stoppedByChoice: boolean;
  push: number;
  spin: Polarity | null;
  fired: FiredObject[];
}

/**
 * The move's walk (wave D, spec §7.7): from where the turn started to where the
 * dice and the step modifiers end it, cell by cell in its direction — over a
 * looping board's seam, up to either end of one that does not loop. The first
 * time the walk enters a cell an object stands on, the object acts: a stop ends
 * the walk there (and says where it pushes the mover), a longer move adds its
 * cells to what is left. A cancelled move does not walk.
 */
export function walkPath(input: {
  from: number;
  to: number;
  back: boolean;
  board: SeasonConfig["board"];
  /** Ordered cells to the edge of a branching course, including possible extensions. */
  route?: { cells: readonly number[]; distance: number };
  /** Directed travel before wrapping, when the move carries its original distance. */
  distance?: number;
  cancelled: boolean;
  /** Eligible tactical target on a forward walk. Its landing still fires. */
  stopAt?: number;
  objectAt?: (position: number) => TurnObject | null;
  /** What the objects' rules read of the turn: its roll, outcome and dice. */
  turn: HookTurnContext;
}): WalkResult {
  const { from, to, back, board, route } = input;
  const out: WalkResult = { end: to, steps: 0, stoppedAt: null, stoppedByChoice: false, push: 0, spin: null, fired: [] };
  if (input.cancelled) return out;
  const size = board.size;
  let remaining = board.loop ? (back ? from - to : to - from) : Math.abs(to - from);
  if (route) remaining = route.distance;
  else if (board.loop) remaining = input.distance ?? ((remaining % size) + size) % size;
  const step = back ? -1 : 1;
  if (!route && !input.objectAt && input.stopAt === undefined) {
    out.steps = board.loop ? step * remaining : to - from;
    return out;
  }
  let at = from;
  const met = new Set<string>();
  while (remaining > 0) {
    // Test on departure. Objects on the target have acted, and an exact landing costs nothing.
    if (at === input.stopAt) {
      out.stoppedByChoice = true;
      break;
    }
    // Each object fires on first entry. After one orbit every cell has been inspected.
    if (board.loop && Math.abs(out.steps) === size) {
      out.steps += remaining * step;
      at = normalizePosition(at + remaining * step, board);
      break;
    }
    const next = route ? route.cells[Math.abs(out.steps)] : at + step;
    if (next === undefined || (!board.loop && (next < 0 || next > size - 1))) break;
    at = board.loop ? ((next % size) + size) % size : next;
    remaining -= 1;
    out.steps += step;
    const object = input.objectAt?.(at);
    if (!object || met.has(object.instanceId)) continue;
    met.add(object.instanceId);
    const answer = object.enter(input.turn);
    out.fired.push({ instanceId: object.instanceId, position: at, answer });
    if (answer.stop) {
      out.stoppedAt = at;
      out.push = answer.push;
      out.spin = answer.spin;
      out.end = at;
      return out;
    }
    remaining += Math.max(0, answer.extend);
  }
  out.end = at;
  return out;
}
