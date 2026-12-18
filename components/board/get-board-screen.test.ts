import { beforeEach, describe, expect, it, vi } from "vitest";
import type { Season } from "@/db/schema";
import { coreRegistry } from "@/lib/modules/iee/registry";
import { getBoardScreen, getBoardViewer } from "./get-board-screen";

const io = vi.hoisted(() => ({
  reached: vi.fn(),
  board: vi.fn(), cells: vi.fn(), leaderboard: vi.fn(), rolls: vi.fn(),
  stats: vi.fn(), registry: vi.fn(), viewer: vi.fn(), effects: vi.fn(), objects: vi.fn(),
  held: vi.fn(), active: vi.fn(), targets: vi.fn(), standing: vi.fn(), pending: vi.fn(), picks: vi.fn(),
}));
vi.mock("@/lib/infrastructure/db", () => ({
  db: { select: () => ({ from: () => ({ where: io.reached }) }) },
}));
vi.mock("@/lib/infrastructure/auth/session", async (original) => ({
  ...await original<typeof import("@/lib/infrastructure/auth/session")>(), getCurrentUser: io.viewer,
}));
vi.mock("@/lib/modules/season/repository/seasons", () => ({ getMainBoard: io.board, getBoardCells: io.cells }));
vi.mock("@/lib/modules/season/repository/players", () => ({
  getLeaderboard: io.leaderboard, getActiveRolls: io.rolls, getSeasonStats: io.stats,
}));
vi.mock("@/lib/modules/iee/registry", async (original) => ({
  ...await original<typeof import("@/lib/modules/iee/registry")>(), getSeasonRegistry: io.registry,
}));
vi.mock("@/lib/modules/iee/repository", () => ({
  effectBadgesBySeason: io.effects, boardObjectsBySeason: io.objects,
  listHeldItems: io.held, listActiveEffects: io.active, listTargetOptions: io.targets, standingBySeason: io.standing,
}));
vi.mock("@/lib/modules/iee/decisions", () => ({ listPendingDecisions: io.pending }));
vi.mock("@/lib/modules/catalog/repository", () => ({ pickOffers: io.picks }));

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
  io.registry.mockResolvedValue(coreRegistry());
  io.held.mockResolvedValue([]);
  io.active.mockResolvedValue([]);
  io.targets.mockResolvedValue([]);
  io.standing.mockResolvedValue(new Map());
  io.pending.mockResolvedValue([]);
});

describe("public board screen", () => {
  it("only exposes the account fields needed for navigation, including in preview mode", async () => {
    const identity = { id: "b", username: "B", displayName: "Bear", avatarUrl: "/b.png" };
    io.viewer.mockResolvedValue({ ...identity, email: "private@example.org", passwordHash: "secret", role: "judge" });
    expect(await getBoardViewer()).toEqual({ ...identity, isStaff: true });
    io.viewer.mockResolvedValue(null);
    expect(await getBoardViewer()).toBeNull();
  });

  it("loads the holder's own bag, current game, choices and restrictions for the active season", async () => {
    const registry = coreRegistry();
    io.leaderboard.mockResolvedValue([
      { id: "first", playerId: "a", status: "active", username: "A", position: 0 },
      { id: "second", playerId: "b", status: "active", username: "B", position: 1, balancePoints: 17 },
    ]);
    io.rolls.mockResolvedValue([
      { username: "A", gameTitle: "Someone else's game", rolledAt: new Date(0) },
      { username: "B", gameTitle: "Test game", rolledAt: new Date(0) },
    ]);
    io.held.mockResolvedValue([
      { id: "one", revisionId: registry.item("genre_pick")!.revisionId, chargesLeft: 1, source: "wheel" },
      { id: "two", revisionId: registry.item("era_pick")!.revisionId, chargesLeft: 1, source: "wheel" },
      { id: "lost", revisionId: "gone" },
    ]);
    io.active.mockResolvedValue([
      { id: "a", revisionId: registry.effect("ward")!.revisionId, remaining: 3, castByUsername: "B" },
    ]);
    io.picks.mockResolvedValue({ genres: ["RPG"], decades: [2010] });
    io.targets.mockResolvedValue([{ seasonPlayerId: "first", targetable: true }]);
    io.standing.mockResolvedValue(new Map([["second", { forbidItems: true }], ["first", { untargetable: true }]]));
    io.pending.mockResolvedValue([{ id: "pending", context: "private" }]);
    const screen = await getBoardScreen({
      ...season, status: "active", config: { iee: { enabled: true, allowTargetingOthers: true } },
    });
    expect(screen).toMatchObject({ props: { character: { participant: {
      position: 1, finish: 1, balancePoints: 17, gameTitle: "Test game", status: "active",
      inventory: {
        selfId: "second", selfPosition: 1, hasOpenRoll: true, deciding: true, forbidden: true, inactive: false,
        items: [
          { id: "one", pick: { kind: "genre", options: ["RPG"] } },
          { id: "two", pick: { kind: "years", options: [2010] } },
        ],
        statuses: [{ id: "a", remaining: 3, castByUsername: "B", view: { key: "ward" } }],
        targets: [{ seasonPlayerId: "first", untargetable: true, canInspectInventory: true }],
      },
    } } } });
    expect(io.held).toHaveBeenCalledWith("second", registry);
    expect(io.active).toHaveBeenCalledWith("second", registry);
    expect(io.picks).toHaveBeenCalledExactlyOnceWith("second");
    expect(JSON.stringify(screen)).not.toContain("private");
  });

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
      const ownsBag = status === "active" && enabled && viewerId === "b";
      expect(io.held).toHaveBeenCalledTimes(ownsBag ? 1 : 0);
      expect(io.targets).not.toHaveBeenCalled();
      expect(io.picks).not.toHaveBeenCalled();
      if (screen.state === "ready") {
        const character = screen.props.character;
        if (ownsBag) {
          expect(character.participant?.inventory).toMatchObject({
            selfId: "second", allowTargeting: false, inactive: viewerStatus !== "active",
          });
        } else {
          expect(character.participant?.inventory).toBeUndefined();
        }
        if (viewerId !== "b") expect(character.participant).toBeUndefined();
      }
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
