import { beforeEach, describe, expect, it, vi } from "vitest";

import { SeasonConfigSchema } from "@/lib/engine/config";
import { getDictionary } from "@/lib/i18n/dictionaries";
import { getExpeditionSites } from "@/lib/modules/game/service/expedition";
import { joinExpeditionAction } from "./expedition";

const fake = vi.hoisted(() => {
  const rows: unknown[][] = [];
  const insert = vi.fn();
  const committed = vi.fn();
  const query = () => {
    const statement = {
      from: () => statement, where: () => statement, for: () => statement, innerJoin: () => statement,
      then: (resolve: (result: unknown[]) => unknown) => Promise.resolve(rows.shift() ?? []).then(resolve),
    };
    return statement;
  };
  const tx = {
    select: query, selectDistinct: query,
    insert: () => ({ values: (value: unknown) => ({ onConflictDoNothing: () => ({ returning: () => insert(value) }) }) }),
  };
  const db = { ...tx, transaction: async (run: (tx: unknown) => Promise<void>) => { await run(tx); committed(); } };
  return { rows, tx, db, committed, insert, actor: vi.fn(), refresh: vi.fn(), write: vi.fn(), announce: vi.fn() };
});

vi.mock("@/lib/infrastructure/db", () => ({ db: fake.db }));
vi.mock("@/lib/infrastructure/auth/session", () => ({ getCurrentUser: fake.actor }));
vi.mock("@/lib/infrastructure/events", () => ({ logEvent: fake.write }));
vi.mock("@/lib/i18n/server", () => ({ getT: async () => ({ t: getDictionary("en") }) }));
vi.mock("next/cache", () => ({ revalidatePath: fake.refresh }));

const config = SeasonConfigSchema.parse({ board: { size: 24 }, iee: { enabled: true, expedition: { bridge: "craft" } } });
const season = { id: "s", startedAt: new Date(0), status: "active", config } as const;
const viewer = { id: "runner", status: "finished" } as const;
const crossing = { from: 6, to: 8, username: "other" };
const template = {
  key: "craft", id: "id", title: "Plan", descriptionMd: "Find a way", reward: { points: 2 },
  requiresProof: true, defaultDeadlineHours: null, updatedAt: new Date(0),
};
const errors = getDictionary("en").core.errors;

async function preview() {
  fake.rows.push([crossing], [], [template]);
  const [site] = await getExpeditionSites(season, config, viewer, "hq");
  const data = new FormData();
  data.set("token", site.offer!.token);
  return data;
}

describe("joining a team challenge", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    fake.rows.length = 0;
    fake.actor.mockResolvedValue({ id: "account", username: "human" });
    fake.insert.mockResolvedValue([{ id: "assignment", title: template.title, eventKey: template.key }]);
    fake.write.mockImplementation(async (_, options) => { options.afterCommit.push(fake.announce); });
  });

  it("allows finishers, takes all assignment fields from the server and broadcasts only after commit", async () => {
    const form = await preview();
    form.set("seasonPlayerId", "another");
    form.set("reward", "100");
    fake.rows.push([season], [viewer], [crossing], [], [template]);
    expect(await joinExpeditionAction({}, form)).toEqual({ ok: "assigned" });
    expect(fake.insert).toHaveBeenCalledExactlyOnceWith(expect.objectContaining({
      seasonId: "s", seasonPlayerId: "runner", eventKey: "craft", source: "expedition", reward: { points: 2 }, dueAt: null,
    }));
    expect(fake.write).toHaveBeenCalledWith({
      eventType: "event_assigned", seasonId: "s", seasonPlayerId: "runner",
      payload: { eventKey: "craft", playerEventId: "assignment", title: "Plan" },
    }, expect.objectContaining({ tx: fake.tx }));
    expect(fake.committed).toHaveBeenCalledBefore(fake.announce);
    expect(fake.refresh.mock.calls).toEqual([["/dashboard"], ["/board"], ["/feed"]]);
  });

  it("rejects a stale preview after a reset, a changed timer, a retirement or a different membership", async () => {
    const data = await preview();
    for (const rows of [
      [[{ ...season, startedAt: new Date(1) }], [viewer], [crossing], [], [template]],
      [[season], [viewer], [crossing], [], [{ ...template, defaultDeadlineHours: 2 }]],
      [[season], [viewer], [crossing], [], []],
      [[season], [{ ...viewer, id: "second" }], [crossing], [], [template]],
      [[season], [viewer], [], [], [template]],
      [[season], [viewer], [crossing], [{ key: "craft", playerId: viewer.id, source: "expedition", status: "rejected" }], [template]],
    ]) {
      fake.rows.push(...rows);
      expect(await joinExpeditionAction({}, data)).toMatchObject({ error: errors.ieeExpeditionChanged });
    }
    expect(fake.insert).not.toHaveBeenCalled();
    expect(fake.write).not.toHaveBeenCalled();
  });

  it("handles a concurrent assignment without claiming success or broadcasting twice", async () => {
    const data = await preview();
    fake.rows.push([season], [viewer], [crossing], [], [template]);
    fake.insert.mockResolvedValueOnce([]);
    expect(await joinExpeditionAction({}, data)).toMatchObject({ error: errors.ieeDecisionSettled });
    expect(fake.write).not.toHaveBeenCalled();
    expect(fake.refresh).not.toHaveBeenCalled();
  });

  it("rejects ambiguous forms, bots, guests, inactive players and paused seasons", async () => {
    const noToken = new FormData();
    expect(await joinExpeditionAction({}, noToken)).toMatchObject({ error: errors.ieeExpeditionChanged });
    const data = await preview();
    data.append("token", "extra");
    expect(await joinExpeditionAction({}, data)).toMatchObject({ error: errors.ieeExpeditionChanged });
    const valid = await preview();
    fake.actor.mockResolvedValueOnce(null).mockResolvedValueOnce({ username: "bot_1234abcd_1" });
    fake.rows.push([], [season], [], [season], [{ ...viewer, status: "withdrawn" }]);
    for (const error of [errors.gameLoginRequired, errors.gameNotAllowed, errors.gameSeasonNotActive, errors.gameNotAllowed, errors.gamePlayerNotActive]) {
      expect(await joinExpeditionAction({}, valid)).toMatchObject({ error });
    }
    expect(fake.insert).not.toHaveBeenCalled();
  });
});
