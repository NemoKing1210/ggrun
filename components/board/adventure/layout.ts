import type { BoardJourney, BoardTheme, CellType, IeePlayerSnapshot } from "@/lib/engine/types";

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
  currentGame?: {
    title: string | null;
    genres: readonly string[];
    platform: string | null;
    description: string | null;
  } | null;
}

const landscapes = {
  expedition: ["pine-pass", "quarry", "wetlands", "waterfront"],
  fantasy: ["elderwood", "forge", "moonmarsh", "citadel"],
} as const;
export type Landscape = (typeof landscapes)[BoardTheme][number];

// Surveyed road centres in each artwork at six equally spaced eastings.
const elevations: Record<Landscape, readonly number[]> = {
  "pine-pass": [77, 72, 63, 59, 46, 34],
  quarry: [76, 69, 60, 58, 46, 34],
  wetlands: [78, 72, 62, 56, 49, 33],
  waterfront: [78, 71, 63, 59, 48, 34],
  elderwood: [74, 68, 55, 53, 44, 36],
  forge: [75, 68, 55, 49, 40, 33],
  moonmarsh: [71, 66, 54, 50, 40, 30],
  citadel: [72, 68, 55, 53, 42, 30],
};

export interface MapSector {
  landscape: Landscape;
  stops: { cell: AdventureCell; x: number; y: number }[];
}

/** Balance the sectors so the last section of a course still reads as a place. */
export function makeSectors(cells: readonly AdventureCell[], theme: BoardTheme): MapSector[] {
  const ordered = [...cells].sort((a, b) => a.position - b.position);
  const count = Math.ceil(ordered.length / 6);
  return Array.from({ length: count }, (_, index) => {
    const landscape = landscapes[theme][Math.floor(index * Math.min(count, 4) / count)];
    const group = ordered.slice(Math.floor(index * ordered.length / count), Math.floor((index + 1) * ordered.length / count));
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
      frames.push({ position, jump: step - previous > 1 || Math.abs(position - frames[frames.length - 1].position) > 1 });
      previous = step;
    }
  }
  if (frames[frames.length - 1].position !== journey.to) frames.push({ position: journey.to, jump: true });
  return frames;
}
