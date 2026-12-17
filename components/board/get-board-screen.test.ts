import { beforeEach, describe, expect, it, vi } from "vitest";
import type { Season } from "@/db/schema";
import { getBoardScreen } from "./get-board-screen";

const io = vi.hoisted(() => ({
  reached: vi.fn(),
  board: vi.fn(), cells: vi.fn(), leaderboard: vi.fn(), rolls: vi.fn(),
  stats: vi.fn(), registry: vi.fn(), viewer: vi.fn(), effects: vi.fn(), objects: vi.fn(),
}));
vi.mock("@/lib/infrastructure/db", () => ({
  db: { select: () => ({ from: () => ({ where: io.reached }) }) },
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
  it("returns only reached route positions for the viewer and no private data for spectators", async () => {
    const run = { ...season, config: { iee: { enabled: true, milestones: true }, board: { size: 14 } } };
    io.reached.mockResolvedValue([{ position: 18 }, { position: 6 }]);
    expect(await getBoardScreen(run)).toMatchObject({
      props: { milestones: { positions: [6, 12], reached: [6] } },
    });
    io.viewer.mockResolvedValue(null);
    expect(await getBoardScreen(run)).toMatchObject({
      props: { milestones: { positions: [6, 12], reached: [] } },
    });
    expect(io.reached).toHaveBeenCalledOnce();
  });

  it.each([
    ["active", true, "b", "active", "active", true],
    ["active", true, "b", "finished", "finished", true],
    ["paused", true, "b", "active", "active", false],
    ["archived", true, "b", "active", "active", false],
    ["active", false, "b", "active", "active", false],
    ["active", true, null, "active", "active", false],
    ["active", true, "outsider", "active", "active", false],
    ["active", true, "b", "withdrawn", "active", false],
    ["active", true, "b", "active", "eliminated", false],
  ] as const)("limits bag inspection by season %s, items enabled %s, visitor %s (%s) and peer %s",
    async (status, enabled, viewerId, viewerStatus, targetStatus, allowed) => {
      io.viewer.mockResolvedValue(viewerId ? { id: viewerId } : null);
      io.leaderboard.mockResolvedValue([
        { id: "first", playerId: "a", status: targetStatus, username: "A", position: 0 },
        { id: "second", playerId: "b", status: viewerStatus, username: "B", position: 0 },
        { id: "blocked", playerId: "c", status: "active", username: "C", position: 0, isBlocked: true },
      ]);
      const screen = await getBoardScreen({
        ...season, status, config: { iee: { enabled, revealDropsInFeed: false, allowTargetingOthers: false } },
      });
      expect(screen).toMatchObject({ state: "ready", props: { players: [
        { seasonPlayerId: "first", canInspectInventory: allowed },
        { seasonPlayerId: "second", canInspectInventory: false },
        { seasonPlayerId: "blocked", canInspectInventory: false },
      ] } });
    });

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
