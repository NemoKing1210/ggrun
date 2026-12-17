import { beforeEach, describe, expect, it, vi } from "vitest";

import { SeasonConfigSchema } from "@/lib/engine/config";
import { getMilestoneProgress } from "./milestones";

const execute = vi.hoisted(() => vi.fn());
vi.mock("@/lib/infrastructure/db", async () => {
  const { drizzle } = await import("drizzle-orm/pg-proxy");
  return { db: drizzle(execute) };
});

const season = SeasonConfigSchema.parse({
  board: { size: 24, visualTheme: "fantasy" },
  iee: { enabled: true, milestones: true, routeChapters: true },
});

describe("personal chapter stamps", () => {
  beforeEach(() => {
    execute.mockReset().mockResolvedValue({ rows: [] });
  });

  it("counts a skipped chapter as reached and awards only the exact approved assignment", async () => {
    execute.mockResolvedValueOnce({ rows: [
      [18, "last", "submitted"], [6, "first", "approved"], [12, null, null], [22, "other", "approved"],
    ] });
    const result = await getMilestoneProgress(season, "runner");
    expect(result?.reached).toEqual([6, 12, 18]);
    expect(result?.chapters).toEqual([
      { position: 6, slot: 1, track: "mastery", theme: "fantasy", challengeId: "first", stamped: true },
      { position: 12, slot: 2, track: "discovery", theme: "fantasy" },
      { position: 18, slot: 3, track: "community", theme: "fantasy", challengeId: "last", stamped: false },
    ]);
    const [sql, params] = execute.mock.calls[0];
    expect(params).toEqual(["milestone", "runner"]);
    expect(sql).toContain('"player_events"."season_player_id" = "player_milestones"."season_player_id"');
    expect(sql).toContain('"player_events"."source_move_id" = "player_milestones"."move_id"');
    expect(sql).toContain('"player_events"."event_key" = "player_milestones"."selected_key"');
    expect(sql).not.toMatch(/proof|admin_note|reward/);
  });

  it("never looks up a spectator's progress and hides disabled checkpoints", async () => {
    const result = await getMilestoneProgress(season);
    expect(result?.reached).toEqual([]);
    expect(result?.chapters?.map(({ position }) => position)).toEqual([6, 12, 18]);
    expect(result?.chapters?.some((chapter) => "challengeId" in chapter || "stamped" in chapter)).toBe(false);
    const off = { ...season, iee: { ...season.iee, milestones: false } };
    expect(await getMilestoneProgress(off, "runner")).toBeUndefined();
    expect(execute).not.toHaveBeenCalled();
  });
});
