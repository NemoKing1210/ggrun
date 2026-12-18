import { describe, expect, it } from "vitest";
import { groupTurns } from "./feed-turns";
import type { SerializedFeedRow } from "./feed-wire";

const result: SerializedFeedRow = {
  id: "drop", seasonId: "season", seasonPlayerId: "runner", eventType: "game_dropped",
  username: "ada", displayName: "Ada", avatarUrl: null, lastSeenAt: null,
  createdAt: "2026-03-01T22:00:00.000Z", payload: { title: "Doom", dice: [4, 1] },
};
const move = { ...result, id: "move", eventType: "moved", payload: { from: 5, to: 0, dice: [4, 1] } };

describe("groupTurns", () => {
  it("pairs a drop ending on cell zero regardless of ordering within one transaction", () => {
    for (const pair of [[move, result], [result, move]]) {
      expect(groupTurns(pair)).toEqual([{ entry: result, move }]);
    }
  });

  it.each([
    { seasonId: "another" },
    { seasonPlayerId: "someone-else" },
    { username: "other" },
    { createdAt: "2026-03-01T22:00:00.001Z" },
    { eventType: "moved_out_of_turn" },
    { payload: { from: 5, to: 0 } },
    { payload: { from: 5, to: 0, dice: [1, 4] } },
    { payload: { from: 5, dice: [4, 1] } },
  ])("keeps both records when evidence conflicts or is missing %j", (change) => {
    const other = { ...move, ...change };
    expect(groupTurns([other, result])).toEqual([{ entry: other }, { entry: result }]);
  });

  it("never guesses between duplicate events, detached players or lone rows in a category", () => {
    for (const rows of [
      [move, { ...move, id: "extra" }, result],
      [move, { ...result, id: "extra" }, result],
      [move, result].map((row) => ({ ...row, seasonPlayerId: null })),
      [move], [result],
    ]) {
      expect(groupTurns(rows)).toEqual(rows.map((entry) => ({ entry })));
    }
  });
});
