import { describe, expect, it } from "vitest";
import { withCurrentGames } from "./current-games";

describe("map player game information", () => {
  it("attaches the latest public assignment to the right participant and drops stale selections", () => {
    const party = ["ari", "zed", "ion"].map((username) => ({ seasonPlayerId: username, username, position: 1 }));
    const row = { username: "ari", gameTitle: "First", platform: "PC", genres: ["RPG"], description: "Explore the valley." };
    const roster = withCurrentGames(party, [row, { ...row, gameTitle: "Second" }, {
      username: "ion", gameTitle: null, genres: null, platform: null, description: null,
    }]);
    expect(roster.map((player) => player.currentGame)).toEqual([
      { title: "Second", platform: "PC", genres: ["RPG"], description: "Explore the valley." },
      null, { title: null, genres: [], platform: null, description: null },
    ]);
    expect(withCurrentGames(roster, [])[0].currentGame).toBeNull();
  });
});
