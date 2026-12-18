import { beforeEach, describe, expect, it, vi } from "vitest";

import type { CompletionRequest, GameRoll, RerollRequest, Season, SeasonPlayer, User } from "@/db/schema";
import type * as CatalogRepository from "@/lib/modules/catalog/repository";
import { DEFAULT_SEASON_CONFIG, type SeasonConfig } from "@/lib/engine";

import { resolveGameRoll } from "./resolve";

/** Minimal thenable Drizzle stand-in that records writes and replays queued reads. */
const dbFake = vi.hoisted(() => {
  interface Chain {
    from(...args: unknown[]): Chain;
    leftJoin(...args: unknown[]): Chain;
    where(...args: unknown[]): Chain;
    orderBy(...args: unknown[]): Chain;
    limit(...args: unknown[]): Chain;
    set(values: Record<string, unknown>): Chain;
    values(values: Record<string, unknown>): Chain;
    returning(...args: unknown[]): Chain;
    then(onFulfilled: (rows: unknown[]) => unknown): Promise<unknown>;
  }
  const selectResults: unknown[][] = [];
  const updates: { table: unknown; values: Record<string, unknown> }[] = [];
  const inserts: { table: unknown; values: Record<string, unknown> }[] = [];
  function chain(resolve: () => unknown[]): Chain {
    const c: Chain = {
      from: () => c,
      leftJoin: () => c,
      where: () => c,
      orderBy: () => c,
      limit: () => c,
      set: () => c,
      values: () => c,
      returning: () => c,
      then: (onFulfilled) => Promise.resolve(resolve()).then(onFulfilled),
    };
    return c;
  }
  const db = {
    select: () => chain(() => selectResults.shift() ?? []),
    update: (table: unknown) => {
      const c = chain(() => []);
      c.set = (values: Record<string, unknown>) => {
        updates.push({ table, values });
        return c;
      };
      return c;
    },
    insert: (table: unknown) => {
      const c = chain(() => []);
      c.values = (values: Record<string, unknown>) => {
        inserts.push({ table, values });
        return c;
      };
      return c;
    },
    transaction: async (fn: (tx: unknown) => Promise<unknown>) => fn(db),
  };
  return {
    db,
    selectResults,
    updates,
    inserts,
    reset: () => {
      selectResults.length = 0;
      updates.length = 0;
      inserts.length = 0;
    },
  };
});
vi.mock("@/lib/infrastructure/db", () => ({ db: dbFake.db }));

const session = vi.hoisted(() => ({
  getCurrentUser: vi.fn(),
  isStaff: vi.fn((user: { role?: string } | null) => user?.role === "admin" || user?.role === "judge"),
}));
vi.mock("@/lib/infrastructure/auth/session", () => session);

const logger = vi.hoisted(() => ({
  log: { debug: vi.fn(), info: vi.fn(), warn: vi.fn(), error: vi.fn() },
}));
vi.mock("@/lib/infrastructure/logger", () => logger);

const seasons = vi.hoisted(() => ({ getSeasonById: vi.fn(), getMainBoard: vi.fn(), getBoardCells: vi.fn() }));
vi.mock("@/lib/modules/season/repository/seasons", () => seasons);

const catalogRepo = vi.hoisted(() => ({
  countRerollsForGame: vi.fn(),
  createCompletionRequest: vi.fn(),
  createRerollRequest: vi.fn(),
  endRollInFlight: vi.fn(),
  getApprovedRerollForRoll: vi.fn(),
  getPendingCompletionForRoll: vi.fn(),
  getPendingRerollForRoll: vi.fn(),
  lockOpenRoll: vi.fn(),
}));
vi.mock("@/lib/modules/catalog/repository", async (importOriginal) => ({
  ...(await importOriginal<typeof CatalogRepository>()),
  ...catalogRepo,
}));

const notifications = vi.hoisted(() => ({ notifyUser: vi.fn(), notifyStaff: vi.fn() }));
vi.mock("@/lib/modules/notifications/service", () => notifications);

const turn = vi.hoisted(() => ({ applyResolvedTurn: vi.fn() }));
vi.mock("./turn", () => turn);

// A reaction window the player has open (wave B, spec §7.4): none unless a test opens one.
const decisions = vi.hoisted(() => ({ hasPendingDecision: vi.fn(async () => false), announceDecisions: vi.fn(async () => {}) }));
vi.mock("@/lib/modules/iee/decisions", () => decisions);

// The new pick and its writes (spec §7.12; `./pick` is tested on its own): here they answer as told.
const CELESTE = { id: "game-2", title: "Celeste" };
const picker = vi.hoisted(() => ({ next: null as unknown, started: null as unknown }));
const pick = vi.hoisted(() => ({
  pickNextGame: vi.fn(async () => picker.next),
  startNextGame: vi.fn(async () => picker.started),
}));
vi.mock("./pick", async (importOriginal) => ({ ...(await importOriginal<typeof import("./pick")>()), ...pick }));

const ACTOR: User = { id: "user-1", role: "player" } as unknown as User;
const TURN_RESULT = { diceResults: [3], fromPosition: 3, toPosition: 6, newBalancePoints: 12 };

function seasonPlayer(overrides: Partial<SeasonPlayer> = {}): SeasonPlayer {
  return {
    id: "sp-1",
    seasonId: "season-1",
    playerId: "user-1",
    position: 3,
    balancePoints: 10,
    status: "active",
    streakPass: 0,
    streakDrop: 0,
    rerollsUsed: 0,
    rollSeq: 4,
    joinedAt: new Date(0),
    finishedAt: null,
    ...overrides,
  };
}

function gameRoll(overrides: Partial<GameRoll> = {}): GameRoll {
  return {
    id: "roll-1",
    seasonPlayerId: "sp-1",
    gameId: "game-1",
    status: "in_progress",
    hoursSpent: null,
    difficultyLevel: null,
    maxDifficultyAcceptedAt: null,
    notes: null,
    rating: null,
    postponedUntilSeq: null,
    rolledAt: new Date(0),
    resolvedAt: null,
    ...overrides,
  };
}

function season(config: Partial<SeasonConfig> = {}): Season {
  return {
    id: "season-1",
    slug: "s1",
    title: "Season 1",
    status: "active",
    config: { ...structuredClone(DEFAULT_SEASON_CONFIG), ...config },
    rulesMd: null,
    startedAt: null,
    finishedAt: null,
    createdBy: null,
    createdAt: new Date(0),
  };
}

function rerollRequest(overrides: Partial<RerollRequest> = {}): RerollRequest {
  return {
    id: "rr-1",
    seasonPlayerId: "sp-1",
    gameRollId: "roll-1",
    reason: "because",
    technical: false,
    status: "approved",
    adminNote: null,
    requestedAt: new Date(0),
    resolvedAt: null,
    resolvedBy: null,
    ...overrides,
  };
}

function completionRequest(overrides: Partial<CompletionRequest> = {}): CompletionRequest {
  return {
    id: "cr-1",
    seasonPlayerId: "sp-1",
    gameRollId: "roll-1",
    outcome: "passed",
    reason: null,
    bypass: null,
    rating: null,
    status: "approved",
    adminNote: null,
    requestedAt: new Date(0),
    resolvedAt: null,
    resolvedBy: null,
    ...overrides,
  };
}

/** Queues the two mandatory selects: the roll then the participant. */
function queueRollAndPlayer(roll: GameRoll | null, sp: SeasonPlayer | null): void {
  dbFake.selectResults.push(roll ? [roll] : []);
  dbFake.selectResults.push(sp ? [sp] : []);
}

beforeEach(() => {
  dbFake.reset();
  vi.clearAllMocks();
  session.getCurrentUser.mockResolvedValue(null);
  session.isStaff.mockImplementation(
    (user: { role?: string } | null) => user?.role === "admin" || user?.role === "judge",
  );
  seasons.getSeasonById.mockResolvedValue(season());
  for (const fn of Object.values(catalogRepo)) fn.mockReset();
  catalogRepo.getPendingRerollForRoll.mockResolvedValue(null);
  catalogRepo.getPendingCompletionForRoll.mockResolvedValue(null);
  catalogRepo.getApprovedRerollForRoll.mockResolvedValue(null);
  catalogRepo.countRerollsForGame.mockResolvedValue(0);
  catalogRepo.endRollInFlight.mockResolvedValue(true);
  catalogRepo.lockOpenRoll.mockResolvedValue(true);
  picker.next = { kind: "game", game: CELESTE, shape: { exclude: [], require: [], favor: [], choice: 0, firings: [] }, relaxed: false, favoured: false, dropped: [] };
  picker.started = { rollId: "roll-2", game: CELESTE, returned: false, choice: null };
  catalogRepo.createRerollRequest.mockResolvedValue(rerollRequest({ status: "pending" }));
  catalogRepo.createCompletionRequest.mockResolvedValue(completionRequest({ status: "pending" }));
  notifications.notifyUser.mockResolvedValue(null);
  notifications.notifyStaff.mockResolvedValue(undefined);
  turn.applyResolvedTurn.mockResolvedValue(TURN_RESULT);
});

describe("max difficulty commitment", () => {
  const challenge = () => gameRoll({ maxDifficultyAcceptedAt: new Date(500) });

  it("requires explicit confirmation on a committed pass before either settlement path", async () => {
    queueRollAndPlayer(challenge(), seasonPlayer());
    await expect(resolveGameRoll({ rollId: "roll-1", outcome: "passed" }, { actor: ACTOR }))
      .rejects.toMatchObject({ code: "gameChallengeConfirm" });
    expect(turn.applyResolvedTurn).not.toHaveBeenCalled();
    expect(catalogRepo.createCompletionRequest).not.toHaveBeenCalled();
  });

  it("carries a confirmed pass through the normal turn resolver", async () => {
    queueRollAndPlayer(challenge(), seasonPlayer());
    await resolveGameRoll({ rollId: "roll-1", outcome: "passed", difficultyConfirmed: true }, { actor: ACTOR });
    expect(turn.applyResolvedTurn).toHaveBeenCalledWith(expect.objectContaining({ roll: challenge(), outcome: "passed" }));
  });

  it("does not turn a client checkbox into a commitment", async () => {
    queueRollAndPlayer(gameRoll(), seasonPlayer());
    await resolveGameRoll({ rollId: "roll-1", outcome: "passed", difficultyConfirmed: true }, { actor: ACTOR });
    expect(turn.applyResolvedTurn).toHaveBeenCalledWith(expect.objectContaining({ roll: gameRoll() }));
  });

  it("prevents a reroll but honors a technical replacement approved by a judge", async () => {
    seasons.getSeasonById.mockResolvedValue(season({ rerolls: {
      allowed: true, limitPerGame: 1, requireApproval: false, technicalReplacements: true,
    } }));
    const report = () => resolveGameRoll({ rollId: "roll-1", outcome: "rerolled", reason: "broken game" }, { actor: ACTOR });
    queueRollAndPlayer(challenge(), seasonPlayer());
    await expect(report()).rejects.toMatchObject({ code: "gameChallengeLocked" });
    expect(catalogRepo.endRollInFlight).not.toHaveBeenCalled();
    queueRollAndPlayer(challenge(), seasonPlayer());
    catalogRepo.getApprovedRerollForRoll.mockResolvedValue(rerollRequest({ technical: true }));
    await report();
    expect(catalogRepo.endRollInFlight).toHaveBeenCalledWith(dbFake.db, "roll-1", null, true);
  });
});

describe("resolveGameRoll — guards", () => {
  it("refuses a guest", async () => {
    await expect(resolveGameRoll({ rollId: "roll-1", outcome: "passed" })).rejects.toMatchObject({
      code: "gameLoginRequired",
    });
    expect(dbFake.selectResults).toHaveLength(0);
  });

  it("refuses an unknown roll", async () => {
    queueRollAndPlayer(null, null);
    await expect(
      resolveGameRoll({ rollId: "roll-1", outcome: "passed" }, { actor: ACTOR }),
    ).rejects.toMatchObject({ code: "gameRollNotFound" });
  });

  it.each(["passed", "dropped", "rerolled"] as const)(
    "refuses a roll already %s",
    async (status) => {
      queueRollAndPlayer(gameRoll({ status }), seasonPlayer());
      await expect(
        resolveGameRoll({ rollId: "roll-1", outcome: "passed" }, { actor: ACTOR }),
      ).rejects.toMatchObject({ code: "gameRollAlreadyResolved" });
    },
  );

  it("refuses when the participant is gone", async () => {
    queueRollAndPlayer(gameRoll(), null);
    await expect(
      resolveGameRoll({ rollId: "roll-1", outcome: "passed" }, { actor: ACTOR }),
    ).rejects.toMatchObject({ code: "gameParticipantNotFound" });
  });

  it("refuses an actor who is neither the participant nor staff", async () => {
    queueRollAndPlayer(gameRoll(), seasonPlayer());
    session.getCurrentUser.mockResolvedValue({ id: "intruder", role: "player" });
    await expect(resolveGameRoll({ rollId: "roll-1", outcome: "passed" })).rejects.toMatchObject({
      code: "gameNotAllowed",
    });
  });

  it("refuses when the season is gone", async () => {
    queueRollAndPlayer(gameRoll(), seasonPlayer());
    seasons.getSeasonById.mockResolvedValue(null);
    await expect(
      resolveGameRoll({ rollId: "roll-1", outcome: "passed" }, { actor: ACTOR }),
    ).rejects.toMatchObject({ code: "gameSeasonNotFound" });
  });

  it("refuses a season that is not active", async () => {
    queueRollAndPlayer(gameRoll(), seasonPlayer());
    seasons.getSeasonById.mockResolvedValue({ ...season(), status: "paused" });
    await expect(
      resolveGameRoll({ rollId: "roll-1", outcome: "passed" }, { actor: ACTOR }),
    ).rejects.toMatchObject({ code: "gameSeasonNotActive" });
  });

  it("refuses a participant who is out of the run", async () => {
    queueRollAndPlayer(gameRoll(), seasonPlayer({ status: "eliminated" }));
    await expect(
      resolveGameRoll({ rollId: "roll-1", outcome: "passed" }, { actor: ACTOR }),
    ).rejects.toMatchObject({ code: "gamePlayerNotActive" });
  });

  it("refuses while a reroll request is pending", async () => {
    queueRollAndPlayer(gameRoll(), seasonPlayer());
    catalogRepo.getPendingRerollForRoll.mockResolvedValue(rerollRequest({ status: "pending" }));
    await expect(
      resolveGameRoll({ rollId: "roll-1", outcome: "passed" }, { actor: ACTOR }),
    ).rejects.toMatchObject({ code: "gameRerollPending" });
  });

  it("refuses while a completion request is pending", async () => {
    queueRollAndPlayer(gameRoll(), seasonPlayer());
    catalogRepo.getPendingCompletionForRoll.mockResolvedValue(completionRequest({ status: "pending" }));
    await expect(
      resolveGameRoll({ rollId: "roll-1", outcome: "passed" }, { actor: ACTOR }),
    ).rejects.toMatchObject({ code: "gameCompletionPending" });
    expect(turn.applyResolvedTurn).not.toHaveBeenCalled();
  });

  it.each(["passed", "dropped", "rerolled"] as const)(
    "refuses a %s report while the turn waits for the player's reaction (spec §7.4)",
    async (outcome) => {
      queueRollAndPlayer(gameRoll(), seasonPlayer());
      decisions.hasPendingDecision.mockResolvedValueOnce(true);
      await expect(
        resolveGameRoll({ rollId: "roll-1", outcome, reason: "the game was broken" }, { actor: ACTOR }),
      ).rejects.toMatchObject({ code: "gameReactionPending" });
      expect(decisions.hasPendingDecision).toHaveBeenCalledWith("sp-1", "reaction_window", dbFake.db);
      expect(turn.applyResolvedTurn).not.toHaveBeenCalled();
      expect(catalogRepo.createRerollRequest).not.toHaveBeenCalled();
    },
  );
});

describe("resolveGameRoll — rerolled", () => {
  it("requires a reason of at least five characters to file a request", async () => {
    queueRollAndPlayer(gameRoll(), seasonPlayer());
    await expect(
      resolveGameRoll({ rollId: "roll-1", outcome: "rerolled", reason: "nope" }, { actor: ACTOR }),
    ).rejects.toMatchObject({ code: "formReasonRequired" });
    expect(catalogRepo.createRerollRequest).not.toHaveBeenCalled();
  });

  it("refuses when rerolls are turned off for the season", async () => {
    queueRollAndPlayer(gameRoll(), seasonPlayer());
    seasons.getSeasonById.mockResolvedValue(season({ rerolls: { allowed: false, limitPerGame: 1, requireApproval: true } }));
    await expect(
      resolveGameRoll({ rollId: "roll-1", outcome: "rerolled", reason: "a good reason" }, { actor: ACTOR }),
    ).rejects.toMatchObject({ code: "gameRerollLimit" });
  });

  it("refuses when the participant has spent every reroll", async () => {
    queueRollAndPlayer(gameRoll(), seasonPlayer({ rerollsUsed: 1 }));
    await expect(
      resolveGameRoll({ rollId: "roll-1", outcome: "rerolled", reason: "a good reason" }, { actor: ACTOR }),
    ).rejects.toMatchObject({ code: "gameRerollLimit" });
  });

  it("refuses when this game has hit its per-game reroll limit", async () => {
    queueRollAndPlayer(gameRoll(), seasonPlayer());
    catalogRepo.countRerollsForGame.mockResolvedValue(1);
    await expect(
      resolveGameRoll({ rollId: "roll-1", outcome: "rerolled", reason: "a good reason" }, { actor: ACTOR }),
    ).rejects.toMatchObject({ code: "gameRerollLimitForGame" });
  });

  it("keeps an approval usable when the pool has nothing to reroll into", async () => {
    queueRollAndPlayer(gameRoll(), seasonPlayer());
    catalogRepo.getApprovedRerollForRoll.mockResolvedValue(rerollRequest());
    picker.next = { kind: "none", reason: "all_played" };
    await expect(
      resolveGameRoll({ rollId: "roll-1", outcome: "rerolled", reason: "" }, { actor: ACTOR }),
    ).rejects.toMatchObject({ code: "catalogAllPlayed" });
    expect(dbFake.inserts).toEqual([]);
    expect(catalogRepo.endRollInFlight).not.toHaveBeenCalled();
  });

  it("performs an instant reroll without asking for a reason and spends exactly one reroll", async () => {
    queueRollAndPlayer(gameRoll(), seasonPlayer({ rerollsUsed: 0 }));
    seasons.getSeasonById.mockResolvedValue(
      season({ rerolls: { allowed: true, limitPerGame: 2, requireApproval: false } }),
    );

    await expect(
      resolveGameRoll({ rollId: "roll-1", outcome: "rerolled" }, { actor: ACTOR }),
    ).resolves.toEqual({ fromPosition: 3, toPosition: 3, newBalancePoints: 10 });

    // The roll in flight ends, and the next game starts as any pick does (spec §7.12).
    expect(catalogRepo.endRollInFlight).toHaveBeenCalledWith(dbFake.db, "roll-1", null);
    expect(pick.startNextGame).toHaveBeenCalledWith(dbFake.db, expect.objectContaining({ id: "sp-1" }), expect.any(Object), picker.next, {
      origin: "reroll",
      replacedRollId: "roll-1",
      item: null,
      decisions: [],
    });
    expect(dbFake.updates).toContainEqual(
      expect.objectContaining({ values: expect.objectContaining({ rerollsUsed: 1 }) }),
    );
    expect(dbFake.inserts).toContainEqual(
      expect.objectContaining({
        values: expect.objectContaining({
          eventType: "game_rerolled",
          payload: { oldGameId: "game-1", newGameId: "game-2", title: "Celeste", instant: true },
        }),
      }),
    );
    expect(decisions.announceDecisions).toHaveBeenCalledWith([]);
    expect(catalogRepo.createRerollRequest).not.toHaveBeenCalled();
    expect(turn.applyResolvedTurn).not.toHaveBeenCalled();
  });

  it("a reroll that opens a choice of games says so: no new game yet (spec §7.12)", async () => {
    queueRollAndPlayer(gameRoll(), seasonPlayer());
    seasons.getSeasonById.mockResolvedValue(season({ rerolls: { allowed: true, limitPerGame: 2, requireApproval: false } }));
    picker.started = { rollId: null, game: null, returned: false, choice: { decisionId: "d-1", offered: 3 } };
    await resolveGameRoll({ rollId: "roll-1", outcome: "rerolled", reason: "a good reason" }, { actor: ACTOR });
    expect(dbFake.inserts).toContainEqual(
      expect.objectContaining({
        values: expect.objectContaining({
          eventType: "game_rerolled",
          payload: { oldGameId: "game-1", newGameId: null, title: null, choosing: 3, instant: true },
        }),
      }),
    );
  });

  it("refuses a reroll of a roll resolved meanwhile — nothing is spent", async () => {
    queueRollAndPlayer(gameRoll(), seasonPlayer());
    seasons.getSeasonById.mockResolvedValue(season({ rerolls: { allowed: true, limitPerGame: 2, requireApproval: false } }));
    catalogRepo.endRollInFlight.mockResolvedValue(false);
    await expect(
      resolveGameRoll({ rollId: "roll-1", outcome: "rerolled", reason: "a good reason" }, { actor: ACTOR }),
    ).rejects.toMatchObject({ code: "gameRollAlreadyResolved" });
    expect(pick.startNextGame).not.toHaveBeenCalled();
  });

  it("attributes an approved reroll to its request", async () => {
    queueRollAndPlayer(gameRoll(), seasonPlayer());
    catalogRepo.getApprovedRerollForRoll.mockResolvedValue(rerollRequest({ id: "rr-7" }));

    await resolveGameRoll({ rollId: "roll-1", outcome: "rerolled", reason: "" }, { actor: ACTOR });

    expect(dbFake.inserts).toContainEqual(
      expect.objectContaining({
        values: expect.objectContaining({
          eventType: "game_rerolled",
          payload: expect.objectContaining({ requestId: "rr-7" }),
        }),
      }),
    );
    expect(catalogRepo.createRerollRequest).not.toHaveBeenCalled();
  });

  it("files a reroll request when the season requires approval", async () => {
    queueRollAndPlayer(gameRoll(), seasonPlayer());
    dbFake.selectResults.push([{ title: "Hades", coverUrl: "cover.png" }]);

    await resolveGameRoll(
      { rollId: "roll-1", outcome: "rerolled", reason: "  the game was broken  " },
      { actor: ACTOR },
    );

    expect(catalogRepo.createRerollRequest).toHaveBeenCalledWith("sp-1", "roll-1", "the game was broken", false, dbFake.db);
    expect(dbFake.inserts).toContainEqual(
      expect.objectContaining({
        values: expect.objectContaining({ eventType: "reroll_requested", payload: { gameId: "game-1", reason: "the game was broken" } }),
      }),
    );
    expect(notifications.notifyUser).toHaveBeenCalledWith(
      "user-1",
      "reroll_requested",
      expect.objectContaining({ rollId: "roll-1", gameTitle: "Hades" }),
    );
    expect(notifications.notifyStaff).toHaveBeenCalledWith(
      "reroll_requested",
      expect.objectContaining({ rollId: "roll-1" }),
    );
    expect(turn.applyResolvedTurn).not.toHaveBeenCalled();
  });
});

describe("resolveGameRoll — technical replacements", () => {
  const reason = "The store blocks my account in this country.";
  const ask = () => resolveGameRoll({ rollId: "roll-1", outcome: "rerolled", technical: true, reason }, { actor: ACTOR });
  const use = () => resolveGameRoll({ rollId: "roll-1", outcome: "rerolled" }, { actor: ACTOR });
  const technical = { allowed: false, requireApproval: false, limitPerGame: 1, technicalReplacements: true };

  beforeEach(() => {
    seasons.getSeasonById.mockResolvedValue(season({ rerolls: technical }));
    catalogRepo.countRerollsForGame.mockResolvedValue(1);
    queueRollAndPlayer(gameRoll(), seasonPlayer({ rerollsUsed: 1 }));
  });

  it("still requires a reason for a technical request when ordinary rerolls are instant", async () => {
    seasons.getSeasonById.mockResolvedValue(season({ rerolls: { ...technical, allowed: true } }));
    await expect(resolveGameRoll({
      rollId: "roll-1", outcome: "rerolled", technical: true, reason: "   abc  ",
    }, { actor: ACTOR })).rejects.toMatchObject({ code: "formReasonRequired" });
    expect(catalogRepo.createRerollRequest).not.toHaveBeenCalled();
    expect(pick.pickNextGame).not.toHaveBeenCalled();
  });

  it.each([false, true])("always asks a judge and withholds the reason with ordinary rerolls allowed=%s", async (allowed) => {
    seasons.getSeasonById.mockResolvedValue(season({ rerolls: { ...technical, allowed } }));
    await expect(ask()).resolves.toEqual({ fromPosition: 3, toPosition: 3, newBalancePoints: 10 });
    expect(catalogRepo.createRerollRequest).toHaveBeenCalledWith("sp-1", "roll-1", reason, true, dbFake.db);
    expect(catalogRepo.countRerollsForGame).not.toHaveBeenCalled();
    expect(dbFake.inserts.map((i) => i.values)).toEqual([
      expect.objectContaining({ eventType: "reroll_requested", payload: { gameId: "game-1", technical: true } }),
    ]);
    expect(notifications.notifyStaff).toHaveBeenCalledWith("reroll_requested", expect.objectContaining({
      rollId: "roll-1", requestId: "rr-1", data: { technical: true, review: true },
    }));
    expect(notifications.notifyUser).toHaveBeenCalledWith("user-1", "reroll_requested", expect.objectContaining({
      rollId: "roll-1", requestId: "rr-1", data: { technical: true },
    }));
    expect(JSON.stringify([notifications.notifyStaff.mock.calls, notifications.notifyUser.mock.calls])).not.toContain(reason);
    expect(pick.pickNextGame).not.toHaveBeenCalled();
    expect(dbFake.updates).toEqual([]);
  });

  it("uses only the approval on file, without spending a reroll or taking a turn", async () => {
    catalogRepo.getApprovedRerollForRoll.mockResolvedValue(rerollRequest({ technical: true }));
    await expect(use()).resolves.toEqual({ fromPosition: 3, toPosition: 3, newBalancePoints: 10 });
    expect(catalogRepo.countRerollsForGame).not.toHaveBeenCalled();
    expect(catalogRepo.endRollInFlight).toHaveBeenCalledWith(dbFake.db, "roll-1", null);
    expect(pick.startNextGame).toHaveBeenCalledTimes(1);
    expect(dbFake.updates).toEqual([]);
    expect(turn.applyResolvedTurn).not.toHaveBeenCalled();
    expect(dbFake.inserts.map((i) => i.values)).toEqual([
      expect.objectContaining({ eventType: "game_rerolled", payload: {
        oldGameId: "game-1", newGameId: "game-2", title: "Celeste", requestId: "rr-1", technical: true,
      } }),
    ]);
  });

  it("refuses a technical flag on a completion or an already approved ordinary reroll", async () => {
    await expect(resolveGameRoll({
      rollId: "roll-1", outcome: "dropped", technical: true, reason,
    }, { actor: ACTOR })).rejects.toMatchObject({ code: "gameNotAllowed" });
    queueRollAndPlayer(gameRoll(), seasonPlayer());
    catalogRepo.getApprovedRerollForRoll.mockResolvedValue(rerollRequest());
    await expect(ask()).rejects.toMatchObject({ code: "gameNotAllowed" });
    expect(pick.pickNextGame).not.toHaveBeenCalled();
    expect(turn.applyResolvedTurn).not.toHaveBeenCalled();
    expect(catalogRepo.createRerollRequest).not.toHaveBeenCalled();
  });

  it("honours a disabled feature both when filing and when trying to use an earlier approval", async () => {
    seasons.getSeasonById.mockResolvedValue(season({ rerolls: { ...technical, allowed: true, technicalReplacements: false } }));
    await expect(ask()).rejects.toMatchObject({ code: "gameNotAllowed" });
    queueRollAndPlayer(gameRoll(), seasonPlayer());
    catalogRepo.getApprovedRerollForRoll.mockResolvedValue(rerollRequest({ technical: true }));
    await expect(use()).rejects.toMatchObject({ code: "gameNotAllowed" });
    expect(catalogRepo.createRerollRequest).not.toHaveBeenCalled();
    expect(pick.pickNextGame).not.toHaveBeenCalled();
  });

  it.each([
    { kind: "none", reason: "all_played" },
    { kind: "returned", game: { id: "game-1" } },
    { kind: "choice", games: [CELESTE, { id: "game-1" }] },
  ])("keeps the original roll and permission when the pick is unusable ($kind)", async (next) => {
    catalogRepo.getApprovedRerollForRoll.mockResolvedValue(rerollRequest({ technical: true }));
    picker.next = next;
    await expect(use()).rejects.toMatchObject({ code: "catalogAllPlayed" });
    expect(catalogRepo.endRollInFlight).not.toHaveBeenCalled();
    expect(dbFake.inserts).toEqual([]);
  });

  it("does not submit twice if another tab filed the request while waiting for the lock", async () => {
    catalogRepo.getPendingRerollForRoll.mockResolvedValueOnce(null).mockResolvedValue(rerollRequest({ status: "pending" }));
    await expect(ask()).rejects.toMatchObject({ code: "gameRerollPending" });
    expect(catalogRepo.createRerollRequest).not.toHaveBeenCalled();
    expect(dbFake.inserts).toEqual([]);
    expect(notifications.notifyUser).not.toHaveBeenCalled();
  });

  it("does not replace a competing approval with a newly requested exception", async () => {
    catalogRepo.getApprovedRerollForRoll.mockResolvedValueOnce(null).mockResolvedValue(rerollRequest());
    await expect(ask()).rejects.toMatchObject({ code: "gameNotAllowed" });
    expect(catalogRepo.createRerollRequest).not.toHaveBeenCalled();
    expect(dbFake.inserts).toEqual([]);
    expect(notifications.notifyStaff).not.toHaveBeenCalled();
  });

  it("cannot use an approval twice when another tab has already closed the roll", async () => {
    catalogRepo.getApprovedRerollForRoll.mockResolvedValue(rerollRequest({ technical: true }));
    catalogRepo.lockOpenRoll.mockResolvedValue(false);
    await expect(use()).rejects.toMatchObject({ code: "gameRollAlreadyResolved" });
    expect(pick.startNextGame).not.toHaveBeenCalled();
    expect(dbFake.inserts).toEqual([]);
  });
});

describe("resolveGameRoll — route choice", () => {
  function prepare(completionRequireApproval: boolean) {
    queueRollAndPlayer(gameRoll(), seasonPlayer({ balancePoints: 0 }));
    seasons.getSeasonById.mockResolvedValue(season({
      board: { ...DEFAULT_SEASON_CONFIG.board, bypasses: true },
      moderation: { completionRequireApproval },
    }));
    seasons.getMainBoard.mockResolvedValue({ id: "board-1" });
    seasons.getBoardCells.mockResolvedValue([{ position: 4, cellType: "bonus" }, { position: 5, cellType: "penalty" }]);
  }

  it("keeps the offered route private until the judge confirms the move", async () => {
    prepare(true);
    await resolveGameRoll({ rollId: "roll-1", outcome: "passed", bypass: "4:5" }, { actor: ACTOR });
    expect(catalogRepo.createCompletionRequest).toHaveBeenCalledWith(
      dbFake.db, "sp-1", "roll-1", "passed", null, null, undefined, "4:5",
    );
    expect(turn.applyResolvedTurn).not.toHaveBeenCalled();
    expect(JSON.stringify(dbFake.inserts.map(({ values }) => values))).not.toContain("4:5");
  });

  it("passes the verified pair to the immediate turn", async () => {
    prepare(false);
    await resolveGameRoll({ rollId: "roll-1", outcome: "passed", bypass: "4:5" }, { actor: ACTOR });
    expect(turn.applyResolvedTurn).toHaveBeenCalledWith(expect.objectContaining({ bypass: "4:5" }));
  });

  it.each([
    { bypass: "5:4", outcome: "passed" },
    { bypass: "4:5", outcome: "passed", stopAt: 4 },
    { bypass: "4:5", outcome: "dropped" },
  ] as const)("rejects an invalid plan before queueing it %j", async (plan) => {
    prepare(true);
    await expect(resolveGameRoll({ rollId: "roll-1", ...plan }, { actor: ACTOR }))
      .rejects.toMatchObject({ code: "gameBypassInvalid" });
    expect(catalogRepo.createCompletionRequest).not.toHaveBeenCalled();
    expect(turn.applyResolvedTurn).not.toHaveBeenCalled();
  });
});

describe("resolveGameRoll — forks", () => {
  function prepare(completionRequireApproval: boolean, position = 2) {
    queueRollAndPlayer(gameRoll(), seasonPlayer({ position, balancePoints: 0 }));
    seasons.getSeasonById.mockResolvedValue(season({
      board: { ...DEFAULT_SEASON_CONFIG.board, crossroads: true },
      iee: { ...DEFAULT_SEASON_CONFIG.iee, enabled: true, tacticalStops: true },
      moderation: { completionRequireApproval },
    }));
  }

  it("uses the current route for the immediate turn without looking up legacy sign pairs", async () => {
    prepare(false, 0);
    await resolveGameRoll({ rollId: "roll-1", outcome: "passed", bypass: "fork:2" }, { actor: ACTOR });
    expect(turn.applyResolvedTurn).toHaveBeenCalledWith(expect.objectContaining({ bypass: "fork:2" }));
    expect(seasons.getBoardCells).not.toHaveBeenCalled();
  });

  it("stores the next reachable road on a pending report without revealing it", async () => {
    prepare(true, 12);
    await resolveGameRoll({ rollId: "roll-1", outcome: "passed", bypass: "fork:17" }, { actor: ACTOR });
    expect(catalogRepo.createCompletionRequest).toHaveBeenCalledWith(
      dbFake.db, "sp-1", "roll-1", "passed", null, null, undefined, "fork:17",
    );
    expect(turn.applyResolvedTurn).not.toHaveBeenCalled();
    expect(JSON.stringify(dbFake.inserts.map(({ values }) => values))).not.toContain("fork:17");
  });

  it.each([
    { bypass: "fork:17", outcome: "passed" },
    { bypass: "fork:02", outcome: "passed" },
    { bypass: "4:5", outcome: "passed" },
    { bypass: "fork:2", outcome: "passed", stopAt: 4 },
    { bypass: "fork:2", outcome: "dropped" },
  ] as const)("refuses an unavailable or conflicting road %j", async (plan) => {
    prepare(true);
    await expect(resolveGameRoll({ rollId: "roll-1", ...plan }, { actor: ACTOR }))
      .rejects.toMatchObject({ code: "gameBypassInvalid" });
    expect(catalogRepo.createCompletionRequest).not.toHaveBeenCalled();
    expect(turn.applyResolvedTurn).not.toHaveBeenCalled();
    expect(dbFake.inserts).toEqual([]);
  });

  it("refuses a stale choice when the player has entered the main lane", async () => {
    prepare(false, 3);
    await expect(resolveGameRoll({ rollId: "roll-1", outcome: "passed", bypass: "fork:2" }, { actor: ACTOR }))
      .rejects.toMatchObject({ code: "gameBypassInvalid" });
    expect(turn.applyResolvedTurn).not.toHaveBeenCalled();
  });

  it("refuses a tactical stop on an unchosen road", async () => {
    prepare(true);
    await expect(resolveGameRoll({ rollId: "roll-1", outcome: "passed", stopAt: 7 }, { actor: ACTOR }))
      .rejects.toMatchObject({ code: "gameStopInvalid" });
    expect(catalogRepo.createCompletionRequest).not.toHaveBeenCalled();
    expect(dbFake.inserts).toEqual([]);
  });

  it("permits stopping on the remaining cell of a short road already taken", async () => {
    prepare(false, 7);
    dbFake.selectResults.push([{ playerEventId: "grant-1" }]);
    await resolveGameRoll({ rollId: "roll-1", outcome: "passed", stopAt: 8 }, { actor: ACTOR });
    expect(turn.applyResolvedTurn).toHaveBeenCalledWith(expect.objectContaining({
      stop: { playerEventId: "grant-1", target: 8 },
    }));
  });
});

describe("resolveGameRoll — tactical stops", () => {
  function prepare(completionRequireApproval: boolean) {
    queueRollAndPlayer(gameRoll(), seasonPlayer());
    seasons.getSeasonById.mockResolvedValue(season({
      iee: { ...DEFAULT_SEASON_CONFIG.iee, enabled: true, tacticalStops: true },
      moderation: { completionRequireApproval },
    }));
  }

  it("queues the chosen cell with its source challenge without moving or publishing the plan", async () => {
    prepare(true);
    dbFake.selectResults.push([{ playerEventId: "grant-1" }, { playerEventId: "grant-2" }], []);

    const result = await resolveGameRoll(
      { rollId: "roll-1", outcome: "passed", stopAt: 5, comment: " Great ", rating: 9 },
      { actor: ACTOR },
    );

    expect(result).toEqual({ fromPosition: 3, toPosition: 3, newBalancePoints: 10 });
    expect(catalogRepo.createCompletionRequest).toHaveBeenCalledWith(
      dbFake.db, "sp-1", "roll-1", "passed", "Great", 9, { playerEventId: "grant-1", target: 5 }, undefined,
    );
    expect(turn.applyResolvedTurn).not.toHaveBeenCalled();
    expect(dbFake.inserts.map(({ values }) => values)).toEqual([{
      seasonId: "season-1", seasonPlayerId: "sp-1", eventType: "completion_requested",
      payload: { gameId: "game-1", outcome: "passed", reason: "Great", rating: 9 },
    }]);
  });

  it("refuses a stop without a credit before queuing the completion", async () => {
    prepare(true);
    dbFake.selectResults.push([]);
    await expect(resolveGameRoll(
      { rollId: "roll-1", outcome: "passed", stopAt: 5 }, { actor: ACTOR },
    )).rejects.toMatchObject({ code: "gameStopUnavailable" });
    expect(catalogRepo.createCompletionRequest).not.toHaveBeenCalled();
    expect(turn.applyResolvedTurn).not.toHaveBeenCalled();
    expect(dbFake.inserts).toEqual([]);
  });

  it("passes the plan to the same turn immediately when moderation is off", async () => {
    prepare(false);
    dbFake.selectResults.push([{ playerEventId: "grant-1" }]);
    await resolveGameRoll({ rollId: "roll-1", outcome: "passed", stopAt: 5 }, { actor: ACTOR });
    expect(turn.applyResolvedTurn).toHaveBeenCalledWith(expect.objectContaining({
      stop: { playerEventId: "grant-1", target: 5 },
    }));
    expect(catalogRepo.createCompletionRequest).not.toHaveBeenCalled();
  });
});

describe("concurrent reports on one open roll", () => {
  beforeEach(() => {
    queueRollAndPlayer(gameRoll(), seasonPlayer());
    seasons.getSeasonById.mockResolvedValue(season({
      rerolls: { ...DEFAULT_SEASON_CONFIG.rerolls, technicalReplacements: true },
      moderation: { completionRequireApproval: true },
    }));
  });

  it.each(["passed", "dropped"] as const)("does not queue a %s report if a replacement won the lock", async (outcome) => {
    catalogRepo.getPendingRerollForRoll.mockResolvedValueOnce(null).mockResolvedValue(rerollRequest({ status: "pending", technical: true }));
    await expect(resolveGameRoll({ rollId: "roll-1", outcome, reason: "Done here" }, { actor: ACTOR }))
      .rejects.toMatchObject({ code: "gameRerollPending" });
    expect(catalogRepo.createCompletionRequest).not.toHaveBeenCalled();
    expect(dbFake.inserts).toEqual([]);
    expect(notifications.notifyStaff).not.toHaveBeenCalled();
  });

  it("does not queue a technical replacement behind a new completion", async () => {
    catalogRepo.getPendingCompletionForRoll.mockResolvedValueOnce(null).mockResolvedValue(completionRequest({ status: "pending" }));
    await expect(resolveGameRoll({ rollId: "roll-1", outcome: "rerolled", reason: "Blocked", technical: true }, { actor: ACTOR }))
      .rejects.toMatchObject({ code: "gameCompletionPending" });
    expect(catalogRepo.createRerollRequest).not.toHaveBeenCalled();
    expect(dbFake.inserts).toEqual([]);
  });

  it("does not queue a technical replacement once the report opens a reaction window", async () => {
    decisions.hasPendingDecision.mockResolvedValueOnce(false).mockResolvedValueOnce(true);
    await expect(resolveGameRoll({ rollId: "roll-1", outcome: "rerolled", reason: "Blocked", technical: true }, { actor: ACTOR }))
      .rejects.toMatchObject({ code: "gameReactionPending" });
    expect(catalogRepo.createRerollRequest).not.toHaveBeenCalled();
    expect(dbFake.inserts).toEqual([]);
  });

  it.each(["passed", "dropped"] as const)("keeps %s available after an unused technical approval", async (outcome) => {
    catalogRepo.getApprovedRerollForRoll.mockResolvedValue(rerollRequest({ technical: true }));
    await resolveGameRoll({ rollId: "roll-1", outcome, reason: "Done here" }, { actor: ACTOR });
    expect(catalogRepo.createCompletionRequest).toHaveBeenCalledOnce();
    expect(catalogRepo.endRollInFlight).not.toHaveBeenCalled();
    expect(pick.pickNextGame).not.toHaveBeenCalled();
  });
});

describe("resolveGameRoll — completion moderation", () => {
  const moderated = () =>
    season({ moderation: { completionRequireApproval: true } });

  it("requires a five-character reason for a moderated drop", async () => {
    queueRollAndPlayer(gameRoll(), seasonPlayer());
    seasons.getSeasonById.mockResolvedValue(moderated());
    await expect(
      resolveGameRoll({ rollId: "roll-1", outcome: "dropped", reason: "no" }, { actor: ACTOR }),
    ).rejects.toMatchObject({ code: "formReasonRequired" });
    expect(catalogRepo.createCompletionRequest).not.toHaveBeenCalled();
  });

  it.each([0, 11, 4.5])("rejects an out-of-range rating (%s) on a moderated pass", async (rating) => {
    queueRollAndPlayer(gameRoll(), seasonPlayer());
    seasons.getSeasonById.mockResolvedValue(moderated());
    await expect(
      resolveGameRoll({ rollId: "roll-1", outcome: "passed", rating }, { actor: ACTOR }),
    ).rejects.toMatchObject({ code: "formRatingInvalid" });
  });

  it("queues a moderated pass with the trimmed comment and rating", async () => {
    queueRollAndPlayer(gameRoll(), seasonPlayer());
    seasons.getSeasonById.mockResolvedValue(moderated());
    dbFake.selectResults.push([{ title: "Hades", coverUrl: null }]);

    await resolveGameRoll(
      { rollId: "roll-1", outcome: "passed", comment: "  great  ", rating: 8 },
      { actor: ACTOR },
    );

    expect(catalogRepo.createCompletionRequest).toHaveBeenCalledWith(dbFake.db, "sp-1", "roll-1", "passed", "great", 8, undefined, undefined);
    expect(dbFake.inserts).toContainEqual(
      expect.objectContaining({
        values: expect.objectContaining({
          eventType: "completion_requested",
          payload: expect.objectContaining({ outcome: "passed", reason: "great", rating: 8 }),
        }),
      }),
    );
    expect(notifications.notifyUser).toHaveBeenCalledWith(
      "user-1",
      "completion_requested",
      expect.objectContaining({ rollId: "roll-1", outcome: "passed" }),
    );
    expect(turn.applyResolvedTurn).not.toHaveBeenCalled();
  });

  it("queues a moderated drop with its reason", async () => {
    queueRollAndPlayer(gameRoll(), seasonPlayer());
    seasons.getSeasonById.mockResolvedValue(moderated());
    dbFake.selectResults.push([]);

    await resolveGameRoll(
      { rollId: "roll-1", outcome: "dropped", reason: "  could not finish  " },
      { actor: ACTOR },
    );

    expect(catalogRepo.createCompletionRequest).toHaveBeenCalledWith(dbFake.db, "sp-1", "roll-1", "dropped", "could not finish", null, undefined, undefined);
  });
});

describe("resolveGameRoll — direct outcome", () => {
  it("requires a five-character reason for a drop", async () => {
    queueRollAndPlayer(gameRoll(), seasonPlayer());
    await expect(
      resolveGameRoll({ rollId: "roll-1", outcome: "dropped", comment: "bad" }, { actor: ACTOR }),
    ).rejects.toMatchObject({ code: "formReasonRequired" });
    expect(turn.applyResolvedTurn).not.toHaveBeenCalled();
  });

  it("rejects a non-integer rating", async () => {
    queueRollAndPlayer(gameRoll(), seasonPlayer());
    await expect(
      resolveGameRoll({ rollId: "roll-1", outcome: "passed", rating: 1.5 }, { actor: ACTOR }),
    ).rejects.toMatchObject({ code: "formRatingInvalid" });
  });

  it("delegates a valid pass to the canonical turn with trimmed notes", async () => {
    queueRollAndPlayer(gameRoll(), seasonPlayer());
    await expect(
      resolveGameRoll(
        { rollId: "roll-1", outcome: "passed", comment: "  nice run  ", rating: 9 },
        { actor: ACTOR },
      ),
    ).resolves.toBe(TURN_RESULT);

    expect(turn.applyResolvedTurn).toHaveBeenCalledWith(
      expect.objectContaining({
        sp: expect.objectContaining({ id: "sp-1" }),
        roll: expect.objectContaining({ id: "roll-1" }),
        outcome: "passed",
        notes: "nice run",
        rating: 9,
        config: expect.objectContaining({ rerolls: expect.any(Object) }),
      }),
    );
  });

  it("passes an empty comment through as null notes", async () => {
    queueRollAndPlayer(gameRoll(), seasonPlayer());
    await resolveGameRoll({ rollId: "roll-1", outcome: "passed", comment: "   " }, { actor: ACTOR });
    expect(turn.applyResolvedTurn).toHaveBeenCalledWith(
      expect.objectContaining({ notes: null, rating: null }),
    );
  });

  it("forwards the turn result unchanged", async () => {
    queueRollAndPlayer(gameRoll(), seasonPlayer());
    turn.applyResolvedTurn.mockResolvedValue({ diceResults: [1], fromPosition: 0, toPosition: 1, newBalancePoints: 0 });
    await expect(
      resolveGameRoll({ rollId: "roll-1", outcome: "dropped", reason: "gave up" }, { actor: ACTOR }),
    ).resolves.toEqual({ diceResults: [1], fromPosition: 0, toPosition: 1, newBalancePoints: 0 });
  });
});
