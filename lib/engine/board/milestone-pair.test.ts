import { describe, expect, it } from "vitest";

import { challengeTrack, milestonePair } from "./milestone-pair";

const pool = ["photo", "story", "free", "race", "tip"].map((key) => ({ key }));

describe("checkpoint challenge pairing", () => {
  it("prefers the local category without consuming it or changing the host order", () => {
    const tracks = { photo: "discovery", story: "discovery", race: "mastery" } as const;
    expect(milestonePair(pool, tracks, "mastery")).toEqual([pool[3], pool[0]]);
    expect(milestonePair(pool, tracks, "community")).toEqual([pool[0], pool[3]]);
    expect(milestonePair(pool.slice(2, 4), tracks, "mastery")).toEqual([pool[3], pool[2]]);
    expect(milestonePair(pool, { race: "mastery" }, "mastery")).toEqual([pool[3], pool[0]]);
    expect(milestonePair(pool, undefined, "mastery")).toEqual([pool[0], pool[1]]);
    expect(pool.map(({ key }) => key)).toEqual(["photo", "story", "free", "race", "tip"]);
  });
  it("keeps the first card and takes the earliest different explicit category", () => {
    expect(milestonePair(pool, {
      photo: "discovery", story: "discovery", race: "mastery", tip: "community",
    })).toEqual([pool[0], pool[3]]);
  });

  it("falls back to the next card when the first is unclassified or no other category is available", () => {
    expect(milestonePair(pool)).toEqual(pool.slice(0, 2));
    expect(milestonePair(pool, { race: "mastery", tip: "community" })).toEqual(pool.slice(0, 2));
    expect(milestonePair(pool, { photo: "discovery", story: "discovery" })).toEqual(pool.slice(0, 2));
    expect(milestonePair(pool, { photo: "discovery", tip: "discovery" })).toEqual(pool.slice(0, 2));
  });

  it("does not invent alternatives for short pools or categories from inherited names", () => {
    for (const length of [0, 1, 2]) {
      const short = pool.slice(0, length);
      expect(milestonePair(short, { photo: "mastery" })).toEqual(short);
    }
    expect(challengeTrack({}, "constructor")).toBeUndefined();
  });
});
