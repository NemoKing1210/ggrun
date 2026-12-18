import { findBypass, plannedBypassRanges } from "@/lib/engine/board/bypass";
import { courseForks, type Fork } from "@/lib/engine/board/forks";
import type { CellType, SeasonConfig } from "@/lib/engine/types";

/**
 * Generates a distribution of cell types over a board of `size` cells.
 * - start is always at position 0, finish at the last position when loop=false.
 * - bonus/penalty/teleport/event counts come from SeasonConfig.board.
 * - distribution controls spread:
 *   random  — uniform random shuffle of special cells among inner positions
 *   even    — spaced evenly
 *   clustered — one third of board contains most specials
 *   manual  — caller will fill manually, we still ensure start/finish present
 */
export function generateBoardCells(
  config: SeasonConfig,
  /** Where the layout's randomness comes from — seeded in the sandbox, so a run repeats. */
  rng: () => number = Math.random,
): Array<{ position: number; cellType: CellType; label: string | null; config: Record<string, unknown> }> {
  const { size, loop, bonusCount, penaltyCount, teleportCount, eventCount, distribution } = config.board;

  const cells: Array<{ position: number; cellType: CellType; label: string | null; config: Record<string, unknown> }> = [];

  // prepare special pool
  const specials: CellType[] = [
    ...Array(bonusCount).fill("bonus" as CellType),
    ...Array(penaltyCount).fill("penalty" as CellType),
    ...Array(teleportCount).fill("teleport" as CellType),
    ...Array(eventCount).fill("event" as CellType),
  ];

  // cap specials to inner positions
  const innerSize = loop ? size : Math.max(1, size - 2); // exclude start/finish when not looping
  const offset = loop ? 0 : 1;
  const pool = specials.slice(0, innerSize);

  // fill with normal for remaining inner positions
  while (pool.length < innerSize) pool.push("normal");

  // shuffle/distribute according to distribution
  const forks = distribution === "manual" ? [] : courseForks(config.board);
  let ordered: CellType[] = pool;
  if (forks.length) {
    ordered = arrangeForks(pool, forks, distribution, rng);
  } else if (distribution === "random") {
    ordered = shuffle(pool, rng);
  } else if (distribution === "even") {
    ordered = evenSpread(pool);
  } else if (distribution === "clustered") {
    ordered = clustered(pool);
  } // manual -> keep creation order (still randomized pool but caller may override)

  const bypassCells = config.board.crossroads ? new Set<number>() : arrangeBypasses(config, ordered);

  // Build board
  for (let pos = 0; pos < size; pos++) {
    let type: CellType;
    if (!loop && pos === 0) type = "start";
    else if (!loop && pos === size - 1) type = "finish";
    else if (loop && pos === 0) type = "start";
    else {
      const idx = pos - offset;
      type = ordered[idx] ?? "normal";
    }

    const cfg: Record<string, unknown> = {};
    if (type === "bonus") cfg.amount = 2 + Math.floor(rng() * 3); // 2-4
    if (type === "penalty") {
      cfg.amount = 2 + Math.floor(rng() * 3);
      // Shortcuts always risk a step. Keep shared hazards meaningful when the roll spends all points.
      const spendsBalance = config.points.bonusAddsToRollOnPass && config.points.resetBalanceAfterUse;
      if (forks.length && (spendsBalance || forks.some((f) => pos > f.mainEnd && pos < f.end))) cfg.steps = 1;
    }
    // Keep the trade meaningful even on the first roll at zero points.
    if (!config.points.bonusAddsToRollOnPass && bypassCells.has(pos)) cfg.steps = 1;
    if (type === "teleport" && size > 3) {
      const reach = config.dice.passDiceCount * config.dice.sides;
      cfg.target = forks.length ? forkPortalTarget(pos, ordered, forks, reach, rng) : teleportTarget(pos, size, rng);
    }

    cells.push({
      position: pos,
      cellType: type,
      label: type === "start" ? "Старт" : type === "finish" ? "Финиш" : null,
      config: cfg,
    });
  }

  return cells;
}

/** Spend the host's capped pool on the two paths first, then on the stretches everyone travels. */
function arrangeForks(
  pool: CellType[], forks: Fork[], distribution: SeasonConfig["board"]["distribution"], rng: () => number,
): CellType[] {
  const remaining = cellTypeCounts(pool);
  const result = Array<CellType>(pool.length).fill("normal");
  const positions = pool.map((_, i) => i + 1);
  const shared = positions.filter((n) => !forks.some((f) => n > f.start && n < f.end));
  const main = positions.filter((n) => forks.some((f) => n > f.start && n <= f.mainEnd));
  const short = positions.filter((n) => forks.some((f) => n > f.mainEnd && n < f.end));
  const junction = (n: number) => forks.some((f) => f.start === n || f.end === n);
  function place(type: CellType, candidates: number[], limit = Infinity) {
    const free = candidates.filter((n) => result[n - 1] === "normal");
    const count = Math.min(remaining[type] ?? 0, free.length, limit);
    if (count <= 0) return 0;
    const middle = (pool.length + 1) / 2;
    const slots = distribution === "random" ? shuffle(free, rng) : free;
    if (distribution === "clustered") slots.sort((a, b) => Math.abs(a - middle) - Math.abs(b - middle));
    for (let i = 0; i < count; i++) {
      const index = distribution === "even" ? Math.floor((i + 0.5) * slots.length / count) : i;
      result[slots[index] - 1] = type;
    }
    remaining[type] -= count;
    return count;
  }

  // Keep enough common slots for signs that cannot fit on their own lanes.
  const overflow = Math.max(0, (remaining.bonus ?? 0) - main.length) + Math.max(0, (remaining.penalty ?? 0) - short.length);
  const flexible = shared.length - overflow;
  const portals = place("teleport", shared.filter((n) => !junction(n)), flexible);
  const events = place("event", shared, flexible - portals);

  // Vary the landing that pays out or costs a step.
  const offset = (i: number, length: number) => distribution === "random" ? Math.floor(rng() * length) : i % length;
  place("bonus", forks.map((f, i) => f.start + 1 + offset(i, f.mainEnd - f.start)));
  place("penalty", forks.map((f, i) => f.mainEnd + 1 + offset(i, f.end - f.mainEnd - 1)));

  // On crowded maps, spend excess signs on their own lanes before using a shared slot.
  const needed = (remaining.bonus ?? 0) + (remaining.penalty ?? 0) - (shared.length - portals - events);
  const extraBonuses = place("bonus", main, needed);
  place("penalty", short, needed - extraBonuses);
  place("bonus", shared);
  place("penalty", shared);
  // Extreme counts can exhaust the preferred slots. Never discard an allocated cell.
  place("teleport", positions.filter((n) => !junction(n)));
  for (const type of ["bonus", "penalty", "teleport", "event"] as const) place(type, positions);
  return result;
}

/** Prefer a short hop along the common path. Do not send a runner straight to the finish. */
function forkPortalTarget(position: number, inner: CellType[], forks: Fork[], reach: number, rng: () => number) {
  const possible = inner.map((_, i) => i + 1).filter((n) => n !== position);
  const local = possible.filter((n) => Math.abs(n - position) <= reach);
  const clear = local.filter((n) => inner[n - 1] !== "teleport");
  const shared = clear.filter((n) => !forks.some((f) => n > f.start && n < f.end));
  const spaced = shared.filter((n) => Math.abs(n - position) >= 3);
  const choices = [spaced, shared, clear, local, possible].find((list) => list.length)!;
  return choices[Math.floor(rng() * choices.length)];
}

/**
 * Keep each distribution's existing pairs. For a missing pair, move only the
 * needed cells by swapping with unclaimed ones before amounts and portal
 * targets are rolled. Inner slot 0 on a linear board is numbered cell 1.
 */
function arrangeBypasses(config: SeasonConfig, inner: CellType[]): Set<number> {
  const reserved = new Set<number>();
  const ranges = plannedBypassRanges(config);
  if (!ranges.length) return reserved;
  const pairAt = ({ position, balance }: typeof ranges[number]) =>
    findBypass(config.board, { ...config.dice, ...config.points }, position, balance,
      (n) => ({ position: n, cellType: inner[n - 1] }));
  const missing = ranges.filter((range) => {
    const pair = pairAt(range);
    if (!pair) return true;
    // Keep the gap between a natural pair clear as well.
    for (let n = Math.min(pair.bonus, pair.penalty); n <= Math.max(pair.bonus, pair.penalty); n++) reserved.add(n);
    return false;
  });

  const place = (position: number, kind: "bonus" | "penalty") => {
    if (inner[position - 1] !== kind) {
      // The ranges are capped to the available count of each sign.
      const donor = inner.findIndex((type, i) => type === kind && !reserved.has(i + 1));
      inner[donor] = inner[position - 1];
      inner[position - 1] = kind;
    }
    reserved.add(position);
  };
  for (const { first, last } of missing) {
    // Prefer a sign already in range, then two plain cells late enough to
    // remain in reach if the runner enters just beyond the sector boundary.
    let left = last - 1;
    for (let n = first; n <= last; n++) {
      const type = inner[n - 1];
      if (type === "bonus" || type === "penalty") {
        left = n === last ? n - 1 : n;
        break;
      }
      if (n < last && type === "normal" && inner[n] === "normal") left = n;
    }
    const penaltyFirst = inner[left - 1] === "penalty" || inner[left] === "bonus";
    place(left, penaltyFirst ? "penalty" : "bonus");
    place(left + 1, penaltyFirst ? "bonus" : "penalty");
  }

  // A portal at a sector entrance would send the runner away before the
  // choice. Move it off the entrance whenever a spare slot exists.
  const entrances = new Set(ranges.map(({ position }) => position));
  for (const n of entrances) {
    if (inner[n - 1] !== "teleport") continue;
    const spare = inner.findIndex((kind, i) => kind !== "teleport" && !reserved.has(i + 1) && !entrances.has(i + 1));
    if (spare >= 0) {
      inner[n - 1] = inner[spare];
      inner[spare] = "teleport";
    }
  }

  // Swapping a donor can introduce an earlier pair. Apply step effects
  // only to the actual choices offered from each sector entrance.
  const choices = new Set<number>();
  for (const range of ranges) {
    const pair = pairAt(range)!;
    choices.add(pair.bonus);
    choices.add(pair.penalty);
  }
  return choices;
}

/** Prefer a jump of three or more cells; on a short board the far end is the longest jump. */
function teleportTarget(position: number, size: number, rng: () => number): number {
  const draw = Math.floor(rng() * size);
  if (Math.abs(draw - position) >= 3) return draw;
  const leftCount = Math.max(0, position - 2);
  const rightStart = Math.min(size, position + 3);
  const eligible = leftCount + size - rightStart;
  if (eligible === 0) return position >= (size - 1) / 2 ? 0 : size - 1;
  // Sample directly from the two eligible ranges, including with a fixed simulator RNG.
  const index = Math.floor(rng() * eligible);
  return index < leftCount ? index : rightStart + index - leftCount;
}

function shuffle<T>(arr: T[], rng: () => number): T[] {
  const a = [...arr];
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    const tmp = a[i]!;
    a[i] = a[j]!;
    a[j] = tmp;
  }
  return a;
}

function evenSpread(pool: CellType[]): CellType[] {
  // group by type and interleave
  const byType = new Map<CellType, number>();
  pool.forEach((t) => byType.set(t, (byType.get(t) ?? 0) + 1));
  const types = [...byType.keys()];
  const counts = new Map(byType);
  const result: CellType[] = [];
  let total = pool.length;
  while (total > 0) {
    for (const t of types) {
      const c = counts.get(t) ?? 0;
      if (c > 0) {
        result.push(t);
        counts.set(t, c - 1);
        total--;
      }
    }
  }
  // shuffle lightly within even pattern — interleave already ensures evenness
  return result;
}

function clustered(pool: CellType[]): CellType[] {
  // Put most specials in middle third
  const specials = pool.filter((t) => t !== "normal");
  const normals = pool.filter((t) => t === "normal");
  const n = pool.length;
  const third = Math.floor(n / 3);
  const result: CellType[] = [];
  for (let i = 0; i < n; i++) {
    if (i >= third && i < 2 * third && specials.length) {
      result.push(specials.shift()!);
    } else if (normals.length) {
      result.push(normals.shift()!);
    } else if (specials.length) {
      result.push(specials.shift()!);
    }
  }
  return result;
}

/**
 * The fields that trigger automatic draft regeneration. Changing a rule such
 * as bypasses must preserve existing cells until the host requests a new map.
 */
export function boardShapeOf(board: SeasonConfig["board"]) {
  const { size, loop, bonusCount, penaltyCount, teleportCount, eventCount, distribution } = board;
  const crossroads = !!board.crossroads && !loop && distribution !== "manual";
  return { size, loop, bonusCount, penaltyCount, teleportCount, eventCount, distribution, crossroads };
}

/** True when two board configs would produce a different layout. */
export function boardShapeChanged(
  a: SeasonConfig["board"] | null | undefined,
  b: SeasonConfig["board"],
): boolean {
  if (!a) return true;
  const x = boardShapeOf(a);
  const y = boardShapeOf(b);
  return (Object.keys(y) as Array<keyof typeof y>).some((k) => x[k] !== y[k]);
}

/** Tally of cell types, e.g. `{ start: 1, bonus: 4, normal: 32, finish: 1 }`. */
export function cellTypeCounts(types: readonly CellType[]): Record<string, number> {
  const out: Record<string, number> = {};
  for (const t of types) out[t] = (out[t] ?? 0) + 1;
  return out;
}

/**
 * Whether the cells currently stored for a board are the ones this config
 * describes. Compared against what the generator would actually produce, not
 * against the raw counts — the generator caps specials to the inner positions,
 * so a config asking for more specials than fit must still count as satisfied
 * instead of regenerating on every save.
 */
export function boardMatchesConfig(config: SeasonConfig, actualTypes: readonly CellType[]): boolean {
  const expected = cellTypeCounts(generateBoardCells(config).map((c) => c.cellType));
  const actual = cellTypeCounts(actualTypes);
  const keys = new Set([...Object.keys(expected), ...Object.keys(actual)]);
  for (const k of keys) {
    if ((expected[k] ?? 0) !== (actual[k] ?? 0)) return false;
  }
  return true;
}
