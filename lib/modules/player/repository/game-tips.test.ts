import { beforeEach, describe, expect, it, vi } from "vitest";
import { getGamePeers, getOwnTips, writeGameTip } from "./game-tips";

const execute = vi.hoisted(() => vi.fn());
vi.mock("@/lib/infrastructure/db", async () => {
  const { drizzle } = await import("drizzle-orm/pg-proxy");
  const db = drizzle(execute);
  // The proxy supports queries but no native transactions. Run both statements on the same adapter.
  return { db: Object.assign(db, { transaction: (run: (tx: typeof db) => Promise<boolean>) => run(db) }) };
});

/** Check the bound scope independently of Drizzle's parameter numbering. */
function statement(index = 0) {
  const [sql, params] = execute.mock.calls[index]! as [string, unknown[]];
  return sql.replace(/\$(\d+)/g, (_, n: string) => JSON.stringify(params[Number(n) - 1]));
}

beforeEach(() => {
  execute.mockReset().mockResolvedValue({ rows: [] });
});

describe("game tip audience", () => {
  it("anchors the lookup to the viewer's open assignment, exact catalog ID and current season", async () => {
    await expect(getGamePeers("viewer-id", "open-id")).resolves.toEqual([]);
    const sql = statement();
    expect(sql).toContain('"assignment"."id" = "open-id"');
    expect(sql).toContain('"viewer"."id" = "assignment"."season_player_id"');
    expect(sql).toContain('"viewer"."player_id" = "viewer-id"');
    expect(sql).toContain('"viewer"."status" = "active"');
    expect(sql).toContain('"assignment"."status" in ("rolled", "in_progress")');
    expect(sql).toContain('"assignment"."resolved_at" is null');
    expect(sql).toContain('"seasons"."id" = "viewer"."season_id"');
    expect(sql).toContain('"seasons"."status" = "active"');
    expect(sql).toContain('"season_players"."season_id" = "viewer"."season_id"');
    expect(sql).toContain('"game_rolls"."game_id" = "assignment"."game_id"');
    expect(sql).not.toMatch(/title|notes|reason|proof|rating|admin_note/);
  });

  it("excludes the viewer, blocked users and inactive peers, but keeps passes by finishers", async () => {
    await getGamePeers("viewer-id", "open-id");
    const sql = statement();
    expect(sql).toContain('"users"."id" <> "viewer-id"');
    expect(sql).toContain('"users"."is_blocked" = false');
    expect(sql).toContain('"game_rolls"."status" = "passed" and "season_players"."status" in ("active", "finished")');
    expect(sql).toContain('"game_rolls"."status" in ("rolled", "in_progress") and "game_rolls"."resolved_at" is null and "season_players"."status" = "active"');
    expect(sql).toContain('"game_tips"."game_roll_id" = "game_rolls"."id" and "game_rolls"."status" = "passed"');
  });

  it("shows a repeat player once with the most recent shared tip, skipping bots and unshared passes", async () => {
    execute.mockResolvedValueOnce({ rows: [
      ["ada", "Ada", "rolled", null],
      ["bot_1234abcd_8", null, "passed", "Bot message"],
      ["lee", null, "in_progress", null],
      ["ada", "Ada", "passed", null],
      ["ada", "Ada", "passed", "Try the bridge."],
      ["ada", "Ada", "passed", "Older version"],
      ["sam", null, "passed", null],
    ] });
    await expect(getGamePeers("viewer-id", "open-id")).resolves.toEqual([
      { username: "ada", displayName: "Ada", passed: true, tip: "Try the bridge." },
      { username: "lee", displayName: null, passed: false, tip: null },
      { username: "sam", displayName: null, passed: true, tip: null },
    ]);
    expect(statement()).toContain('order by "game_rolls"."rolled_at" desc');
  });

  it("does not retain withdrawn text between visits", async () => {
    execute.mockResolvedValueOnce({ rows: [["ada", null, "passed", "Take the stairs"]] })
      .mockResolvedValueOnce({ rows: [["ada", null, "passed", null]] });
    expect((await getGamePeers("viewer-id", "open-id"))[0]?.tip).toBe("Take the stairs");
    expect((await getGamePeers("viewer-id", "open-id"))[0]?.tip).toBeNull();
  });
});

describe("game tip ownership", () => {
  it("loads the owner's tips for one season in HQ or all seasons in history, including closed ones", async () => {
    execute.mockResolvedValueOnce({ rows: [["r1", "Go left"]] });
    await expect(getOwnTips("author", "s1")).resolves.toEqual(new Map([["r1", "Go left"]]));
    expect(statement()).toContain('"season_players"."player_id" = "author"');
    expect(statement()).toContain('"season_players"."season_id" = "s1"');
    await expect(getOwnTips("author")).resolves.toEqual(new Map());
    expect(statement(1)).toContain('"season_players"."player_id" = "author"');
    expect(statement(1)).not.toMatch(/"season_id" =|"status"/);
  });

  it.each([null, "New tip"])("performs no mutation when the roll is not owned or unavailable, body %s", async (body) => {
    await expect(writeGameTip("author", "r1", body)).resolves.toBe(false);
    expect(execute).toHaveBeenCalledOnce();
    const sql = statement();
    expect(sql).toContain('"game_rolls"."id" = "r1"');
    expect(sql).toContain('"season_players"."player_id" = "author"');
    expect(sql).toContain('for update of "game_rolls"');
  });

  it("shares or edits one tip only on a confirmed pass with a game in a running season", async () => {
    execute.mockResolvedValueOnce({ rows: [["r1"]] });
    await expect(writeGameTip("author", "r1", "Head west")).resolves.toBe(true);
    const guard = statement();
    expect(guard).toContain('"game_rolls"."status" = "passed"');
    expect(guard).toContain('"game_rolls"."game_id" is not null');
    expect(guard).toContain('"season_players"."status" in ("active", "finished")');
    expect(guard).toContain('"seasons"."status" = "active"');
    const write = statement(1);
    expect(write).toContain('insert into "game_tips"');
    expect(write).toContain('values ("r1", "Head west")');
    expect(write).toContain('on conflict ("game_roll_id") do update set "body" = "Head west"');
  });

  it("allows the owner to withdraw after the season ends or the game disappears", async () => {
    execute.mockResolvedValueOnce({ rows: [["r1"]] });
    await expect(writeGameTip("author", "r1", null)).resolves.toBe(true);
    const guard = statement();
    expect(guard).toContain('"season_players"."player_id" = "author"');
    expect(guard).not.toMatch(/"status"|"game_id"/);
    expect(statement(1)).toContain('delete from "game_tips" where "game_tips"."game_roll_id" = "r1"');
  });
});
