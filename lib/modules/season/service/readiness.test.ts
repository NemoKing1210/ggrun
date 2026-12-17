import { describe, expect, it } from "vitest";

import { DEFAULT_SEASON_CONFIG } from "@/lib/engine/config/defaults";
import type { SeasonConfig } from "@/lib/engine/types";
import { seasonReadiness } from "./readiness";

const eventCell = { position: 5, cellType: "event", config: {} };

function withEvents(...events: string[]): SeasonConfig {
  const config = structuredClone(DEFAULT_SEASON_CONFIG);
  config.iee = { ...config.iee, enabled: true, events };
  return config;
}

describe("seasonReadiness", () => {
  it("keeps team slots separate, warns about a small roster and handles retired templates", () => {
    const config = withEvents();
    config.iee.expedition = { bridge: "planks", target: 3 };
    config.iee.lighthouse = config.iee.tacticalStops = true;
    expect(seasonReadiness(config, [], ["planks"], 3)).toEqual([]);
    expect(seasonReadiness(config, [], ["planks"], 2)).toEqual([{ code: "smallExpeditionRoster", count: 2, target: 3 }]);
    expect(seasonReadiness(config, [eventCell], ["planks"], 3)).toEqual([{ code: "noActiveEvents" }]);
    config.iee.lighthouse = config.iee.tacticalStops = false;
    expect(seasonReadiness(config, [], [], 3)).toEqual([{ code: "unavailableEvents", keys: ["planks"] }]);
    config.board.loop = true;
    expect(seasonReadiness(config, [], ["planks"], 3)).toEqual([{ code: "noExpeditionRoute" }]);
  });
  it("uses the actual number of biome entrances and flags a missing transition", () => {
    const cfg = withEvents("photo");
    cfg.iee.milestones = cfg.iee.routeChapters = true;
    cfg.board.route = { template: "trail", stopsPerSector: 4, biomes: [{ slot: 1, weight: 1 }] };
    expect(seasonReadiness(cfg, [], ["photo"])).toEqual([{ code: "noChapters" }]);
    cfg.board.route.biomes.push({ slot: 3, weight: 1 });
    expect(seasonReadiness(cfg, [], ["photo"])).toEqual([]);
  });
  it("reports a missing pin without counting it against available challenges", () => {
    const config = withEvents("photo", "retired");
    config.iee.challengeOnFirstRoll = true;
    config.iee.firstRollEvent = "retired";
    expect(seasonReadiness(config, [eventCell], ["photo"])).toEqual([
      { code: "missingOpener" }, { code: "unavailableEvents", keys: ["retired"] },
    ]);
    config.iee.events = ["photo"];
    expect(seasonReadiness(config, [eventCell], ["photo", "retired"])).toEqual([{ code: "missingOpener" }]);
  });

  it("checks the saved layout for a usable risk and reward pair on a base pass", () => {
    const config = structuredClone(DEFAULT_SEASON_CONFIG);
    config.board.bypasses = true;
    const cells = ["start", "normal", "bonus", "normal", "penalty", "normal"].map((cellType, position) =>
      ({ cellType, position, config: {} }));
    expect(seasonReadiness(config, cells, [])).toEqual([]);
    cells[3].cellType = "teleport";
    expect(seasonReadiness(config, cells, [])).toEqual([{ code: "noBypasses" }]);
    config.board.loop = true;
    expect(seasonReadiness(config, cells, [])).toEqual([]);
  });

  it.each(["lighthouse", "tacticalStops"] as const)("warns about %s without a challenge source", (feature) => {
    const config = withEvents();
    config.iee[feature] = true;
    expect(seasonReadiness(config, [], [])).toEqual([{ code: "noActiveEvents" }]);
    config.iee.events = ["photo"];
    expect(seasonReadiness(config, [], ["photo"])).toEqual([{ code: "noEventCells" }]);
    config.iee.challengeOnFirstRoll = true;
    expect(seasonReadiness(config, [], ["photo"])).toEqual([]);
  });

  it("uses the actual layout even after the host edits the generated event count", () => {
    const config = withEvents("photo");
    expect(seasonReadiness(config, [], ["photo"])).toEqual([{ code: "noEventCells" }]);
    config.board.eventCount = 0;
    expect(seasonReadiness(config, [eventCell], ["photo"])).toEqual([]);
    config.iee.enabled = false;
    expect(seasonReadiness(config, [eventCell], ["photo"])).toEqual([{ code: "eventsDisabled" }]);
    expect(seasonReadiness(config, [], ["photo"])).toEqual([]);
  });

  it("requires an active template attached to the season for event cells to work", () => {
    for (const config of [withEvents(), withEvents("retired")]) {
      expect(seasonReadiness(config, [eventCell], ["other"])).toEqual([{ code: "noActiveEvents" }]);
      expect(seasonReadiness(config, [], ["other"])).toEqual([]);
    }
  });

  it("identifies each unavailable template once when the pool is partially usable", () => {
    const config = withEvents("photo", "retired", "deleted", "retired");
    expect(seasonReadiness(config, [eventCell], ["photo"])).toEqual([
      { code: "unavailableEvents", keys: ["retired", "deleted"] },
    ]);
  });

  it("accounts for the opener using one unique challenge before landing on any event cell", () => {
    const config = withEvents("photo", "photo");
    config.iee.challengeOnFirstRoll = true;
    expect(seasonReadiness(config, [], [])).toEqual([{ code: "noActiveEvents" }]);
    expect(seasonReadiness(config, [], ["photo"])).toEqual([]);
    expect(seasonReadiness(config, [eventCell], ["photo"])).toEqual([{ code: "singleTemplate" }]);
    config.iee.events.push("video");
    expect(seasonReadiness(config, [eventCell], ["photo", "video"])).toEqual([]);
  });

  it("counts unique active templates across crossings and the first draw without requiring event cells", () => {
    const config = withEvents("one", "two", "two", "three");
    config.iee.milestones = true;
    const active = ["one", "two", "three"];
    expect(seasonReadiness(config, [], active)).toEqual([]);
    config.iee.challengeOnFirstRoll = true;
    expect(seasonReadiness(config, [], active)).toEqual([{ code: "smallMilestonePool", available: 3, required: 4 }]);
    config.board.size = 13;
    expect(seasonReadiness(config, [], active)).toEqual([]);
    config.iee.challengeOnFirstRoll = false;
    expect(seasonReadiness(config, [], [])).toEqual([{ code: "noActiveEvents" }]);
    config.board.loop = true;
    expect(seasonReadiness(config, [], active)).toEqual([{ code: "invalidMilestones" }]);
  });

  it("flags jumps in either direction strictly beyond a full pass roll", () => {
    const config = withEvents();
    config.dice = { ...config.dice, sides: 4, passDiceCount: 2 };
    const cells = [
      { position: 1, cellType: "teleport", config: { target: 9 } },
      { position: 2, cellType: "teleport", config: { target: 11 } },
      { position: 9, cellType: "custom", config: { effectKey: "teleport", target: 0 } },
      { position: 11, cellType: "teleport", config: { target: 3 } },
    ];
    expect(seasonReadiness(config, cells, [])).toEqual([
      { code: "longPortals", maxPass: 8, portals: [{ from: 2, to: 11 }, { from: 9, to: 0 }] },
    ]);
  });

  it("uses reachable destinations and ignores ineffective or malformed portals", () => {
    const config = withEvents();
    config.board.size = 20;
    const cells = [
      { position: 15, cellType: "teleport", config: { target: 100 } },
      { position: 14, cellType: "teleport", config: { effectKey: "bonus", target: 0 } },
      { position: 13, cellType: "teleport", config: null },
      { position: 12, cellType: "teleport", config: { target: "0" } },
      { position: 11, cellType: "teleport", config: { target: 0.5 } },
    ];
    expect(seasonReadiness(config, cells, [])).toEqual([]);
  });

  it("keeps challenge warnings on loops while skipping portal distances", () => {
    const config = withEvents();
    const cells = [eventCell, { position: 38, cellType: "teleport", config: { target: 0 } }];
    expect(seasonReadiness(config, cells, [])).toHaveLength(2);
    config.board.loop = true;
    expect(seasonReadiness(config, cells, [])).toEqual([{ code: "noActiveEvents" }]);
  });
});
