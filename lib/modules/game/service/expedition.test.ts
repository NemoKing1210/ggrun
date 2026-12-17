import { beforeEach, describe, expect, it, vi } from "vitest";

import { SeasonConfigSchema } from "@/lib/engine/config";
import { getExpeditionSites } from "./expedition";

const execute = vi.hoisted(() => vi.fn());
vi.mock("@/lib/infrastructure/db", async () => {
  const { drizzle } = await import("drizzle-orm/pg-proxy");
  return { db: drizzle(execute) };
});

const run = { id: "run", status: "active", startedAt: new Date(1) } as const;
const config = SeasonConfigSchema.parse({
  board: { size: 24 }, iee: { enabled: true, expedition: { bridge: "craft", observatory: "stars", target: 2 } },
});
const viewer = { id: "me", status: "active" } as const;
const passes: unknown[][] = [];
const assignments: unknown[][] = [];
const templates: unknown[][] = [];

describe("team discoveries and personal offers", () => {
  beforeEach(() => {
    passes.length = assignments.length = templates.length = 0;
    execute.mockReset().mockImplementation(async (sql: string) => {
      if (sql.includes('from "moves"')) return { rows: passes };
      if (sql.includes('from "player_events"')) return { rows: assignments };
      if (sql.includes('from "event_templates"')) return { rows: templates };
      throw new Error(sql);
    });
  });

  it("does no work for existing runs and loops", async () => {
    expect(await getExpeditionSites(run, SeasonConfigSchema.parse({}))).toEqual([]);
    expect(await getExpeditionSites(run, { ...config, board: { ...config.board, loop: true } })).toEqual([]);
    expect(execute).not.toHaveBeenCalled();
  });

  it("uses only human crossings tied to confirmed passes in this season, including a leap over both sites", async () => {
    passes.push(["bot_abcd1234_1", 0, 23], ["runner", 8, 15], ["runner", 7, 2]);
    expect((await getExpeditionSites(run, config)).map((s) => s.state)).toEqual(["hidden", "open"]);
    const [sql, params] = execute.mock.calls.find(([query]) => query.includes('from "moves"'))!;
    expect(params).toContain("run");
    expect(params).toContain("passed");
    expect(sql).toContain('"game_rolls"."resolved_at" is not null');
    expect(sql).toContain('"game_rolls"."season_player_id" = "moves"."season_player_id"');
    expect(sql).toContain('"game_rolls"."id" = "moves"."game_roll_id"');
    passes.push(["other", 6, 19]);
    expect((await getExpeditionSites(run, config)).map((s) => s.state)).toEqual(["open", "open"]);
  });

  it("counts approvals by distinct humans at each site and keeps individual states out of public data", async () => {
    assignments.push(
      ["me", "tester", "craft", "expedition", "approved", null, null],
      ["me", "tester", "craft", "expedition", "approved", null, null],
      ["bot", "bot_1234abcd_1", "craft", "expedition", "approved", null, null],
      ["second", "other", "craft", "expedition", "submitted", null, null],
      ["third", "pilot", "craft", "cell_event", "approved", null, null],
      ["fourth", "friend", "craft", "expedition", "rejected", null, null],
      ["me", "tester", "stars", "expedition", "assigned", null, new Date(1).toISOString()],
    );
    expect(await getExpeditionSites(run, config)).toEqual([
      { kind: "bridge", position: 7, contributors: 1, target: 2, state: "open" },
      { kind: "observatory", position: 15, contributors: 0, target: 2, state: "open" },
    ]);
    const [sql, params] = execute.mock.calls.find(([query]) => query.includes('from "player_events"'))!;
    expect(params).toContain("run");
    expect(sql).not.toMatch(/proof|admin_note|reward|description_md/);
    expect(execute.mock.calls.some(([query]) => query.includes("event_templates"))).toBe(false);
    assignments.push(["fifth", "ada", "craft", "expedition", "approved", null, null]);
    const owner = await getExpeditionSites(run, config, viewer, "hq");
    expect(owner).toMatchObject([
      { myStatus: "approved", state: "completed", contributors: 2 },
      { myStatus: "revision", state: "open", contributors: 0 },
    ]);
    expect(owner.some((s) => s.canJoin || s.offer)).toBe(false);
  });

  it("still lets a finisher help after success, with the template and acceptance token exclusive to HQ", async () => {
    templates.push(["id", "craft", "Bridge", "Find a route", { points: 2 }, true, 12, true, "staff", null, null]);
    assignments.push(["a", "Ada", "craft", "expedition", "approved"], ["b", "Eve", "craft", "expedition", "approved"]);
    const player = { ...viewer, status: "finished" } as const;
    const [board] = await getExpeditionSites(run, config, player);
    expect(board).toEqual({ kind: "bridge", position: 7, target: 2, contributors: 2, state: "completed", canJoin: true });
    const [hq] = await getExpeditionSites(run, config, player, "hq");
    expect(hq.offer).toEqual({
      token: expect.stringMatching(/^[0-9a-f]{64}$/), title: "Bridge", descriptionMd: "Find a route",
      requiresProof: true, defaultDeadlineHours: 12, reward: { points: 2 },
    });
    const [paused] = await getExpeditionSites({ ...run, status: "paused" }, config, viewer);
    expect(paused.canJoin).toBeUndefined();
    const [withdrawn] = await getExpeditionSites(run, config, { ...viewer, status: "withdrawn" }, "hq");
    expect(withdrawn.offer).toBeUndefined();
    templates.length = 0;
    const [retired] = await getExpeditionSites(run, config, player, "hq");
    expect(retired.canJoin).toBeUndefined();
    expect(retired.unavailable).toBe(true);
    expect(retired.state).toBe("completed");
    const [existing] = await getExpeditionSites(run, config, { id: "a", status: "active" }, "hq");
    expect(existing.myStatus).toBe("approved");
    expect(existing.unavailable).toBeUndefined();
  });
});
