import { beforeEach, describe, expect, it, vi } from "vitest";

import { getPersonalSeasonRecord } from "./season-moments";

const execute = vi.hoisted(() => vi.fn());
vi.mock("@/lib/infrastructure/db", async () => {
  const { drizzle } = await import("drizzle-orm/pg-proxy");
  return { db: drizzle(execute) };
});

beforeEach(() => {
  execute.mockReset().mockResolvedValue({ rows: [] });
});

describe("personal season moments", () => {
  it("uses only this runner's confirmed passes and drops in resolution order, with moves linked to the same roll", async () => {
    await expect(getPersonalSeasonRecord("p1", false)).resolves.toEqual({
      games: [], moments: { count: 0, afterDrop: false, highlights: [] },
    });
    const [sql, params] = execute.mock.calls[0]!;
    expect(params).toEqual(["p1", "passed", "dropped"]);
    expect(sql).toContain('"game_rolls"."season_player_id" = $1');
    expect(sql).toContain('"game_rolls"."status" in ($2, $3)');
    expect(sql).toContain('"game_rolls"."resolved_at" is not null');
    expect(sql).toContain('order by "game_rolls"."resolved_at" asc');
    expect(sql).toContain('"moves"."season_player_id" = "game_rolls"."season_player_id"');
    expect(sql).toContain('"moves"."game_roll_id" = "game_rolls"."id"');
    expect(sql).not.toMatch(/proof|notes|game_tips|rating/);
  });

  it("bundles simultaneous firsts and preserves them after another retreat", async () => {
    execute.mockResolvedValueOnce({ rows: [
      ["Lost", null, "dropped", 4, 0],
      ["Swapped", null, "rerolled", null, null],
      ["First", "/first.webp", "passed", 0, 7],
      ["Lost again", null, "dropped", 7, 1],
    ] });
    const first = { title: "First", coverUrl: "/first.webp" };
    const { games, moments } = await getPersonalSeasonRecord("p1", false);
    expect(games).toEqual([first]);
    expect(moments).toEqual({
      count: 1, afterDrop: true, highlights: [
        { ...first, first: true, comeback: true, advance: { from: 0, to: 7 } },
      ],
    });
  });

  it("retains the first recovery and earliest best pass, even with repeated titles or multiple drops", async () => {
    execute.mockResolvedValueOnce({ rows: [
      [null, null, "passed", null, null],
      ["A", null, "passed", 0, 4],
      ["Failed", null, "dropped", 4, 0],
      ["Failed again", null, "dropped", 0, 20],
      ["A", null, "passed", 20, 20],
      ["B", null, "passed", 20, 26],
      ["Failed", null, "dropped", 26, 19],
      ["C", null, "passed", 19, 25],
    ] });
    const { moments } = await getPersonalSeasonRecord("p1", false);
    expect(moments).toMatchObject({
      count: 5, afterDrop: false, highlights: [
        { title: null, first: true, comeback: false },
        { title: "A", first: false, comeback: true },
        { title: "B", first: false, comeback: false, advance: { from: 20, to: 26 } },
      ],
    });
  });

  it.each([
    { loop: true, from: 3, to: 25 },
    { loop: true, from: 27, to: 0 },
    { loop: false, from: 10, to: 8 },
    { loop: false, from: 3, to: 3 },
  ])("counts a pass without a distance record at $from to $to (loop=$loop)", async ({ loop, from, to }) => {
    execute.mockResolvedValueOnce({ rows: [["A", null, "passed", from, to]] });
    const { moments } = await getPersonalSeasonRecord("p1", loop);
    expect(moments.highlights).toEqual([{ title: "A", coverUrl: null, first: true, comeback: false }]);
    expect(moments.count).toBe(1);
  });
});
