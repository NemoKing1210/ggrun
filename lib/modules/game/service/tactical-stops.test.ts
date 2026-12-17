import { beforeEach, describe, expect, it, vi } from "vitest";

import { SeasonConfigSchema } from "@/lib/engine";
import { planStop, requestedStop } from "./tactical-stops";

// Inspect the bound SQL at the driver boundary without opening a connection.
const execute = vi.hoisted(() => vi.fn());
vi.mock("@/lib/infrastructure/db", async () => {
  const { drizzle } = await import("drizzle-orm/pg-proxy");
  return { db: drizzle(execute) };
});

const config = SeasonConfigSchema.parse({ iee: { enabled: true, tacticalStops: true } });
const player = { id: "sp-1", position: 3 };

beforeEach(() => {
  execute.mockReset();
});

describe("planStop", () => {
  it.each([
    ["passed", 2], ["passed", 3], ["passed", 4.5], ["passed", 39], ["passed", 40],
    ["rerolled", 4], ["dropped", 4],
  ] as const)("rejects %s with target %s before reading credits", async (outcome, target) => {
    await expect(planStop(config, player, outcome, target)).rejects.toMatchObject({ code: "gameStopInvalid" });
    expect(execute).not.toHaveBeenCalled();
  });

  it.each([
    { iee: { enabled: true, tacticalStops: false } },
    { iee: { enabled: false, tacticalStops: true } },
    { iee: config.iee, board: { loop: true } },
  ])("rejects a stop when the season does not support one", async (settings) => {
    await expect(planStop(SeasonConfigSchema.parse(settings), player, "passed", 4))
      .rejects.toMatchObject({ code: "gameStopInvalid" });
    expect(execute).not.toHaveBeenCalled();
  });

  it("only excludes credits tied to a committed move, oldest approval first", async () => {
    execute.mockResolvedValue({ rows: [["oldest"], ["newest"]] });
    await expect(planStop(config, player, "passed", 4)).resolves.toEqual({ playerEventId: "oldest", target: 4 });

    const [sql, params] = execute.mock.calls[0]!;
    expect(params).toEqual(["sp-1", "approved"]);
    expect(sql).toMatch(/left join "tactical_stops".*"tactical_stops"\."move_id" is not null.*where/);
    expect(sql).toContain('"tactical_stops"."id" is null');
    expect(sql).toContain('order by "player_events"."resolved_at" asc, "player_events"."id" asc');
  });
});

describe("requestedStop", () => {
  it("only reads the private plan for this request and participant, backed by an approved challenge", async () => {
    execute.mockResolvedValue({ rows: [["grant-7", 5]] });
    await expect(requestedStop("req-3", "sp-1")).resolves.toEqual({ playerEventId: "grant-7", target: 5 });

    const [sql, params] = execute.mock.calls[0]!;
    expect(params).toEqual(["req-3", "sp-1", "approved", 1]);
    expect(sql).toContain('"player_events"."id" = "tactical_stops"."player_event_id"');
    expect(sql).toContain('"tactical_stops"."completion_request_id" = $1');
    expect(sql).toContain('"player_events"."season_player_id" = $2');
    expect(sql).toContain('"tactical_stops"."move_id" is null');
  });
});
