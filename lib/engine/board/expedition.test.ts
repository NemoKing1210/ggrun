import { describe, expect, it } from "vitest";
import { SeasonConfigSchema } from "../config";
import { expeditionChanged, expeditionConflict, expeditionLocations, expeditionPositions } from "./expedition";

const draft = () => SeasonConfigSchema.parse({
  board: { size: 24 },
  iee: { enabled: true, expedition: { bridge: "craft", observatory: "stars" } },
});

describe("team event placement", () => {
  it("uses the playing distance, with independent events and no implied default in a legacy season", () => {
    const config = draft();
    expect(expeditionLocations(config)).toEqual([
      { kind: "bridge", key: "craft", position: 7, target: 2 },
      { kind: "observatory", key: "stars", position: 15, target: 2 },
    ]);
    delete config.iee.expedition!.bridge;
    expect(expeditionLocations(config)).toEqual([{ kind: "observatory", key: "stars", position: 15, target: 2 }]);
    config.iee.enabled = false;
    expect(expeditionLocations(config)).toEqual([]);
    expect(expeditionLocations(SeasonConfigSchema.parse({ iee: { enabled: true } }))).toEqual([]);
  });

  it("requires two different interior cells on a linear course", () => {
    expect(expeditionPositions({ loop: false, size: 7 })).toBeUndefined();
    expect(expeditionPositions({ loop: true, size: 24 })).toBeUndefined();
    for (let size = 8; size <= 200; size++) {
      const { bridge, observatory } = expeditionPositions({ size, loop: false })!;
      expect(bridge > 0 && bridge < observatory && observatory < size - 1).toBe(true);
    }
  });

  it("refuses ambiguous slots and gives the regular pool no duplicate offer", () => {
    const config = draft();
    config.iee.events.push("stars");
    expect(expeditionConflict(config)).toBe(true);
    expect(expeditionLocations(config)).toEqual([]);
    config.iee.events.length = 0;
    config.iee.expedition!.bridge = "stars";
    expect(expeditionConflict(config)).toBe(true);
    expect(expeditionLocations(config)).toEqual([]);
  });

  it.each([0, -2, 1.5, 101])("rejects a target of %s", (target) => {
    expect(SeasonConfigSchema.safeParse({ iee: { expedition: { bridge: "x", target } } }).success).toBe(false);
  });

  it("locks only configured locations, keys and goal after launch", () => {
    const run = draft();
    const edit = draft();
    edit.iee.enabled = false;
    edit.board.visualTheme = "fantasy";
    expect(expeditionChanged(run, edit)).toBe(false);
    edit.board.size = 23;
    expect(expeditionChanged(run, edit)).toBe(true);
    delete run.iee.expedition!.observatory;
    delete edit.iee.expedition!.observatory;
    expect(expeditionChanged(run, edit)).toBe(false);
    edit.iee.expedition!.target = 3;
    expect(expeditionChanged(run, edit)).toBe(true);
    edit.iee.expedition = undefined;
    expect(expeditionChanged(run, edit)).toBe(true);
  });
});
