import { describe, expect, it } from "vitest";

import { DEFAULT_SEASON_CONFIG } from "../config/defaults";
import type { SeasonConfig } from "../types/season";
import { chapterLayoutChanged, crossedMilestones, milestonePositions, routeChapters } from "./milestones";
import { routeFromTemplate } from "./route";

const pilot: SeasonConfig = {
  ...DEFAULT_SEASON_CONFIG,
  board: { ...DEFAULT_SEASON_CONFIG.board, size: 24, loop: false },
  iee: { ...DEFAULT_SEASON_CONFIG.iee, enabled: true, milestones: true },
};

describe("chapters at biome boundaries", () => {
  const tour: SeasonConfig = {
    ...pilot, iee: { ...pilot.iee, routeChapters: true },
    board: { ...pilot.board, route: routeFromTemplate("trail"), size: 100, visualTheme: "fantasy" },
  };

  it("uses region entrances on a long route even when one region spans five sectors", () => {
    expect(routeChapters(tour)).toEqual([
      { position: 25, slot: 1, track: "mastery", theme: "fantasy" },
      { position: 50, slot: 2, track: "discovery", theme: "fantasy" },
      { position: 75, slot: 3, track: "community", theme: "fantasy" },
    ]);
    expect(crossedMilestones(tour, 24, 75)).toEqual([25, 50, 75]);
    expect(crossedMilestones(tour, 70, 5)).toEqual([]);
    expect(crossedMilestones(tour, 25, 49)).toEqual([]);
  });

  it("follows a weighted route, including the forest when it is a later stop", () => {
    const config = { ...tour, board: { ...tour.board, size: 27, route: routeFromTemplate("waterways") } };
    expect(routeChapters(config)).toEqual([
      { position: 13, slot: 0, track: "discovery", theme: "fantasy" },
      { position: 17, slot: 3, track: "community", theme: "fantasy" },
    ]);
    expect(milestonePositions(config)).toEqual([13, 17]);
  });

  it("matches the historical illustrated route for hosts without an explicit template", () => {
    const cfg = { ...tour, board: { ...pilot.board, size: 40 } };
    expect(milestonePositions(cfg)).toEqual([11, 22, 34]);
    expect(routeChapters(cfg)[0]).toMatchObject({ position: 11, theme: "expedition" });
  });

  it("has no chapter on a single region, short board, loop or at the finish itself", () => {
    const route = routeFromTemplate("trail");
    route.biomes = [{ slot: 2, weight: 5 }];
    expect(milestonePositions({ ...tour, board: { ...tour.board, route } })).toEqual([]);
    const small = { ...tour, board: { ...tour.board, size: 8, route: { ...route, biomes: [
      { slot: 0 as const, weight: 5 }, { slot: 2 as const, weight: 5 },
      { slot: 3 as const, weight: 5 }, { slot: 1 as const, weight: 1 },
    ] } } };
    expect(milestonePositions(small)).toEqual([3, 5]);
    for (const board of [{ ...tour.board, size: 7 }, { ...tour.board, loop: true }]) {
      expect(routeChapters({ ...tour, board })).toEqual([]);
      expect(milestonePositions({ ...tour, board })).toEqual([]);
    }
    expect(routeChapters(pilot)).toEqual([]);
    expect(routeChapters({ ...tour, iee: { ...tour.iee, enabled: false } })).toEqual([]);
    expect(routeChapters({ ...tour, iee: { ...tour.iee, milestones: false } })).toEqual([]);
  });

  it("protects the location and identity of checkpoints and still allows visual edits", () => {
    const moved = structuredClone(tour);
    moved.board.route!.stopsPerSector = 3;
    moved.board.visualTheme = "expedition";
    moved.iee.milestones = false;
    expect(chapterLayoutChanged(tour, moved)).toBe(false);
    moved.board.route!.biomes.reverse();
    expect(chapterLayoutChanged(tour, moved)).toBe(true);
    expect(chapterLayoutChanged(tour, pilot)).toBe(true);
    expect(chapterLayoutChanged(pilot, { ...pilot, board: moved.board })).toBe(false);
  });
});

describe("milestones on the board", () => {
  it.each([
    { ...pilot, iee: { ...pilot.iee, enabled: false } },
    { ...pilot, iee: { ...pilot.iee, milestones: false } },
    { ...pilot, board: { ...pilot.board, loop: true } },
  ])("excludes disabled and looping seasons", (config) => {
    expect(milestonePositions(config)).toEqual([]);
    expect(crossedMilestones(config, 0, 23)).toEqual([]);
  });

  it.each([
    { size: 7, expected: [] },
    { size: 8, expected: [6] },
    { size: 13, expected: [6] },
    { size: 14, expected: [6, 12] },
    { size: 19, expected: [6, 12] },
    { size: 20, expected: [6, 12, 18] },
    { size: 200, expected: [6, 12, 18] },
  ])("keeps only the fixed stops before the finish on a $size-cell board", ({ size, expected }) => {
    expect(milestonePositions({ ...pilot, board: { ...pilot.board, size } })).toEqual(expected);
  });

  it.each([
    { from: 4, to: 9, expected: [6] },
    { from: 6, to: 12, expected: [12] },
    { from: 4, to: 23, expected: [6, 12, 18] },
    { from: 6, to: 6, expected: [] },
    { from: 13, to: 5, expected: [] },
    { from: 13, to: 17, expected: [] },
  ])("counts crossings from $from to $to", ({ from, to, expected }) => {
    expect(crossedMilestones(pilot, from, to)).toEqual(expected);
  });
});
