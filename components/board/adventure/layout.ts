import type { BoardJourney, BoardRoute, BoardTheme, CellType, IeePlayerSnapshot } from "@/lib/engine/types";
import { routeSections } from "@/lib/engine/board/route";

export interface AdventureCell {
  position: number;
  cellType: CellType;
  label?: string | null;
}

export interface AdventurePlayer {
  seasonPlayerId: string;
  username: string;
  displayName?: string | null;
  position: number;
  avatarUrl?: string | null;
  lastSeenAt?: string | null;
  status?: IeePlayerSnapshot["status"];
  balancePoints?: number;
  streakPass?: number;
  streakDrop?: number;
  /** The server checks participation again when the viewer opens the bag. */
  canInspectInventory?: boolean;
  currentGame?: {
    title: string | null;
    genres: readonly string[];
    platform: string | null;
    description: string | null;
  } | null;
}

export const landscapes = {
  expedition: ["pine-pass", "quarry", "wetlands", "waterfront"],
  fantasy: ["elderwood", "forge", "moonmarsh", "citadel"],
} as const;
export type Landscape = (typeof landscapes)[BoardTheme][number];

// Surveyed road centres in each artwork at six equally spaced eastings.
const elevations: Record<Landscape, readonly number[]> = {
  "pine-pass": [86, 83, 75, 69, 62, 50],
  quarry: [87, 84, 76, 68, 64, 51],
  wetlands: [79, 75, 68, 61, 51, 40],
  waterfront: [80, 77, 68, 63, 55, 41],
  elderwood: [84, 80, 75, 62, 56, 46],
  forge: [84, 81, 76, 68, 57, 47],
  moonmarsh: [80, 75, 68, 59, 49, 40],
  citadel: [82, 78, 70, 61, 51, 40],
};

export interface MapSector {
  landscape: Landscape;
  stops: { cell: AdventureCell; x: number; y: number }[];
}

/** Balance the sectors so the last section of a course still reads as a place. */
export function makeSectors(cells: readonly AdventureCell[], theme: BoardTheme, route?: BoardRoute): MapSector[] {
  const ordered = [...cells].sort((a, b) => a.position - b.position);
  return routeSections(ordered.length, route).map(({ slot, start, end }) => {
    const landscape = landscapes[theme][slot];
    const group = ordered.slice(start, end);
    const heights = elevations[landscape];
    const stops = group.map((cell, i) => {
      const t = group.length === 1 ? 0.5 : i / (group.length - 1);
      const coordinate = t * (heights.length - 1);
      const lower = Math.floor(coordinate);
      const y = heights[lower] + (heights[Math.ceil(coordinate)] - heights[lower]) * (coordinate - lower);
      return { cell, x: 8 + 84 * t, y };
    });
    return { landscape, stops };
  });
}

export interface TravelFrame {
  position: number;
  /** A discontinuity (teleport, cut across many steps or displacement). */
  jump: boolean;
}

/** Materialise only the part of a confirmed walk which fits in a short playback. */
export function travelFrames(journey: BoardJourney, boardSize: number, loop: boolean): TravelFrame[] {
  const frames: TravelFrame[] = [{ position: journey.from, jump: true }];
  if (boardSize < 1) return frames;
  for (const segment of journey.segments) {
    if (segment.kind !== "walk") {
      frames.push({ position: segment.to, jump: true });
      continue;
    }
    const distance = Math.abs(segment.steps);
    const distances = distance > 10 ? [1, 2, distance - 2, distance - 1, distance]
      : Array.from({ length: distance }, (_, i) => i + 1);
    let previous = 0;
    for (const step of distances) {
      const raw = segment.from + Math.sign(segment.steps) * step;
      const position = step === distance ? segment.to : loop ? ((raw % boardSize) + boardSize) % boardSize : raw;
      // On an open route, a single walked edge can bridge the other lane's cell numbers.
      const wrap = loop && Math.abs(position - frames[frames.length - 1].position) > 1;
      frames.push({ position, jump: step - previous > 1 || wrap });
      previous = step;
    }
  }
  if (frames[frames.length - 1].position !== journey.to) frames.push({ position: journey.to, jump: true });
  return frames;
}
