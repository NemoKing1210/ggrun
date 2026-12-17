import { beforeEach, describe, expect, it, vi } from "vitest";

import { rerollRequests } from "@/db/schema";
import { db } from "@/lib/infrastructure/db";
import { createRerollRequest } from "./requests";
import { countRerollsForGame, lockOpenRoll } from "./rolls";

const execute = vi.hoisted(() => vi.fn());
vi.mock("@/lib/infrastructure/db", async () => {
  const { drizzle } = await import("drizzle-orm/pg-proxy");
  return { db: drizzle(execute) };
});

function statement() {
  expect(execute).toHaveBeenCalledOnce();
  const [sql, params] = execute.mock.calls[0]! as [string, unknown[]];
  return sql.replace(/\$(\d+)/g, (_, n: string) => JSON.stringify(params[Number(n) - 1]));
}

describe("reroll permissions and limits", () => {
  beforeEach(() => {
    execute.mockReset().mockResolvedValue({ rows: [] });
  });

  it("only locks an unresolved game belonging to the named participant", async () => {
    execute.mockResolvedValue({ rows: [["roll-1"]] });
    await expect(lockOpenRoll(db, "sp-1", "roll-1")).resolves.toBe(true);
    const sql = statement();
    expect(sql).toContain('"id" = "roll-1"');
    expect(sql).toContain('"season_player_id" = "sp-1"');
    expect(sql).toContain('"status" in ("rolled", "in_progress")');
    expect(sql).toContain('"resolved_at" is null');
    expect(sql).toContain("for update");
  });

  it("returns false when the roll closed before the lock was acquired", async () => {
    await expect(lockOpenRoll(db, "sp-1", "roll-1")).resolves.toBe(false);
  });

  it.each([true, false])("stores the technical flag %s with a pending request", async (technical) => {
    const request = { seasonPlayerId: "sp-1", gameRollId: "roll-1", reason: "Out of stock", technical, status: "pending" };
    const saved = { ...request, id: "request-1" };
    const values = vi.fn().mockReturnValue({ returning: async () => [saved] });
    const insert = vi.fn().mockReturnValue({ values });
    await expect(createRerollRequest("sp-1", "roll-1", request.reason, technical, { insert })).resolves.toEqual(saved);
    expect(insert).toHaveBeenCalledWith(rerollRequests);
    expect(values).toHaveBeenCalledWith(request);
    expect(execute).not.toHaveBeenCalled();
  });

  it("excludes only approved technical replacements of the counted roll from the per-game limit", async () => {
    execute.mockResolvedValue({ rows: [[2]] });
    await expect(countRerollsForGame("sp-1", "game-1")).resolves.toBe(2);
    const sql = statement();
    expect(sql).toContain('"season_player_id" = "sp-1"');
    expect(sql).toContain('"game_id" = "game-1"');
    expect(sql).toContain('"status" = "rerolled"');
    expect(sql).toMatch(/not exists .*from "reroll_requests"/);
    expect(sql).toContain('"reroll_requests"."game_roll_id" = "game_rolls"."id"');
    expect(sql).toContain('"reroll_requests"."status" = "approved"');
    expect(sql).toContain('"reroll_requests"."technical" = true');
  });
});
