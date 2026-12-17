import { beforeEach, describe, expect, it, vi } from "vitest";

import { chooseMilestoneAction } from "./milestones";

const session = vi.hoisted(() => ({ getCurrentUser: vi.fn() }));
vi.mock("@/lib/infrastructure/auth/session", () => session);
const cache = vi.hoisted(() => ({ revalidatePath: vi.fn() }));
vi.mock("next/cache", () => cache);
const events = vi.hoisted(() => ({ logEvent: vi.fn(), announce: vi.fn() }));
vi.mock("@/lib/infrastructure/events", () => events);
vi.mock("@/lib/i18n/server", () => ({
  getT: async () => ({ t: { core: { errors: {
    gameLoginRequired: "Sign in", gameNotAllowed: "No access", gameSeasonNotActive: "Inactive season",
    gamePlayerNotActive: "Inactive player", ieeDecisionChoiceInvalid: "Invalid answer",
    ieeDecisionNotFound: "Offer gone", ieeDecisionSettled: "Already answered", formUnknown: "Failed",
  } } } }),
}));
vi.mock("@/lib/infrastructure/logger", () => ({ log: { error: vi.fn() } }));

/** Drive the real service and event repository through a transaction with queued reads. */
const store = vi.hoisted(() => {
  const rows: unknown[][] = [];
  const claim = vi.fn();
  const insert = vi.fn();
  const commit = vi.fn();
  const tx = {
    select: () => {
      const query = {
        from: () => query,
        where: () => query,
        orderBy: () => query,
        limit: () => query,
        for: () => query,
        then: (resolve: (value: unknown[]) => unknown) => Promise.resolve(rows.shift() ?? []).then(resolve),
      };
      return query;
    },
    update: () => ({
      set: (patch: unknown) => ({ where: () => ({ returning: () => claim(patch) }) }),
    }),
    insert: () => ({
      values: (value: unknown) => ({ onConflictDoNothing: () => ({ returning: () => insert(value) }) }),
    }),
  };
  const transaction = vi.fn(async (fn: (value: unknown) => Promise<void>) => {
    await fn(tx);
    commit();
  });
  return { rows, tx, transaction, claim, insert, commit };
});
vi.mock("@/lib/infrastructure/db", () => ({ db: { transaction: store.transaction } }));

const season = { id: "s", config: { iee: { enabled: true, milestones: true, events: ["a", "b", "c"] } } };
const player = { id: "p", status: "active" };
const milestone = { id: "point", position: 6, moveId: "move" };
const template = { id: "tpl", key: "b", title: "Review", defaultDeadlineHours: null };

function choose(fields: Record<string, string>, id = milestone.id) {
  const form = new FormData();
  form.set("milestoneId", id);
  for (const [key, value] of Object.entries(fields)) form.set(key, value);
  return chooseMilestoneAction({}, form);
}

beforeEach(() => {
  vi.clearAllMocks();
  store.rows.length = 0;
  session.getCurrentUser.mockResolvedValue({ id: "u" });
  store.claim.mockResolvedValue([{ id: milestone.id }]);
  store.insert.mockResolvedValue([{ id: "event", eventKey: "b", title: "Review" }]);
  events.logEvent.mockImplementation(async (_entry, transaction) => {
    transaction.afterCommit.push(events.announce);
  });
});

describe("chooseMilestoneAction", () => {
  it.each(["active", "finished"])("assigns the selected challenge to a %s runner and publishes after commit", async (status) => {
    store.rows.push([season], [{ ...player, status }], [milestone], [], [{ key: "a" }, template]);
    await expect(choose({ eventKey: "b" })).resolves.toEqual({ ok: "assigned" });
    expect(store.claim).toHaveBeenCalledExactlyOnceWith({ selectedKey: "b", resolvedAt: expect.any(Date) });
    expect(store.insert).toHaveBeenCalledExactlyOnceWith(expect.objectContaining({
      seasonId: "s", seasonPlayerId: "p", source: "milestone", sourceMoveId: "move", eventKey: "b", eventTemplateId: "tpl",
    }));
    expect(events.logEvent).toHaveBeenCalledExactlyOnceWith({
      seasonId: "s", seasonPlayerId: "p", eventType: "event_assigned",
      payload: { eventKey: "b", title: "Review", playerEventId: "event" },
    }, { tx: store.tx, afterCommit: [events.announce] });
    expect(store.commit).toHaveBeenCalledBefore(events.announce);
    expect(events.announce).toHaveBeenCalledOnce();
    expect(cache.revalidatePath).toHaveBeenCalledWith("/dashboard");
    expect(cache.revalidatePath).toHaveBeenCalledWith("/feed");
  });

  it("only closes the current milestone on explicit skip", async () => {
    store.rows.push([season], [player], [milestone]);
    await expect(choose({ skip: "1" })).resolves.toEqual({ ok: "skipped" });
    expect(store.claim).toHaveBeenCalledExactlyOnceWith({ selectedKey: null, resolvedAt: expect.any(Date) });
    expect(store.insert).not.toHaveBeenCalled();
    expect(events.logEvent).not.toHaveBeenCalled();
  });

  it.each<Record<string, string>>([{}, { skip: "0" }, { eventKey: " " }, { skip: "1", eventKey: "a" }])(
    "never interprets an ambiguous answer as a skip (%o)", async (fields) => {
      await expect(choose(fields)).resolves.toMatchObject({ error: "Invalid answer" });
      expect(store.transaction).not.toHaveBeenCalled();
    },
  );

  it("requires an id and an authenticated player", async () => {
    await expect(choose({ skip: "1" }, "")).resolves.toMatchObject({ error: "Offer gone" });
    session.getCurrentUser.mockResolvedValue(null);
    await expect(choose({ skip: "1" })).resolves.toMatchObject({ error: "Sign in" });
    expect(store.transaction).not.toHaveBeenCalled();
  });

  it("requires an active season and the actor's own eligible participant", async () => {
    await expect(choose({ skip: "1" })).resolves.toMatchObject({ error: "Inactive season" });
    store.rows.push([season], []);
    await expect(choose({ skip: "1" })).resolves.toMatchObject({ error: "No access" });
    store.rows.push([season], [{ ...player, status: "withdrawn" }]);
    await expect(choose({ skip: "1" })).resolves.toMatchObject({ error: "Inactive player" });
    expect(store.claim).not.toHaveBeenCalled();
  });

  it("refuses a stale, foreign or later milestone even when skipping", async () => {
    store.rows.push([season], [player], [milestone], [season], [player], []);
    await expect(choose({ skip: "1" }, "other")).resolves.toMatchObject({ error: "Offer gone" });
    await expect(choose({ skip: "1" })).resolves.toMatchObject({ error: "Offer gone" });
    expect(store.claim).not.toHaveBeenCalled();
  });

  it("does not accept an active template outside the two current options or a retired one", async () => {
    store.rows.push([season], [player], [milestone], [], [{ key: "a" }, template, { key: "c" }]);
    await expect(choose({ eventKey: "c" })).resolves.toMatchObject({ error: "Invalid answer" });
    store.rows.push([season], [player], [milestone], [], []);
    await expect(choose({ eventKey: "b" })).resolves.toMatchObject({ error: "Invalid answer" });
    expect(store.claim).not.toHaveBeenCalled();
  });

  it("prevents a second answer or a duplicate assignment from consuming the milestone", async () => {
    store.rows.push([season], [player], [milestone], [], [template]);
    store.claim.mockResolvedValueOnce([]);
    await expect(choose({ eventKey: "b" })).resolves.toMatchObject({ error: "Already answered" });
    expect(store.insert).not.toHaveBeenCalled();
    store.rows.push([season], [player], [milestone], [], [template]);
    store.insert.mockResolvedValueOnce([]);
    await expect(choose({ eventKey: "b" })).resolves.toMatchObject({ error: "Invalid answer" });
    expect(store.commit).not.toHaveBeenCalled();
    expect(events.logEvent).not.toHaveBeenCalled();
  });

  it("does not broadcast a rolled-back assignment", async () => {
    store.rows.push([season], [player], [milestone], [], [template]);
    store.commit.mockImplementationOnce(() => { throw new Error("rollback"); });
    await expect(choose({ eventKey: "b" })).resolves.toMatchObject({ error: "Failed" });
    expect(events.announce).not.toHaveBeenCalled();
    expect(cache.revalidatePath).not.toHaveBeenCalled();
  });
});
