import { beforeEach, describe, expect, it, vi } from "vitest";

import { SeasonConfigSchema } from "@/lib/engine";

import { getLighthouseProgress } from "./lighthouse";

// Keep Drizzle's actual joins, projection and date decoding at the test boundary.
const execute = vi.hoisted(() => vi.fn());
vi.mock("@/lib/infrastructure/db", async () => {
  const { drizzle } = await import("drizzle-orm/pg-proxy");
  return { db: drizzle(execute) };
});

const config = SeasonConfigSchema.parse({ iee: { enabled: true, lighthouse: true } });
const start = "2026-03-03T00:00:00Z";
const late = "2026-03-04T00:00:00Z";

function readRows(payload: unknown, roster: unknown[][]) {
  execute.mockImplementation(async (sql: string) => ({
    rows: sql.includes('from "event_log"') ? (payload === undefined ? [] : [[payload]]) : roster,
  }));
}

describe("getLighthouseProgress", () => {
  beforeEach(() => {
    execute.mockReset();
  });

  it.each([
    { enabled: false, lighthouse: true },
    { enabled: true, lighthouse: false },
  ])("does not read the feed or roster for %j", async (iee) => {
    await expect(getLighthouseProgress("s1", SeasonConfigSchema.parse({ iee }))).resolves.toBeUndefined();
    expect(execute).not.toHaveBeenCalled();
  });

  it("uses the frozen goal and keeps identities private, even for an approved viewer", async () => {
    readRows({ lighthouseTarget: 6 }, [
      ["sp1", "Ada", start, start, null],
      ["sp2", "Tom", late, start, "approved"],
      ["sp3", "BOT_abcde123_1", start, start, "approved"],
    ]);

    await expect(getLighthouseProgress("s1", config, "sp2")).resolves.toEqual({
      contributors: 1, target: 6, contributed: true, lit: false,
    });
    await expect(getLighthouseProgress("s1", config, "sp3")).resolves.toEqual({
      contributors: 1, target: 6, contributed: false, lit: false,
    });
  });

  it("requests one row per participant across all approved challenges in the same season", async () => {
    readRows({ lighthouseTarget: 1 }, [["sp1", "Ada", start, start, "approved"]]);
    await expect(getLighthouseProgress("s1", config)).resolves.toEqual({
      contributors: 1, target: 1, contributed: false, lit: true,
    });

    const [feed, roster] = execute.mock.calls;
    expect(feed![1]).toEqual(["s1", "season_started", "season_reset", 1]);
    expect(roster![0]).toMatch(/select distinct .*left join "player_events"/i);
    expect(roster![0]).toContain('"player_events"."season_player_id" = "season_players"."id"');
    expect(roster![1]).toEqual(["s1", "approved", "s1"]);
  });

  it.each([undefined, {}, { lighthouseTarget: 0 }, { lighthouseTarget: "4" }])(
    "reconstructs the starting roster for %j and accepts late contributors",
    async (payload) => {
      readRows(payload, [
        ["sp1", "Ada", start, start, null],
        ["sp2", "Tom", start, start, "approved"],
        ["sp3", "Lena", late, start, "approved"],
        ["sp4", "Vic", late, start, null],
        ["sp5", "bot_1234abcd_1", start, start, "approved"],
        ["sp6", "bot_1234abcd_2", start, start, null],
      ]);
      await expect(getLighthouseProgress("s1", config, "sp1")).resolves.toEqual({
        contributors: 2, target: 2, contributed: false, lit: true,
      });
    },
  );

  it("keeps an empty roster unlit", async () => {
    readRows(undefined, []);
    await expect(getLighthouseProgress("s1", config)).resolves.toEqual({
      contributors: 0, target: 1, contributed: false, lit: false,
    });
  });
});
