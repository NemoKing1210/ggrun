import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import type { BoardJourney, BoardTheme } from "@/lib/engine/types";
import { makeSectors, travelFrames } from "./layout";

const cells = (size: number) => Array.from({ length: size }, (_, position) => ({ position, cellType: "normal" as const }));
const journey = (segments: BoardJourney["segments"]): BoardJourney => ({
  id: "j", seasonId: "s", seasonPlayerId: "p", from: segments[0]?.from ?? 0, to: segments.at(-1)?.to ?? 0,
  segments, dice: [3], cellType: "normal", landing: "applied", outcome: "passed", cancelled: false,
});

describe("adventure board geometry", () => {
  it.each([0, 1, 2, 6, 7, 12, 40, 200])("gives all %i real cells an ordered, reachable stop", (size) => {
    const board = cells(size);
    const sectors = makeSectors([...board].reverse(), "fantasy");
    expect(sectors.flatMap((part) => part.stops.map((stop) => stop.cell.position))).toEqual(board.map((c) => c.position));
    for (const part of sectors) {
      expect(part.stops.length).toBeLessThanOrEqual(6);
      for (const stop of part.stops) {
        expect(stop.x).toBeGreaterThan(0);
        expect(stop.y).toBeLessThan(100);
      }
    }
  });

  it("renders both sets of four places over exactly the same course and within the artwork budget", () => {
    const themes: BoardTheme[] = ["expedition", "fantasy"];
    const all = themes.flatMap((theme) => makeSectors(cells(24), theme).map((s) => s.landscape));
    expect(new Set(all).size).toBe(8);
    for (const name of all) {
      const image = readFileSync(`public/adventure/${name}.webp`);
      expect(image.toString("ascii", 8, 12)).toBe("WEBP");
      expect(image.length).toBeLessThan(500_000);
    }
  });

  it("follows backward wraps, separates the landing and teleport, and keeps a full lap visible", () => {
    const frames = travelFrames(journey([
      { kind: "walk", from: 1, to: 4, steps: -3 }, { kind: "teleport", from: 4, to: 2, steps: 0 },
    ]), 6, true);
    expect(frames.map((f) => f.position)).toEqual([1, 0, 5, 4, 2]);
    expect(frames.filter((f) => f.jump).map((f) => f.position)).toEqual([1, 5, 2]);
    const lap = travelFrames(journey([{ kind: "walk", from: 2, to: 2, steps: 4 }]), 4, true);
    expect(lap.map((f) => f.position)).toEqual([2, 3, 0, 1, 2]);
  });

  it("animates every fork edge in both directions without entering the other lane", () => {
    const frames = travelFrames(journey([
      { kind: "walk", from: 1, to: 2, steps: 1 },
      { kind: "walk", from: 2, to: 7, steps: 1 },
      { kind: "walk", from: 7, to: 9, steps: 2 },
    ]), 40, false);
    expect(frames.map((f) => f.position)).toEqual([1, 2, 7, 8, 9]);
    expect(frames.slice(1).every((f) => !f.jump)).toBe(true);
    const reverse = travelFrames(journey([{ kind: "walk", from: 9, to: 6, steps: -1 }]), 40, false);
    expect(reverse).toEqual([{ position: 9, jump: true }, { position: 6, jump: false }]);
  });

  it("bounds long playback and never walks across a direct relocation", () => {
    const frames = travelFrames(journey([{ kind: "walk", from: 0, to: 1, steps: 1_000_001 }]), 200, true);
    expect(frames).toHaveLength(6);
    expect(frames[3].jump).toBe(true);
    const relocation = travelFrames(journey([{ kind: "relocate", from: 10, to: 150, steps: 0 }]), 200, false);
    expect(relocation).toEqual([{ position: 10, jump: true }, { position: 150, jump: true }]);
    expect(travelFrames(journey([]), 1, false)).toEqual([{ position: 0, jump: true }]);
  });
});
