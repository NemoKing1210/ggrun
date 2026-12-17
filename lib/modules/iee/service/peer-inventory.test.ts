import { beforeEach, describe, expect, it, vi } from "vitest";
import { DEFAULT_SEASON_CONFIG } from "@/lib/engine";
import { CORE_DOCS, CORE_ENTRY_IDS } from "@/lib/engine/iee/core-docs";
import { getPeerInventoryAction } from "../actions/peer-inventory";
import { coreCatalog } from "../registry/catalog.test-helpers";

const auth = vi.hoisted(() => ({ getCurrentUser: vi.fn() }));
const seasons = vi.hoisted(() => ({ getActiveSeason: vi.fn() }));
const players = vi.hoisted(() => ({ getSeasonPlayerForUser: vi.fn() }));
const inventory = vi.hoisted(() => ({ getInventoryPeer: vi.fn(), listActiveInstances: vi.fn() }));
const play = vi.hoisted(() => ({ loadPlaySet: vi.fn() }));
vi.mock("@/lib/infrastructure/auth/session", () => auth);
vi.mock("@/lib/modules/season/repository/seasons", () => seasons);
vi.mock("@/lib/modules/season/repository/players", () => players);
vi.mock("../repository/instances", () => inventory);
vi.mock("../catalog/repository", () => play);

const target = "a565b7ee-e422-4397-be51-b103f9330b34";
const viewer = { id: "my-seat", playerId: "me", seasonId: "s", status: "active" };
const peer = { seasonId: "s", playerId: "rival", isBlocked: false, status: "active" };
const season = (enabled = true, revealDropsInFeed = true) => ({
  id: "s",
  config: {
    ...DEFAULT_SEASON_CONFIG,
    iee: { ...DEFAULT_SEASON_CONFIG.iee, enabled, allowTargetingOthers: false, revealDropsInFeed },
  },
});
const held = CORE_DOCS.find((entry) => entry.entryId === CORE_ENTRY_IDS.hex_scroll)!;
const item = {
  seasonId: "s", id: "private-copy", kind: "item", revisionId: held.revisionId, chargesLeft: 2,
  params: { steps: 4 }, source: "cell_bonus", chosen: { target: "secret" },
};
const [swamp] = coreCatalog({ swamp: {} });
const effect = {
  seasonId: "s", id: "private-effect", kind: "effect", revisionId: swamp!.revisionId,
  remaining: 3, ownerPlayerId: "caster",
};

beforeEach(() => {
  vi.resetAllMocks();
  auth.getCurrentUser.mockResolvedValue({ id: "me" });
  seasons.getActiveSeason.mockResolvedValue(season());
  players.getSeasonPlayerForUser.mockResolvedValue(viewer);
  inventory.getInventoryPeer.mockResolvedValue(peer);
  inventory.listActiveInstances.mockResolvedValue([item, effect]);
  // The held item is no longer in the catalog. Its exact revision remains playable.
  play.loadPlaySet.mockResolvedValue({
    catalog: [{ row: swamp, doc: CORE_DOCS.find((entry) => entry.entryId === swamp!.entryId)!.doc }],
    held: [held],
    art: {},
  });
});

describe("peer inventory access", () => {
  it("rejects malformed identifiers before calling the database", async () => {
    await expect(getPeerInventoryAction("not-an-id")).resolves.toBeNull();
    expect(auth.getCurrentUser).not.toHaveBeenCalled();
  });

  it.each([
    ["guest or blocked session", () => auth.getCurrentUser.mockResolvedValue(null)],
    ["no current season", () => seasons.getActiveSeason.mockResolvedValue(null)],
    ["invalid rules", () => seasons.getActiveSeason.mockResolvedValue({ id: "s", config: null })],
    ["items disabled", () => seasons.getActiveSeason.mockResolvedValue(season(false))],
    ["spectator", () => players.getSeasonPlayerForUser.mockResolvedValue(null)],
    ["withdrawn viewer", () => players.getSeasonPlayerForUser.mockResolvedValue({ ...viewer, status: "withdrawn" })],
    ["eliminated viewer", () => players.getSeasonPlayerForUser.mockResolvedValue({ ...viewer, status: "eliminated" })],
    ["absent target", () => inventory.getInventoryPeer.mockResolvedValue(null)],
    ["same account", () => inventory.getInventoryPeer.mockResolvedValue({ ...peer, playerId: "me" })],
    ["other season", () => inventory.getInventoryPeer.mockResolvedValue({ ...peer, seasonId: "old" })],
    ["blocked target", () => inventory.getInventoryPeer.mockResolvedValue({ ...peer, isBlocked: true })],
    ["withdrawn target", () => inventory.getInventoryPeer.mockResolvedValue({ ...peer, status: "withdrawn" })],
    ["eliminated target", () => inventory.getInventoryPeer.mockResolvedValue({ ...peer, status: "eliminated" })],
  ] as const)("refuses a %s without reading instances or the registry", async (_, arrange) => {
    arrange();
    await expect(getPeerInventoryAction(target)).resolves.toBeNull();
    expect(inventory.listActiveInstances).not.toHaveBeenCalled();
    expect(play.loadPlaySet).not.toHaveBeenCalled();
  });

  it("shows revision-specific cards and counters even with targeting disabled, without owner metadata", async () => {
    inventory.listActiveInstances.mockResolvedValue([
      item, { ...item, id: "second", chargesLeft: 1 }, effect,
      { ...effect, kind: "roll_condition" }, { ...item, revisionId: "missing" },
      { ...effect, seasonId: "other" }, { ...item, revisionId: effect.revisionId },
    ]);
    const view = expect.objectContaining({ key: "hex_scroll", revisionId: held.revisionId, kind: "item" });
    await expect(getPeerInventoryAction(target)).resolves.toEqual({
      items: [{ view, chargesLeft: 2 }, { view, chargesLeft: 1 }],
      statuses: [{ view: expect.objectContaining({ key: "swamp", kind: "effect" }), remaining: 3 }],
      itemsHidden: false,
    });
    expect(players.getSeasonPlayerForUser).toHaveBeenCalledWith("s", "me");
    expect(inventory.getInventoryPeer).toHaveBeenCalledWith(target);
    expect(inventory.listActiveInstances).toHaveBeenCalledExactlyOnceWith(target);
    expect(play.loadPlaySet).toHaveBeenCalledExactlyOnceWith("s");
  });

  it("allows finishers to inspect one another and distinguishes an empty bag from a refusal", async () => {
    inventory.getInventoryPeer.mockResolvedValue({ ...peer, status: "finished" });
    players.getSeasonPlayerForUser.mockResolvedValue({ ...viewer, status: "finished" });
    inventory.listActiveInstances.mockResolvedValue([]);
    await expect(getPeerInventoryAction(target)).resolves.toEqual({ items: [], statuses: [], itemsHidden: false });
    expect(play.loadPlaySet).not.toHaveBeenCalled();
  });

  it("shows only effects when drops are private and reveals no item count", async () => {
    seasons.getActiveSeason.mockResolvedValue(season(true, false));
    await expect(getPeerInventoryAction(target)).resolves.toEqual({
      items: [], statuses: [{ view: expect.objectContaining({ key: "swamp" }), remaining: 3 }], itemsHidden: true,
    });
    inventory.listActiveInstances.mockResolvedValue([item, item]);
    const hidden = await getPeerInventoryAction(target);
    inventory.listActiveInstances.mockResolvedValue([]);
    await expect(getPeerInventoryAction(target)).resolves.toEqual(hidden);
  });

  it("keeps a temporary read failure distinguishable from an empty bag", async () => {
    inventory.listActiveInstances.mockRejectedValue(new Error("offline"));
    await expect(getPeerInventoryAction(target)).rejects.toThrow("offline");
  });
});
