import { beforeEach, describe, expect, it, vi } from "vitest";
import type { Season } from "@/db/schema";
import { getBoardScreen } from "./get-board-screen";

const io = vi.hoisted(() => ({
  board: vi.fn(), cells: vi.fn(), leaderboard: vi.fn(), rolls: vi.fn(),
  stats: vi.fn(), registry: vi.fn(), viewer: vi.fn(), effects: vi.fn(), objects: vi.fn(),
}));
vi.mock("@/lib/infrastructure/auth/session", () => ({ getCurrentUser: io.viewer }));
vi.mock("@/lib/modules/season/repository/seasons", () => ({ getMainBoard: io.board, getBoardCells: io.cells }));
vi.mock("@/lib/modules/season/repository/players", () => ({
  getLeaderboard: io.leaderboard, getActiveRolls: io.rolls, getSeasonStats: io.stats,
}));
vi.mock("@/lib/modules/iee/registry", () => ({ getSeasonRegistry: io.registry }));
vi.mock("@/lib/modules/iee/repository", () => ({ effectBadgesBySeason: io.effects, boardObjectsBySeason: io.objects }));

const season = { id: "s", slug: "old-run", config: { board: { loop: true, visualTheme: "fantasy" } }, startedAt: null } as Season;
beforeEach(() => {
  vi.clearAllMocks();
  io.board.mockResolvedValue({ id: "board" });
  io.cells.mockResolvedValue([{ position: 0 }, { position: 1 }]);
  io.leaderboard.mockResolvedValue([
    { id: "first", playerId: "a", username: "A", position: 0 },
    { id: "second", playerId: "b", username: "B", position: 1 },
  ]);
  io.rolls.mockResolvedValue([]);
  io.viewer.mockResolvedValue({ id: "b" });
  io.effects.mockResolvedValue(new Map([["second", [{ key: "ward" }]]]));
  io.objects.mockResolvedValue([]);
});

describe("public board screen", () => {
  it("sends the season's custom route to either public board", async () => {
    const route = { template: "waterways", stopsPerSector: 4, biomes: [{ slot: 2, weight: 3 }, { slot: 0, weight: 1 }] };
    const screen = await getBoardScreen({ ...season, config: { board: { route } } });
    expect(screen).toMatchObject({ state: "ready", props: { route } });
  });
  it("matches the viewer and their badges by stable IDs and opens a linked cell, including zero", async () => {
    const screen = await getBoardScreen(season, "0");
    expect(screen).toMatchObject({
      state: "ready", boardId: "board", props: {
        loop: true, theme: "fantasy", initialPosition: 0, focusPlayerId: "second", rulesHref: "/seasons/old-run/rules",
        players: [
          { seasonPlayerId: "first", effects: [] },
          { seasonPlayerId: "second", effects: [{ key: "ward" }] },
        ],
      },
    });
  });

  it.each(["2", "NaN", "", ["1", "2"]])("leaves a spectator in the overview for an invalid target %j", async (cell) => {
    io.viewer.mockResolvedValue(null);
    const screen = await getBoardScreen(season, cell);
    expect(screen.state === "ready" && [screen.props.initialPosition, screen.props.focusPlayerId]).toEqual([undefined, undefined]);
  });

  it("keeps separate empty-board and no-cells states", async () => {
    io.board.mockResolvedValueOnce(null);
    expect(await getBoardScreen(season)).toEqual({ state: "no-board" });
    io.cells.mockResolvedValueOnce([]);
    expect(await getBoardScreen(season)).toEqual({ state: "no-cells" });
    expect(io.registry).not.toHaveBeenCalled();
  });
});
