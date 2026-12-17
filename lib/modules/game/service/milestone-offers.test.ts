import { beforeEach, describe, expect, it, vi } from "vitest";

import { DEFAULT_SEASON_CONFIG } from "@/lib/engine/config/defaults";
import { chooseMilestone, getMilestoneOffer } from "./milestone-offers";

const reads = vi.hoisted(() => {
  const rows: unknown[][] = [];
  const select = vi.fn(() => {
    const query = {
      from: () => query,
      where: () => query,
      orderBy: () => query,
      limit: () => query,
      for: () => query,
      then: (resolve: (value: unknown[]) => unknown) => Promise.resolve(rows.shift() ?? []).then(resolve),
    };
    return query;
  });
  return { rows, select };
});
vi.mock("@/lib/infrastructure/db", () => ({
  db: {
    select: reads.select,
    transaction: (run: (tx: { select: typeof reads.select }) => unknown) => run({ select: reads.select }),
  },
}));
vi.mock("@/lib/infrastructure/auth/session", () => ({ getCurrentUser: async () => ({ id: "actor" }) }));

const reached = { id: "point-1", position: 6, moveId: "move-1" };
const photo = {
  key: "photo", title: "Take a picture", descriptionMd: "An unusual sight",
  reward: { points: 2, itemKey: "ward" }, requiresProof: true, defaultDeadlineHours: 48,
};

function config(...events: string[]) {
  const cfg = structuredClone(DEFAULT_SEASON_CONFIG);
  cfg.iee = { ...cfg.iee, enabled: true, milestones: true, events };
  return cfg;
}

beforeEach(() => {
  reads.rows.length = 0;
  reads.select.mockClear();
});

describe("getMilestoneOffer", () => {
  it("puts the first available local task ahead of the other categories and rechecks it on submission", async () => {
    const cfg = config("photo", "tip", "retired", "race", "speed");
    cfg.board.size = 24;
    cfg.iee.routeChapters = true;
    cfg.iee.challengeTracks = { photo: "discovery", tip: "community", retired: "mastery", race: "mastery", speed: "mastery" };
    const active = [{ ...photo, key: "tip" }, photo, { ...photo, key: "speed" }];
    reads.rows.push([reached], [{ key: "race" }], active);
    await expect(getMilestoneOffer("p", cfg)).resolves.toMatchObject({
      chapter: { position: 6, slot: 1, theme: "expedition", track: "mastery" },
      options: [{ key: "speed" }, { key: "photo" }],
    });
    reads.rows.push([{ id: "s", config: cfg }], [{ id: "p", status: "active" }], [reached], [{ key: "race" }], active);
    await expect(chooseMilestone(reached.id, "tip")).rejects.toMatchObject({ code: "ieeDecisionChoiceInvalid" });
    reads.rows.push([reached], [{ key: "race" }, { key: "speed" }], active);
    await expect(getMilestoneOffer("p", cfg)).resolves.toMatchObject({
      chapter: { track: "mastery" }, options: [{ key: "photo" }, { key: "tip" }],
    });
  });
  it("does not query milestones for a season without eligible positions", async () => {
    const loop = config();
    loop.board.loop = true;
    const disabled = config();
    disabled.iee.milestones = false;
    for (const cfg of [DEFAULT_SEASON_CONFIG, disabled, loop]) {
      await expect(getMilestoneOffer("p", cfg)).resolves.toBeNull();
    }
    expect(reads.select).not.toHaveBeenCalled();
  });

  it("hides the offer if no milestone is pending", async () => {
    await expect(getMilestoneOffer("p", config("photo"))).resolves.toBeNull();
  });

  it("returns up to two active, unassigned options in host order with only public fields", async () => {
    const second = { ...photo, key: "review", reward: { effectKey: "ward" }, defaultDeadlineHours: null };
    reads.rows.push([reached], [{ key: "taken" }], [
      { ...photo, key: "third" }, second, { ...photo, key: "taken" },
      { ...photo, createdBy: "private", reward: { ...photo.reward, private: true } },
    ]);
    const cfg = config("taken", "retired", "photo", "photo", "review", "third");
    await expect(getMilestoneOffer("p", cfg)).resolves.toEqual({
      id: reached.id, position: 6, options: [photo, second],
    });
  });

  it("offers one remaining challenge without duplicating it", async () => {
    reads.rows.push([reached], [], [photo]);
    await expect(getMilestoneOffer("p", config("photo", "photo"))).resolves.toMatchObject({ options: [photo] });
  });

  it("pairs the earliest eligible challenge with another category after assigned and retired keys are removed", async () => {
    const cfg = config("taken", "photo", "photo", "story", "retired", "race", "tip");
    cfg.iee.challengeTracks = { photo: "discovery", story: "discovery", retired: "community", race: "mastery", tip: "community" };
    const race = { ...photo, key: "race", title: "Win a race" };
    reads.rows.push([reached], [{ key: "taken" }], [race, { ...photo, key: "tip" }, { ...photo, key: "story" }, photo]);
    await expect(getMilestoneOffer("p", cfg)).resolves.toMatchObject({
      options: [{ ...photo, track: "discovery" }, { ...race, track: "mastery" }],
    });
  });

  it("rechecks the pair before accepting a stale second card", async () => {
    const cfg = config("photo", "story", "race");
    cfg.iee.challengeTracks = { photo: "discovery", story: "discovery", race: "mastery" };
    reads.rows.push([{ id: "s", config: cfg }], [{ id: "p", status: "active" }], [reached], [],
      [photo, { ...photo, key: "story" }, { ...photo, key: "race" }]);
    await expect(chooseMilestone(reached.id, "story")).rejects.toMatchObject({ code: "ieeDecisionChoiceInvalid" });
  });

  it("keeps the skip option available when the pool is empty or exhausted", async () => {
    for (const cfg of [config(), config("photo")]) {
      reads.rows.push([reached]);
      if (cfg.iee.events.length) reads.rows.push([{ key: "photo" }]);
      await expect(getMilestoneOffer("p", cfg)).resolves.toEqual({ id: reached.id, position: 6, options: [] });
    }
  });
});
