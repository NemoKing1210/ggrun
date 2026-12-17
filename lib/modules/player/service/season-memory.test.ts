import { beforeEach, describe, expect, it, vi } from "vitest";

import { getSeasonMemory } from "./season-memory";

const execute = vi.hoisted(() => vi.fn());
vi.mock("@/lib/infrastructure/db", async () => {
  const { drizzle } = await import("drizzle-orm/pg-proxy");
  return { db: drizzle(execute) };
});

type Participation = Parameters<typeof getSeasonMemory>[0][number];
const finish = new Date("2026-03-07T13:00:00Z");
function run(slug: string, status: Participation["season"]["status"], sp: Partial<Participation["sp"]> = {}, config = {}): Participation {
  return {
    sp: { id: `p-${slug}`, playerId: "ada", status: "active", position: 4, finishedAt: null, ...sp },
    season: { id: `s-${slug}`, title: slug.toUpperCase(), slug, status, config },
  };
}
const special = run("harbor", "active", { status: "finished", position: 23, finishedAt: finish }, {
  iee: { enabled: true, milestones: true, lighthouse: true }, board: { loop: false, size: 24 },
});
const expedition = run("ridge", "archived", {}, {
  iee: { enabled: true, expedition: { bridge: "craft", observatory: "stars", target: 2 } },
  board: { loop: false, size: 24 },
});

describe("season memories", () => {
  beforeEach(() => {
    execute.mockReset();
    execute.mockImplementation(async (sql: string) => {
      if (sql.includes('from "moves"') && sql.includes('join "game_rolls"')) return { rows: [["Sam", 6, 16]] };
      if (sql.includes('from "moves"')) return { rows: [[0, 7], [7, 4]] };
      if (sql.includes('from "game_rolls"')) return { rows: sql.includes('join "moves"')
        ? [["A", "/a.webp", "passed", 0, 7], ["Old", null, "dropped", 7, 4], [null, null, "passed", null, null]]
        : [["A", "/a.webp"], [null, null]] };
      if (sql.includes('from "player_milestones"')) return { rows: [[6], [12]] };
      if (sql.includes('from "player_events"') && sql.includes('join "season_players"')) return { rows: [
        ["p-ridge", "Ada", "craft", "expedition", "approved", null, null],
        ["p-sam", "Sam", "craft", "expedition", "approved", null, null],
        ["p-ridge", "Ada", "stars", "expedition", "approved", null, null],
        ["p-sam", "Sam", "stars", "expedition", "submitted", null, null],
      ] };
      if (sql.includes('from "player_events"')) return { rows: [
        ["Trophy", "approved", null], ["Under review", "submitted", null], ["Try", "rejected", null],
      ] };
      if (sql.includes('from "event_log"')) return { rows: [[{ lighthouseTarget: 1 }]] };
      if (sql.includes('from "season_players"')) return { rows: [["p-harbor", "Ada", null, null, "approved"]] };
      throw new Error(`Unexpected query: ${sql}`);
    });
  });

  it("does not offer drafts or unfinished live runs, even to their owner following a direct link", async () => {
    const runs = [run("secret", "draft", { status: "finished" }), run("now", "active"), run("wait", "paused")];
    await expect(getSeasonMemory(runs, "secret", "ada")).resolves.toBeNull();
    expect(execute).not.toHaveBeenCalled();
  });

  it("reads only one requested participation, retaining retreats and passes without a catalog row", async () => {
    const result = await getSeasonMemory([special, run("secret", "draft"), run("spring", "archived")], "spring", "ada");
    expect(result).toEqual({
      slug: "spring", title: "SPRING", position: 4, finishedAt: null,
      runs: [{ slug: "harbor", title: "HARBOR" }, { slug: "spring", title: "SPRING" }],
      steps: [{ from: 0, to: 7 }, { from: 7, to: 4 }],
      games: [{ title: "A", coverUrl: "/a.webp" }, { title: null, coverUrl: null }],
      moments: {
        count: 2, afterDrop: false, highlights: [
          { title: "A", coverUrl: "/a.webp", first: true, comeback: false, advance: { from: 0, to: 7 } },
          { title: null, coverUrl: null, first: false, comeback: true },
        ],
      },
      milestones: undefined, lighthouse: undefined,
      completedChallenges: ["Trophy"], showReviewLink: false,
    });
    expect(execute).toHaveBeenCalledTimes(3);
    const queryFor = (table: string) => execute.mock.calls.find(([sql]) => sql.includes(`from "${table}"`))!;
    expect(queryFor("moves")[1]).toEqual(["p-spring"]);
    expect(queryFor("game_rolls")[1]).toEqual(["p-spring", "passed", "dropped"]);
    expect(queryFor("player_events")[1]).toEqual(["p-spring"]);
    expect(queryFor("player_events")[0]).not.toMatch(/proof|admin_note/);
    expect(queryFor("game_rolls")[0]).not.toMatch(/notes|proof|rating/);
  });

  it("falls back to the newest eligible run and does not invent a finish for a manual closure", async () => {
    const result = await getSeasonMemory([run("draft", "draft"), run("manual", "active", { status: "finished" }), special], "draft");
    expect(result).toMatchObject({ slug: "manual", finishedAt: null });
  });

  it("shows confirmed milestones and personal lighthouse credit only to the owner", async () => {
    const memory = await getSeasonMemory([special], undefined, "ada");
    expect(memory).toMatchObject({
      finishedAt: finish,
      milestones: { positions: [6, 12, 18], reached: [6, 12] },
      lighthouse: { contributed: true, lit: true },
      completedChallenges: ["Trophy"], showReviewLink: true,
    });
  });

  it("keeps the owner's approved contribution even where the team fell short", async () => {
    const memory = await getSeasonMemory([expedition], "ridge", "ada");
    expect(memory?.achievements).toEqual([
      { kind: "bridge", position: 7, completed: true, contributed: true },
      { kind: "observatory", position: 15, completed: false, contributed: true },
    ]);
  });

  it.each([undefined, "sam"])("shows viewer %s only completed expedition sites without personal credit", async (viewer) => {
    const memory = await getSeasonMemory([expedition], "ridge", viewer);
    expect(memory?.achievements).toEqual([
      { kind: "bridge", position: 7, completed: true, contributed: false },
    ]);
  });

  it.each([undefined, "guest"])("shows only the shared beacon to viewer %s", async (viewer) => {
    const memory = await getSeasonMemory([special], "harbor", viewer);
    expect(memory?.lighthouse).toMatchObject({ contributed: false, lit: true });
    expect(memory?.milestones).toBeUndefined();
    expect(memory?.moments).toBeUndefined();
    expect(memory?.games).toEqual([{ title: "A", coverUrl: "/a.webp" }, { title: null, coverUrl: null }]);
    expect(execute.mock.calls.find(([sql]) => sql.includes('from "game_rolls"'))?.[1]).toEqual(["p-harbor", "passed"]);
    expect(memory?.completedChallenges).toEqual([]);
    expect(memory?.showReviewLink).toBe(false);
    expect(execute.mock.calls.some(([sql]) => sql.includes("player_milestones"))).toBe(false);
  });
});
