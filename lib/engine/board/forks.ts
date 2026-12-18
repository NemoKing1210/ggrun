import { normalizePosition } from "./movement";

/** Both lanes occupy real cells. Their numbers identify cells, not distances. */
export type Fork = { start: number; mainEnd: number; end: number };

type Board = { size: number; loop: boolean; crossroads?: boolean };

/** Leave the start and finish clear. Each junction has four main cells and two on the short lane. */
export function courseForks(board: Board): Fork[] {
  const forks: Fork[] = [];
  if (!board.crossroads || board.loop || !Number.isSafeInteger(board.size)) return forks;
  for (let start = 2; start + 7 < board.size - 1; start += 15) {
    forks.push({ start, mainEnd: start + 4, end: start + 7 });
  }
  return forks;
}

export function forkKey(fork: Fork): string {
  return `fork:${fork.start}`;
}

/** Reaching the junction itself does not spend a choice. The next step does. */
export function nextFork(board: Board, position: number, reach: number): Fork | undefined {
  if (!Number.isInteger(position) || position < 0) return;
  const forks = courseForks(board);
  const current = forks.find(({ start, mainEnd }) => start < position && position <= mainEnd);
  // Still on a main lane? The other lane's numbers cost no steps at its merge.
  const skipped = current ? current.end - current.mainEnd - 1 : 0;
  return forks.find(({ start }) => start >= position && start - position - skipped < reach);
}

/**
 * Cells entered, in order, for a signed distance on an open course.
 * The current cell determines the lane until it rejoins. The choice applies
 * only at the first junction ahead, even when a spring extends the walk.
 * On retreat, take the main lane from a merge and retrace a short lane from inside it.
 */
export function forkWalk(board: Board, from: number, steps: number, choice?: string): number[] {
  if (!Number.isInteger(from) || from < 0 || from >= board.size || !Number.isSafeInteger(steps) || steps === 0) return [];
  const forward = steps > 0;
  const forks = courseForks(board);
  const first = forks.find(({ start }) => start >= from);
  const edges = new Map<number, number>();
  for (const fork of forks) {
    if (forward) {
      edges.set(fork.mainEnd, fork.end);
      if (first === fork && choice === forkKey(fork)) edges.set(fork.start, fork.mainEnd + 1);
    } else {
      edges.set(fork.end, fork.mainEnd);
      edges.set(fork.mainEnd + 1, fork.start);
    }
  }

  const path: number[] = [];
  const direction = forward ? 1 : -1;
  let at = from;
  while (path.length < Math.abs(steps)) {
    at = edges.get(at) ?? at + direction;
    if (at < 0 || at >= board.size) break;
    path.push(at);
  }
  return path;
}

/** Relative effects count steps until they reach or pass the target in either direction. */
export function signedStepsTo(board: Board, from: number, target: number): number {
  const delta = target - from;
  if (!board.crossroads || board.loop || !delta) return delta;
  const index = forkWalk(board, from, delta).findIndex((cell) => delta > 0 ? cell >= target : cell <= target);
  return index < 0 ? delta : Math.sign(delta) * (index + 1);
}

/** A checkpoint counts on reaching or passing its number, even if it is on the other lane. */
export function stepsToCross(board: Board, from: number, checkpoint: number): number {
  return from < checkpoint ? signedStepsTo(board, from, checkpoint) : 0;
}

/** A numeric cell displacement counts edges. Teleports always name an absolute cell. */
export function landingDestination(board: Board, from: number, to: number, key: string): number {
  if (board.crossroads && !board.loop && (key === "bonus" || key === "penalty")) {
    return forkWalk(board, from, to - from).at(-1) ?? from;
  }
  return normalizePosition(to, board);
}
