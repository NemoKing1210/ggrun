import { beforeEach, describe, expect, it, vi } from "vitest";
import { ZodError } from "zod";

import type { Season } from "@/db/schema";
import {
  boardCells,
  boards,
  eventLog,
  gameRolls,
  ledgerEntries,
  moves,
  playerEvents,
  rerollRequests,
  seasonPlayers,
  seasons,
} from "@/db/schema";
import { DEFAULT_SEASON_CONFIG, SeasonConfigSchema } from "@/lib/engine";
import { routeFromTemplate } from "@/lib/engine/board/route";
import { generateBoardCells } from "@/lib/modules/catalog/pool/board-generator";
import type { ExecContext } from "@/lib/modules/iee/executor";
import type { ContextInput } from "@/lib/modules/iee/executor/context";
import { memoryStore } from "@/lib/modules/iee/executor/memory-store.test-helpers";
import { coreRegistry } from "@/lib/modules/iee/registry";

import { changeSeasonStatus,
  createSeason,
  createSeasonSchema,
  resetSeason,
  updateSeasonSettings,
} from "./seasons";

const dbFake = vi.hoisted(() => {
  const selectResults: unknown[][] = [];
  const insertResults: unknown[][] = [];
  const inserts: { table: unknown; values: unknown }[] = [];
  const updates: { table: unknown; values: Record<string, unknown> }[] = [];
  const deletes: unknown[] = [];
  const state = { transactions: 0 };

  function chain(table: unknown, consume: () => unknown[]) {
    const c: Record<string, unknown> = {};
    c.from = () => c;
    c.where = () => c;
    c.orderBy = () => c;
    c.limit = () => c;
    c.for = () => c;
    c.groupBy = () => c;
    c.innerJoin = () => c;
    c.leftJoin = () => c;
    c.set = (values: Record<string, unknown>) => {
      updates.push({ table, values });
      return c;
    };
    c.values = (values: unknown) => {
      inserts.push({ table, values });
      return c;
    };
    c.returning = () => c;
    c.then = (resolve: (value: unknown[]) => unknown) => Promise.resolve(consume()).then(resolve);
    return c;
  }

  const db = {
    select: () => chain(undefined, () => selectResults.shift() ?? []),
    insert: (table: unknown) => chain(table, () => insertResults.shift() ?? []),
    update: (table: unknown) => chain(table, () => []),
    delete: (table: unknown) => {
      const c = chain(table, () => []);
      c.where = () => {
        deletes.push(table);
        return c;
      };
      return c;
    },
    transaction: async (fn: (tx: unknown) => Promise<unknown>) => {
      state.transactions += 1;
      return fn(db);
    },
    query: { seasons: { findFirst: vi.fn() }, boards: { findFirst: vi.fn() } },
  };

  return {
    db,
    state,
    selectResults,
    insertResults,
    inserts,
    updates,
    deletes,
    reset: () => {
      selectResults.length = 0;
      insertResults.length = 0;
      inserts.length = 0;
      updates.length = 0;
      deletes.length = 0;
      state.transactions = 0;
      db.query.seasons.findFirst.mockReset();
      db.query.boards.findFirst.mockReset();
    },
  };
});
vi.mock("@/lib/infrastructure/db", () => ({ db: dbFake.db }));

/** IEE state is reset through the real executor, over an in-memory store. */
const context = vi.hoisted(() => ({ executionContext: vi.fn() }));
vi.mock("@/lib/modules/iee/executor/context", () => context);
let ieeMem = memoryStore();

const session = vi.hoisted(() => ({ getCurrentUser: vi.fn(), isStaff: vi.fn() }));
vi.mock("@/lib/infrastructure/auth/session", () => session);

const eventsInfra = vi.hoisted(() => ({ logAdminAction: vi.fn(), logEvent: vi.fn() }));
vi.mock("@/lib/infrastructure/events", () => eventsInfra);

const logger = vi.hoisted(() => ({
  log: { debug: vi.fn(), info: vi.fn(), warn: vi.fn(), error: vi.fn() },
}));
vi.mock("@/lib/infrastructure/logger", () => logger);

const seasonsRepo = vi.hoisted(() => ({ getSeasonById: vi.fn() }));
vi.mock("@/lib/modules/season/repository/seasons", () => seasonsRepo);

const notifications = vi.hoisted(() => ({
  notifySeasonParticipants: vi.fn(),
  notifyUser: vi.fn(),
}));
vi.mock("@/lib/modules/notifications/service", () => notifications);

const seasonNames = vi.hoisted(() => ({ generateSeasonTitle: vi.fn() }));
vi.mock("@/lib/shared/utils/season-names", () => seasonNames);

/** The catalog's own rules are tested in its module; here only the hand-off. */
const catalog = vi.hoisted(() => ({ saveSeasonCatalog: vi.fn(), auditCatalogSave: vi.fn() }));
vi.mock("@/lib/modules/iee/catalog", () => catalog);

const ieeRepo = vi.hoisted(() => ({ getEventTemplatesByKeys: vi.fn() }));
vi.mock("@/lib/modules/iee/repository", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/modules/iee/repository")>()),
  ...ieeRepo,
}));

const ACTOR = { id: "admin-1", role: "admin" };
const SEASON_ID = "11111111-1111-1111-1111-111111111111";

function season(overrides: Partial<Season> = {}): Season {
  return {
    id: SEASON_ID,
    slug: "run-1",
    title: "Run 1",
    status: "draft",
    config: {},
    rulesMd: null,
    startedAt: null,
    finishedAt: null,
    createdBy: null,
    createdAt: new Date(0),
    ...overrides,
  };
}

function seasonInserts() {
  return dbFake.inserts.filter((i) => i.table === seasons);
}
function updateValues(table: unknown) {
  return dbFake.updates.filter((u) => u.table === table).map((u) => u.values);
}

beforeEach(() => {
  dbFake.reset();
  session.getCurrentUser.mockReset();
  session.isStaff.mockReset();
  session.getCurrentUser.mockResolvedValue(ACTOR);
  session.isStaff.mockReturnValue(true);
  eventsInfra.logAdminAction.mockReset();
  eventsInfra.logEvent.mockReset();
  seasonsRepo.getSeasonById.mockReset();
  notifications.notifySeasonParticipants.mockReset();
  notifications.notifySeasonParticipants.mockResolvedValue(undefined);
  seasonNames.generateSeasonTitle.mockReset();
  seasonNames.generateSeasonTitle.mockReturnValue("Neon Run");
  logger.log.info.mockClear();
  logger.log.debug.mockClear();
  logger.log.error.mockClear();
  catalog.saveSeasonCatalog.mockReset();
  catalog.auditCatalogSave.mockReset();
  ieeRepo.getEventTemplatesByKeys.mockReset();
  ieeRepo.getEventTemplatesByKeys.mockResolvedValue([]);
});

describe("createSeasonSchema", () => {
  it("accepts a minimal title-only payload and trims nothing extra", () => {
    expect(createSeasonSchema.parse({ title: "Run", slug: "run-1" })).toEqual({ title: "Run", slug: "run-1" });
  });

  it("rejects an empty title, a non-slug slug and an oversized title", () => {
    expect(createSeasonSchema.safeParse({ title: "", slug: "run" }).success).toBe(false);
    expect(createSeasonSchema.safeParse({ title: "Run", slug: "Not A Slug" }).success).toBe(false);
    expect(createSeasonSchema.safeParse({ title: "x".repeat(201), slug: "run" }).success).toBe(false);
    expect(createSeasonSchema.safeParse({ title: "Run", slug: "run", cloneBoardFromSeasonId: "nope" }).success).toBe(false);
  });

  it("normalises a partial config through SeasonConfigSchema", () => {
    const parsed = createSeasonSchema.parse({ title: "Run", slug: "run", config: { dice: { sides: 10 } } });
    expect(parsed.config?.dice.sides).toBe(10);
    expect(parsed.config?.board.size).toBe(40);
  });
});

describe("createSeason", () => {
  it("requires staff", async () => {
    session.isStaff.mockReturnValue(false);
    await expect(createSeason({ title: "Run", slug: "run" })).rejects.toMatchObject({
      code: "adminStaffRequired",
    });
    expect(dbFake.state.transactions).toBe(0);
  });

  it("reuses the requested slug when free and creates a board from the config", async () => {
    dbFake.selectResults.push([]);
    dbFake.insertResults.push([{ id: "season-9" }], [{ id: "board-9" }]);

    const id = await createSeason({
      title: " Final Run ",
      slug: "  Final Run!! ",
      config: { board: { size: 10, distribution: "manual" } },
    });

    expect(id).toBe("season-9");
    const [seasonInsert] = seasonInserts();
    expect(seasonInsert!.values).toMatchObject({ slug: "final-run", title: "Final Run" });

    const boardCellsInsert = dbFake.inserts.find((i) => i.table === boardCells);
    expect(boardCellsInsert).toBeDefined();
    const cells = boardCellsInsert!.values as Array<{ position: number; cellType: string }>;
    expect(cells).toHaveLength(10);
    expect(cells.map((c) => c.position)).toEqual([0, 1, 2, 3, 4, 5, 6, 7, 8, 9]);
    expect(cells.map((c) => c.cellType)).toEqual([
      "start",
      "bonus",
      "bonus",
      "bonus",
      "bonus",
      "penalty",
      "penalty",
      "penalty",
      "penalty",
      "finish",
    ]);

    expect(eventsInfra.logAdminAction).toHaveBeenCalledWith({
      actorId: ACTOR.id,
      actionType: "season_created",
      targetType: "season",
      targetId: "season-9",
      payload: { title: "Final Run", slug: "final-run" },
    });
  });

  it("suffixes the slug until it finds a free name", async () => {
    dbFake.selectResults.push([{ slug: "run" }], [{ slug: "run-2" }], []);
    dbFake.insertResults.push([{ id: "season-9" }], [{ id: "board-9" }]);

    await createSeason({ title: "Run", slug: "run", config: { board: { size: 3 } } });

    expect(seasonInserts()[0]!.values).toMatchObject({ slug: "run-3" });
  });

  it("generates a title and slug when the payload carries neither", async () => {
    dbFake.selectResults.push([], []);
    dbFake.insertResults.push([{ id: "season-9" }], [{ id: "board-9" }]);

    await createSeason({});

    expect(seasonNames.generateSeasonTitle).toHaveBeenCalled();
    expect(seasonInserts()[0]!.values).toMatchObject({ title: "Neon Run", slug: "neon-run" });
  });

  it("clones board cells from another season, dropping source ids", async () => {
    dbFake.selectResults.push([], [{ position: 0, cellType: "start", label: "Start", config: {} }]);
    dbFake.insertResults.push([{ id: "season-9" }], [{ id: "board-new" }]);
    dbFake.db.query.seasons.findFirst.mockResolvedValue({ id: "seed", slug: "seed" });
    dbFake.db.query.boards.findFirst.mockResolvedValue({ id: "board-src" });

    await createSeason({
      title: "Clone",
      slug: "clone",
      cloneBoardFromSeasonId: "22222222-2222-4222-8222-222222222222",
    });

    const boardCellsInsert = dbFake.inserts.find((i) => i.table === boardCells);
    expect(boardCellsInsert!.values).toEqual([
      { boardId: "board-new", position: 0, cellType: "start", label: "Start", config: {} },
    ]);
  });

  it.each([true, false])("inherits a clone's route and world unless explicitly overridden (override %s)", async (override) => {
    const original = routeFromTemplate("waterways");
    const custom = { ...routeFromTemplate("highlands"), stopsPerSector: 3 };
    dbFake.selectResults.push([], [
      { position: 0, cellType: "start", label: null, config: {} },
      { position: 1, cellType: "custom", label: "Moon Bridge", config: { effectKey: "bonus" } },
    ]);
    dbFake.insertResults.push([{ id: "season-9" }], [{ id: "board-new" }]);
    dbFake.db.query.seasons.findFirst.mockResolvedValue({ id: "source", config: {
      board: { route: original, visualTheme: "fantasy", loop: true, size: 10 }, dice: { sides: 12 },
    } });
    dbFake.db.query.boards.findFirst.mockResolvedValue({ id: "src-board" });
    await createSeason({
      title: "Copy", slug: "copy", cloneBoardFromSeasonId: "22222222-2222-4222-8222-222222222222",
      ...(override && { config: { board: { route: custom, visualTheme: "auto" } } }),
    });
    expect(seasonInserts()[0].values).toMatchObject({ config: {
      board: { size: 2, loop: true, route: override ? custom : original, visualTheme: override ? "auto" : "fantasy" },
      dice: { sides: DEFAULT_SEASON_CONFIG.dice.sides },
    } });
    expect(dbFake.inserts.find((i) => i.table === boardCells)?.values).toContainEqual({
      boardId: "board-new", position: 1, cellType: "custom", label: "Moon Bridge", config: { effectKey: "bonus" },
    });
  });

  it("falls back to a generated board when the clone source has no board", async () => {
    dbFake.selectResults.push([]);
    dbFake.insertResults.push([{ id: "season-9" }], [{ id: "board-new" }]);
    dbFake.db.query.seasons.findFirst.mockResolvedValue({ id: "seed" });
    dbFake.db.query.boards.findFirst.mockResolvedValue(null);

    await createSeason({
      title: "Clone",
      slug: "clone",
      cloneBoardFromSeasonId: "22222222-2222-4222-8222-222222222222",
      config: { board: { size: 4, distribution: "manual" } },
    });

    const cells = dbFake.inserts.find((i) => i.table === boardCells)!.values as unknown[];
    expect(cells).toHaveLength(4);
  });

  it("rejects a payload whose regenerated slug is empty before touching the database", async () => {
    dbFake.selectResults.push([]);
    await expect(createSeason({ title: "###", slug: "!!!" })).rejects.toBeInstanceOf(ZodError);
    expect(dbFake.state.transactions).toBe(0);
    expect(seasonInserts()).toHaveLength(0);
  });
});

describe("changeSeasonStatus", () => {
  const legal: Array<[Season["status"], Season["status"]]> = [
    ["draft", "active"],
    ["draft", "archived"],
    ["active", "paused"],
    ["active", "finished"],
    ["paused", "active"],
    ["paused", "finished"],
    ["finished", "archived"],
  ];

  it.each(legal)("allows %s -> %s and records the transition", async (from, to) => {
    dbFake.selectResults.push([season({ status: from })]);
    if (to === "active") dbFake.selectResults.push([]);

    await changeSeasonStatus(SEASON_ID, to);

    expect(updateValues(seasons)).toEqual([{
      status: to,
      ...(from === "draft" && to === "active" && { startedAt: expect.any(Date) }),
      ...(to === "finished" && { finishedAt: expect.any(Date) }),
    }]);
    expect(eventsInfra.logAdminAction).toHaveBeenCalledWith({
      actorId: ACTOR.id,
      actionType: `season_status_${to}`,
      targetType: "season",
      targetId: SEASON_ID,
      payload: { from, to },
    }, expect.objectContaining({ tx: dbFake.db }));
  });

  it.each([
    [{}, 0],
    [{ points: { startingBalance: 25 } }, 25],
    [{ points: { startingBalance: -1 } }, 0],
  ] as const)("initializes the roster on first launch with settings %j", async (config, balancePoints) => {
    dbFake.selectResults.push([season({ status: "draft", config })], []);

    await changeSeasonStatus(SEASON_ID, "active");

    expect(updateValues(seasonPlayers)).toEqual([
      { position: 0, balancePoints, streakPass: 0, streakDrop: 0 },
    ]);
    expect(eventsInfra.logEvent).toHaveBeenCalledWith({
      seasonId: SEASON_ID,
      eventType: "season_started",
      payload: {},
    }, expect.objectContaining({ tx: dbFake.db }));
    expect(notifications.notifySeasonParticipants).toHaveBeenCalledWith(SEASON_ID, "season_started", {
      seasonId: SEASON_ID,
      seasonSlug: "run-1",
      seasonTitle: "Run 1",
    });
  });

  it.each([[0, 1], [3, 2], [10, 6]])("freezes the lighthouse goal for %i starting humans", async (count, target) => {
    const config = { iee: { enabled: true, lighthouse: true } };
    const humans = Array.from({ length: count }, (_, i) => ({ username: `runner-${i}` }));
    dbFake.selectResults.push([season({ config })], [], [...humans, { username: "bot_abcdef12_1" }]);

    await changeSeasonStatus(SEASON_ID, "active");

    expect(eventsInfra.logEvent).toHaveBeenCalledWith({
      seasonId: SEASON_ID,
      eventType: "season_started",
      payload: { lighthouseTarget: target },
    }, expect.objectContaining({ tx: dbFake.db }));
  });

  it("resumes a paused season without changing its original start or any participant progress", async () => {
    const config = { points: { startingBalance: 25 }, iee: { enabled: true, lighthouse: true } };
    const paused = season({ status: "paused", startedAt: new Date(500), config });
    dbFake.selectResults.push([paused], [], [{ username: "latecomer" }]);

    await changeSeasonStatus(SEASON_ID, "active");

    expect(updateValues(seasons)).toEqual([{ status: "active" }]);
    expect(updateValues(seasonPlayers)).toEqual([]);
    expect(dbFake.deletes).toEqual([]);
    expect(dbFake.selectResults).toEqual([[{ username: "latecomer" }]]);
    expect(eventsInfra.logEvent).not.toHaveBeenCalled();
    expect(notifications.notifySeasonParticipants).not.toHaveBeenCalled();
  });

  it("never announces a start if the feed write aborts the transaction", async () => {
    dbFake.selectResults.push([season()], []);
    const announce = vi.fn();
    eventsInfra.logAdminAction.mockImplementationOnce((_, transaction) => transaction.afterCommit.push(announce));
    eventsInfra.logEvent.mockRejectedValueOnce(new Error("feed unavailable"));

    await expect(changeSeasonStatus(SEASON_ID, "active")).rejects.toThrow("feed unavailable");

    expect(announce).not.toHaveBeenCalled();
    expect(notifications.notifySeasonParticipants).not.toHaveBeenCalled();
  });

  it("swallows a notification failure on start", async () => {
    dbFake.selectResults.push([season()], []);
    notifications.notifySeasonParticipants.mockRejectedValue(new Error("socket down"));

    await expect(changeSeasonStatus(SEASON_ID, "active")).resolves.toBeUndefined();
    expect(logger.log.error).toHaveBeenCalledWith("notifications.season_started.failed", expect.anything());
  });

  it("refuses an illegal transition with the from/to params and does not write", async () => {
    dbFake.selectResults.push([season()]);
    await expect(changeSeasonStatus(SEASON_ID, "finished")).rejects.toMatchObject({
      code: "adminInvalidTransition",
      params: { from: "draft", to: "finished" },
    });
    expect(dbFake.updates).toEqual([]);
    expect(eventsInfra.logAdminAction).not.toHaveBeenCalled();
  });

  it("treats archived as terminal", async () => {
    dbFake.selectResults.push([season({ status: "archived" })]);
    await expect(changeSeasonStatus(SEASON_ID, "active")).rejects.toMatchObject({
      code: "adminInvalidTransition",
      params: { from: "archived", to: "active" },
    });
  });

  it.each(["draft", "paused"] as const)("blocks %s -> active when another season is live", async (status) => {
    dbFake.selectResults.push([season({ status })], [{ id: "other", title: "Other Run" }]);

    await expect(changeSeasonStatus(SEASON_ID, "active")).rejects.toMatchObject({
      code: "adminActiveSeasonExists",
      params: { title: "Other Run" },
    });
    expect(dbFake.updates).toEqual([]);
    expect(eventsInfra.logAdminAction).not.toHaveBeenCalled();
  });

  it("reports a missing season", async () => {
    dbFake.selectResults.push([]);
    await expect(changeSeasonStatus(SEASON_ID, "active")).rejects.toMatchObject({
      code: "adminSeasonNotFound",
    });
  });

  it("requires staff", async () => {
    session.isStaff.mockReturnValue(false);
    await expect(changeSeasonStatus(SEASON_ID, "active")).rejects.toMatchObject({
      code: "adminStaffRequired",
    });
    expect(dbFake.state.transactions).toBe(0);
  });
});

describe("resetSeason", () => {
  const CASCADE_TABLES = [rerollRequests, ledgerEntries, playerEvents, moves, gameRolls];

  beforeEach(() => {
    ieeMem = memoryStore();
    context.executionContext.mockReset();
    context.executionContext.mockImplementation(
      async (input: ContextInput): Promise<ExecContext> => ({
        store: ieeMem.store,
        seasonId: input.seasonId,
        registry: coreRegistry(),
        config: input.config,
        seasonRollSeq: input.seasonRollSeq ?? 0,
        actorUserId: input.actorUserId ?? null,
        rng: () => 0.5,
        snapshot: async () => {
          throw new Error("a reset reads no snapshot");
        },
        anchorFor: async () => ({ anchorRollSeq: 0 }),
      }),
    );
  });

  /** One live item in the season being reset and one in another season. */
  async function seedInstances() {
    for (const seasonId of [SEASON_ID, "other-season"]) {
      const hex = coreRegistry().get("hex_scroll")!;
      await ieeMem.store.insertInstance({
        id: `inst-${seasonId}`,
        seasonId,
        entryId: hex.entryId,
        revisionId: hex.revisionId,
        kind: "item",
        holderKind: "player",
        holderPlayerId: "sp1",
        ownerPlayerId: null,
        params: {},
        chargesLeft: 1,
        remaining: null,
        remainingUnit: null,
        anchorRollSeq: null,
        source: "cell_bonus",
        sourceMoveId: null,
        causeJournalId: null,
        grantedRollSeq: 3,
      });
    }
  }

  it("clears the season's items, effects and journal through the executor, and opens the new journal", async () => {
    seasonsRepo.getSeasonById.mockResolvedValue(season({ status: "finished" }));
    dbFake.selectResults.push([], [{ id: "sp1" }]);
    await seedInstances();

    await resetSeason(SEASON_ID);

    expect(context.executionContext).toHaveBeenCalledWith(
      expect.objectContaining({
        tx: dbFake.db,
        seasonId: SEASON_ID,
        config: DEFAULT_SEASON_CONFIG.iee,
        seasonRollSeq: 0,
        actorUserId: ACTOR.id,
      }),
    );
    expect(ieeMem.instances.map((i) => i.seasonId)).toEqual(["other-season"]);
    expect(ieeMem.journal).toEqual([
      expect.objectContaining({ seasonId: SEASON_ID, op: "reset", outcome: { instances: 1, journal: 0 } }),
    ]);
  });

  it("clears every per-player table and re-seeds balances from the stored config", async () => {
    seasonsRepo.getSeasonById.mockResolvedValue(
      season({ status: "finished", config: { points: { startingBalance: 25 } } }),
    );
    dbFake.selectResults.push([], [{ id: "sp1" }, { id: "sp2" }]);

    await resetSeason(SEASON_ID);

    expect(dbFake.deletes).toEqual([...CASCADE_TABLES, eventLog]);
    expect(updateValues(seasonPlayers)).toEqual([
      {
        position: 0,
        balancePoints: 25,
        streakPass: 0,
        streakDrop: 0,
        rerollsUsed: 0,
        rollSeq: 0,
        status: "active",
      },
    ]);
    const seasonPatch = updateValues(seasons)[0]!;
    expect(seasonPatch.status).toBe("active");
    expect(seasonPatch.startedAt).toBeInstanceOf(Date);
    expect(seasonPatch.finishedAt).toBeNull();
    expect(eventsInfra.logAdminAction).toHaveBeenCalledWith({
      actorId: ACTOR.id,
      actionType: "season_reset",
      targetType: "season",
      targetId: SEASON_ID,
    }, expect.objectContaining({ tx: dbFake.db }));
    expect(eventsInfra.logEvent).toHaveBeenCalledWith({
      seasonId: SEASON_ID,
      eventType: "season_reset",
      payload: { by: ACTOR.id },
    }, expect.objectContaining({ tx: dbFake.db }));
  });

  it("resets the lighthouse with a new goal from the current roster", async () => {
    const config = { iee: { enabled: true, lighthouse: true } };
    seasonsRepo.getSeasonById.mockResolvedValue(season({ status: "finished", config }));
    dbFake.selectResults.push([], [{ id: "sp1" }, { id: "sp2" }], [{ username: "Ada" }, { username: "Tom" }]);
    const announce = vi.fn();
    eventsInfra.logEvent.mockImplementationOnce((_, transaction) => transaction.afterCommit.push(announce));

    await resetSeason(SEASON_ID);

    expect(eventsInfra.logEvent).toHaveBeenCalledWith({
      seasonId: SEASON_ID,
      eventType: "season_reset",
      payload: { by: ACTOR.id, lighthouseTarget: 2 },
    }, expect.objectContaining({ tx: dbFake.db }));
    expect(announce).toHaveBeenCalledOnce();
  });

  it("never announces a reset if writing the new season event fails", async () => {
    seasonsRepo.getSeasonById.mockResolvedValue(season({ status: "finished" }));
    dbFake.selectResults.push([], []);
    const announce = vi.fn();
    eventsInfra.logAdminAction.mockImplementationOnce((_, transaction) => transaction.afterCommit.push(announce));
    eventsInfra.logEvent.mockRejectedValueOnce(new Error("feed unavailable"));

    await expect(resetSeason(SEASON_ID)).rejects.toThrow("feed unavailable");
    expect(announce).not.toHaveBeenCalled();
  });

  it("falls back to the default balance when the stored config is invalid", async () => {
    seasonsRepo.getSeasonById.mockResolvedValue(
      season({ status: "finished", config: { points: { startingBalance: -5 } } }),
    );
    dbFake.selectResults.push([], [{ id: "sp1" }]);

    await resetSeason(SEASON_ID);

    expect(updateValues(seasonPlayers)[0]).toMatchObject({ balancePoints: 0 });
  });

  it("skips the empty roster update but still clears the event log and the IEE state", async () => {
    seasonsRepo.getSeasonById.mockResolvedValue(season({ status: "finished" }));
    dbFake.selectResults.push([], []);
    await seedInstances();

    await resetSeason(SEASON_ID);

    expect(ieeMem.instances.map((i) => i.seasonId)).toEqual(["other-season"]);
    expect(dbFake.deletes).toEqual([eventLog]);
    expect(updateValues(seasonPlayers)).toEqual([]);
    expect(updateValues(seasons)).toHaveLength(1);
  });

  it("refuses to reset while another season is active", async () => {
    seasonsRepo.getSeasonById.mockResolvedValue(season({ status: "finished" }));
    dbFake.selectResults.push([{ id: "other", title: "Other" }]);

    await expect(resetSeason(SEASON_ID)).rejects.toMatchObject({
      code: "adminActiveSeasonExists",
      params: { title: "Other" },
    });
    expect(dbFake.state.transactions).toBe(0);
  });

  it("reports a missing season", async () => {
    seasonsRepo.getSeasonById.mockResolvedValue(null);
    await expect(resetSeason(SEASON_ID)).rejects.toMatchObject({ code: "adminSeasonNotFound" });
  });

  it("requires staff", async () => {
    session.isStaff.mockReturnValue(false);
    await expect(resetSeason(SEASON_ID)).rejects.toMatchObject({ code: "adminStaffRequired" });
  });
});

describe("updateSeasonSettings", () => {
  it("rejects duplicate or unavailable reservations before changing a season", async () => {
    ieeRepo.getEventTemplatesByKeys.mockResolvedValue([]);
    for (const iee of [
      { events: ["a"], expedition: { bridge: "a" } },
      { expedition: { bridge: "a", observatory: "a" } },
      { expedition: { bridge: "retired" } },
    ]) {
      dbFake.selectResults.push([{ status: "draft", config: {} }]);
      await expect(updateSeasonSettings({ seasonId: SEASON_ID, config: { iee } })).rejects.toMatchObject({ code: "adminExpeditionPool" });
    }
    expect(dbFake.updates).toEqual([]);
  });

  it("reserves the team reward in the season catalog even without a regular pool", async () => {
    const iee = { enabled: true, expedition: { bridge: "plan", target: 2 } };
    ieeRepo.getEventTemplatesByKeys.mockResolvedValue([{ key: "plan", reward: { itemKey: "genre_pick" } }]);
    dbFake.selectResults.push([{ status: "draft", config: {} }], [{ id: "board-1" }], generateBoardCells(DEFAULT_SEASON_CONFIG));
    await updateSeasonSettings({ seasonId: SEASON_ID, config: { iee }, catalog: [] });
    expect(catalog.saveSeasonCatalog).toHaveBeenCalledWith(dbFake.db, SEASON_ID, [], { requiredSlugs: ["genre_pick"] });
  });

  it.each(["active", "paused", "finished"])("locks the numbered fork layout of a %s season", async (status) => {
    const board = { size: 120, crossroads: true };
    for (const edit of [{ size: 60 }, { loop: true }, { crossroads: false }]) {
      dbFake.selectResults.push([{ status, config: { board } }]);
      await expect(updateSeasonSettings({ seasonId: SEASON_ID, config: { board: { ...board, ...edit } } }))
        .rejects.toMatchObject({ code: "adminForksLocked" });
    }
    dbFake.selectResults.push([{ status, config: {} }]);
    await expect(updateSeasonSettings({ seasonId: SEASON_ID, config: { board } })).rejects.toMatchObject({ code: "adminForksLocked" });
    expect(dbFake.updates).toEqual([]);
  });

  it.each([{ loop: true }, { size: 10 }, { bypasses: true }])("refuses incompatible fork settings in drafts %o", async (edit) => {
    dbFake.selectResults.push([{ status: "draft", config: {} }]);
    await expect(updateSeasonSettings({ seasonId: SEASON_ID, config: { board: { crossroads: true, ...edit } } }))
      .rejects.toMatchObject({ code: "adminForksLocked" });
    expect(dbFake.updates).toEqual([]);
  });

  it.each(["active", "paused", "finished"])("keeps team goals and their positions stable in a %s season", async (status) => {
    const config = { iee: { enabled: true, expedition: { bridge: "plan", target: 2 } } };
    for (const edit of [{ board: { size: 12 } }, { iee: {} }, { iee: { expedition: { bridge: "plan", target: 1 } } }]) {
      dbFake.selectResults.push([{ status, config }]);
      await expect(updateSeasonSettings({ seasonId: SEASON_ID, config: edit })).rejects.toMatchObject({ code: "adminExpeditionLocked" });
    }
    expect(dbFake.updates).toEqual([]);
  });
  it.each(["active", "paused", "finished"])("keeps the original checkpoint scheme in a %s season", async (status) => {
    const config = SeasonConfigSchema.parse({ iee: { enabled: true, milestones: true, routeChapters: true } });
    for (const edit of [
      { ...config, iee: { ...config.iee, routeChapters: false } },
      { ...config, board: { ...config.board, route: routeFromTemplate("highlands") } },
    ]) {
      dbFake.selectResults.push([{ status, config }]);
      await expect(updateSeasonSettings({ seasonId: SEASON_ID, config: edit })).rejects.toMatchObject({ code: "adminChaptersLocked" });
    }
    dbFake.selectResults.push([{ status, config: {} }]);
    await expect(updateSeasonSettings({ seasonId: SEASON_ID, config })).rejects.toMatchObject({ code: "adminChaptersLocked" });
    expect(dbFake.updates).toEqual([]);
    expect(eventsInfra.logAdminAction).not.toHaveBeenCalled();
  });

  it("allows draft chapter setup and switching off offers later without relocating checkpoints", async () => {
    const config = SeasonConfigSchema.parse({ iee: { enabled: true, milestones: true, routeChapters: true } });
    dbFake.selectResults.push([{ status: "draft", config: {} }], [{ id: "board-1" }], generateBoardCells(config));
    await updateSeasonSettings({ seasonId: SEASON_ID, config });
    dbFake.selectResults.push([{ status: "active", config }], [{ id: "board-1" }]);
    await updateSeasonSettings({ seasonId: SEASON_ID, config: { ...config, iee: { ...config.iee, milestones: false } } });
    expect(updateValues(seasons)).toMatchObject([
      { config: { iee: { routeChapters: true, milestones: true } } },
      { config: { iee: { routeChapters: true, milestones: false } } },
    ]);
  });
  it("requires staff", async () => {
    session.isStaff.mockReturnValue(false);
    await expect(updateSeasonSettings({ seasonId: SEASON_ID, config: {} })).rejects.toMatchObject({
      code: "adminStaffRequired",
    });
    expect(dbFake.state.transactions).toBe(0);
  });

  it("rejects a config that fails schema validation before any transaction", async () => {
    await expect(
      updateSeasonSettings({ seasonId: SEASON_ID, config: { dice: { sides: 1 } } }),
    ).rejects.toBeInstanceOf(ZodError);
    expect(dbFake.state.transactions).toBe(0);
    expect(dbFake.updates).toHaveLength(0);
  });

  it("requires a non-internal provider once the source leaves catalog", async () => {
    await expect(
      updateSeasonSettings({ seasonId: SEASON_ID, config: { gamePool: { source: "api" } } }),
    ).rejects.toMatchObject({ code: "adminGamePoolProviderRequired" });
    expect(dbFake.state.transactions).toBe(0);
  });

  it("carries the stored iee pool over when the payload omits it", async () => {
    const storedIee = { enabled: true, inventorySize: 9 };
    seasonsRepo.getSeasonById.mockResolvedValue(season({ status: "active" }));
    const route = routeFromTemplate("waterways");
    dbFake.selectResults.push([{ status: "active", config: { iee: storedIee, board: { visualTheme: "fantasy", route } } }], []);

    await updateSeasonSettings({ seasonId: SEASON_ID, config: { dice: { sides: 8 } } });

    const patch = updateValues(seasons)[0]!;
    const config = patch.config as { dice: { sides: number }; iee: unknown };
    expect(config.dice.sides).toBe(8);
    expect(config.iee).toMatchObject(storedIee);
    expect(config).toMatchObject({ board: { visualTheme: "fantasy", route } });
    expect(patch).not.toHaveProperty("rulesMd");
    expect(eventsInfra.logAdminAction).toHaveBeenCalledWith(
      expect.objectContaining({
        actionType: "season_settings_updated",
        targetType: "season",
        targetId: SEASON_ID,
      }),
    );
  });

  it("tunes the map of a hand-authored draft without replacing its cells", async () => {
    const before = { board: { size: 18, distribution: "manual" }, dice: { sides: 10 } };
    const route = routeFromTemplate("waterways");
    dbFake.selectResults.push([{ status: "draft", config: before }], [{ id: "board-1" }], [{ cellType: "custom" }]);
    await updateSeasonSettings({ seasonId: SEASON_ID, config: { ...before, board: { ...before.board, route } } });
    expect(updateValues(seasons)[0]).toMatchObject({ config: { board: { route, size: 18 }, dice: { sides: 10 } } });
    expect(dbFake.deletes).not.toContain(boardCells);
    expect(dbFake.inserts.some((entry) => entry.table === boardCells)).toBe(false);
  });

  it.each([true, false])("preserves edited draft cells when switching bypasses to %s", async (bypasses) => {
    const board = { size: 24, bypasses: !bypasses };
    dbFake.selectResults.push([{ status: "draft", config: { board } }], [{ id: "board-1" }], [{ cellType: "custom" }]);
    await updateSeasonSettings({ seasonId: SEASON_ID, config: { board: { ...board, bypasses } } });
    expect(updateValues(seasons)[0]).toMatchObject({ config: { board: { size: 24, bypasses } } });
    expect(dbFake.deletes).not.toContain(boardCells);
    expect(dbFake.inserts.some((entry) => entry.table === boardCells)).toBe(false);
  });

  it("saves the catalog in the same transaction, with the keys its challenges hand out, and audits it after", async () => {
    const save = { diff: { attached: ["e1"], detached: [], switched: [], retuned: [] }, dependencies: [], slugs: { e1: "ward" } };
    catalog.saveSeasonCatalog.mockResolvedValue(save);
    ieeRepo.getEventTemplatesByKeys.mockResolvedValue([
      { key: "c1", reward: { itemKey: "hex_scroll", effectKey: "ward" } },
      { key: "c2", reward: { points: 3, effectKey: "ward" } },
      { key: "c3", reward: null },
    ]);
    dbFake.selectResults.push([{ status: "active", config: {} }], []);
    const rows = [{ entryId: "e1" }];

    await updateSeasonSettings({ seasonId: SEASON_ID, config: { iee: { events: ["c1", "c2", "c3"] } }, catalog: rows });

    expect(ieeRepo.getEventTemplatesByKeys).toHaveBeenCalledWith(["c1", "c2", "c3"]);
    expect(catalog.saveSeasonCatalog).toHaveBeenCalledWith(dbFake.db, SEASON_ID, rows, { requiredSlugs: ["hex_scroll", "ward"] });
    expect(dbFake.state.transactions).toBe(1);
    expect(catalog.auditCatalogSave).toHaveBeenCalledWith("admin-1", SEASON_ID, save);
  });

  it("leaves the catalog alone when the form did not carry it", async () => {
    dbFake.selectResults.push([{ status: "active", config: {} }], []);
    await updateSeasonSettings({ seasonId: SEASON_ID, config: {} });
    expect(catalog.saveSeasonCatalog).not.toHaveBeenCalled();
    expect(catalog.auditCatalogSave).not.toHaveBeenCalled();
  });

  it("audits nothing when the catalog is refused — the whole save fails", async () => {
    catalog.saveSeasonCatalog.mockRejectedValue(new Error("ieeCatalogInvalid"));
    dbFake.selectResults.push([{ status: "active", config: {} }], []);
    await expect(updateSeasonSettings({ seasonId: SEASON_ID, config: {}, catalog: "nope" })).rejects.toThrow("ieeCatalogInvalid");
    expect(eventsInfra.logAdminAction).not.toHaveBeenCalled();
    expect(catalog.auditCatalogSave).not.toHaveBeenCalled();
  });

  it("writes rulesMd only when the caller supplies it", async () => {
    dbFake.selectResults.push([{ status: "active", config: {} }], []);
    await updateSeasonSettings({ seasonId: SEASON_ID, config: {}, rulesMd: "# Rules" });
    expect(updateValues(seasons)[0]).toMatchObject({ rulesMd: "# Rules" });
  });

  it("regenerates the board when a draft season's board shape changes", async () => {
    seasonsRepo.getSeasonById.mockResolvedValue(season({ status: "draft" }));
    dbFake.selectResults.push([{ status: "draft", config: { board: { size: 30, distribution: "manual" } } }], [{ id: "b1" }]);

    await updateSeasonSettings({
      seasonId: SEASON_ID,
      config: { board: { size: 6, distribution: "manual" } },
    });

    expect(dbFake.deletes).toContain(boardCells);
    const cells = dbFake.inserts.find((i) => i.table === boardCells)!.values as unknown[];
    expect(cells).toHaveLength(6);
  });

  it("regenerates a draft board whose stored cells do not match the config", async () => {
    seasonsRepo.getSeasonById.mockResolvedValue(season({ status: "draft" }));
    dbFake.selectResults.push(
      [{ status: "draft", config: {} }],
      [{ id: "b1" }],
      [{ cellType: "normal" }, { cellType: "normal" }, { cellType: "normal" }],
    );

    await updateSeasonSettings({ seasonId: SEASON_ID, config: {} });

    expect(dbFake.deletes).toContain(boardCells);
    expect(dbFake.inserts.some((i) => i.table === boardCells)).toBe(true);
  });

  it("keeps a draft board untouched when the stored cells already match", async () => {
    const parsed = SeasonConfigSchema.parse({});
    const rows = generateBoardCells(parsed).map((c) => ({ cellType: c.cellType }));
    seasonsRepo.getSeasonById.mockResolvedValue(season({ status: "draft" }));
    dbFake.selectResults.push([{ status: "draft", config: {} }], [{ id: "b1" }], rows);

    await updateSeasonSettings({ seasonId: SEASON_ID, config: {} });

    expect(dbFake.deletes).not.toContain(boardCells);
    expect(dbFake.inserts.some((i) => i.table === boardCells)).toBe(false);
  });

  it("honours an explicit regenerateOnSave and clears the flag afterwards", async () => {
    seasonsRepo.getSeasonById.mockResolvedValue(season({ status: "active" }));
    dbFake.selectResults.push([{ status: "active", config: {} }], [{ id: "b1" }]);

    await updateSeasonSettings({
      seasonId: SEASON_ID,
      config: { board: { regenerateOnSave: true } },
    });

    expect(dbFake.deletes).toContain(boardCells);
    expect(dbFake.inserts.some((i) => i.table === boardCells)).toBe(true);
    const seasonUpdates = updateValues(seasons);
    expect(seasonUpdates).toHaveLength(2);
    const secondConfig = seasonUpdates[1]!.config as { board: { regenerateOnSave: boolean } };
    expect(secondConfig.board.regenerateOnSave).toBe(false);
  });

  it("writes settings even when the season row is missing", async () => {
    dbFake.selectResults.push([], []);

    await updateSeasonSettings({ seasonId: SEASON_ID, config: { dice: { sides: 8 } } });

    expect(dbFake.state.transactions).toBe(1);
    expect(updateValues(seasons)[0]).toHaveProperty("config");
  });

  it("creates a board for a draft season that has none", async () => {
    seasonsRepo.getSeasonById.mockResolvedValue(season({ status: "draft" }));
    dbFake.selectResults.push([{ status: "draft", config: {} }], []);
    dbFake.insertResults.push([{ id: "new-board" }]);

    await updateSeasonSettings({ seasonId: SEASON_ID, config: { board: { size: 5 } } });

    expect(dbFake.inserts.some((i) => i.table === boards)).toBe(true);
    const cells = dbFake.inserts.find((i) => i.table === boardCells)!.values as unknown[];
    expect(cells).toHaveLength(5);
  });
});
