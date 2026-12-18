import { beforeEach, describe, expect, it, vi } from "vitest";

import { routeFromTemplate } from "@/lib/engine/board/route";
import { SeasonConfigSchema } from "@/lib/engine/config";
import { getDictionary } from "@/lib/i18n/dictionaries";
import { wheelTasks } from "@/lib/i18n/event-wheel";
import { spinEventWheelAction } from "../actions/event-wheel";
import { getEventWheel, spinEventWheel } from "./event-wheel";

const io = vi.hoisted(() => ({
  execute: vi.fn(), commit: vi.fn(), logEvent: vi.fn(), announce: vi.fn(), getCurrentUser: vi.fn(), revalidatePath: vi.fn(),
}));
vi.mock("@/lib/infrastructure/auth/session", () => ({ getCurrentUser: io.getCurrentUser }));
vi.mock("@/lib/infrastructure/events", () => ({ logEvent: io.logEvent }));
vi.mock("next/cache", () => ({ revalidatePath: io.revalidatePath }));
vi.mock("@/lib/i18n/server", () => ({
  getLocale: async () => "en",
  getT: async () => ({ locale: "en", t: getDictionary("en") }),
}));
vi.mock("@/lib/infrastructure/db", async () => {
  const { drizzle } = await import("drizzle-orm/pg-proxy");
  const db = drizzle(io.execute);
  return {
    db: Object.assign(db, {
      transaction: async (run: (tx: typeof db) => Promise<unknown>) => {
        const result = await run(db);
        io.commit();
        return result;
      },
    }),
  };
});

const config = SeasonConfigSchema.parse({
  board: { size: 120, loop: false, route: routeFromTemplate("trail") },
  iee: { enabled: true, milestones: true, routeChapters: true, tacticalStops: true },
});
const data = {
  seasons: [] as unknown[][],
  players: [] as unknown[][],
  passes: [] as unknown[][],
  history: [] as unknown[][],
  inserted: [] as unknown[][],
};
const query = (fragment: string) => io.execute.mock.calls.find(([sql]) => sql.includes(fragment));
const offer = async () => (await getEventWheel("player", config, "en"))!;

beforeEach(() => {
  vi.clearAllMocks();
  data.seasons = [["season", config]];
  data.players = [["player", "active"]];
  data.passes = [["pass", 30]];
  data.history = [];
  data.inserted = [["new-event"]];
  io.getCurrentUser.mockResolvedValue({ id: "owner", username: "test" });
  io.logEvent.mockImplementation(async (_entry, transaction) => {
    transaction.afterCommit.push(io.announce);
  });
  io.execute.mockImplementation(async (sql: string) => {
    if (sql.includes('from "seasons"')) return { rows: data.seasons };
    if (sql.includes('from "season_players"')) return { rows: data.players };
    if (sql.includes('from "moves"')) return { rows: data.passes };
    if (sql.includes('from "player_events"')) return { rows: data.history };
    if (sql.includes('insert into "player_events"')) return { rows: data.inserted };
    throw new Error(sql);
  });
});

describe("Event wheel preview", () => {
  it("does not query the wheel on loops, legacy boards or seasons without chapters", async () => {
    for (const disabled of [{ enabled: false }, { routeChapters: false }, { milestones: false }]) {
      expect(await getEventWheel("p", { ...config, iee: { ...config.iee, ...disabled } }, "en")).toBeNull();
    }
    expect(await getEventWheel("p", { ...config, board: { ...config.board, loop: true } }, "en")).toBeNull();
    expect(io.execute).not.toHaveBeenCalled();
  });

  it("previews the options before a pass but supplies no claim token", async () => {
    data.passes = [];
    expect(await offer()).toEqual({ status: "need_pass", options: wheelTasks("en"), slot: null, points: 2, token: "" });
    const [sql, params] = query('from "moves"')!;
    expect(params).toEqual(["player", "passed", 1]);
    expect(sql).toContain('"game_rolls"."season_player_id" = "moves"."season_player_id"');
    expect(sql).toContain('"game_rolls"."resolved_at" is not null');
    expect(sql).toContain('order by "game_rolls"."resolved_at" desc');
    expect(query('from "player_events"')![1]).toEqual(["player", "event_wheel"]);
  });

  it("uses the last pass's final biome, not its sector, and spends the region even on rejection", async () => {
    data.history = [["wheel:0:wheel_trophy", "rejected"]];
    for (const end of [0, 29]) {
      data.passes = [["pass", end]];
      expect(await offer()).toMatchObject({ status: "claimed", slot: 0, token: "" });
    }
    data.passes = [["pass", 30]];
    const next = await offer();
    expect(next).toMatchObject({ status: "ready", slot: 1 });
    expect(next.options.map((o) => o.key)).not.toContain("wheel_trophy");
    const custom = { ...config, board: { ...config.board, route: routeFromTemplate("waterways") } };
    expect(await getEventWheel("player", custom, "en")).toMatchObject({ status: "ready", slot: 2 });
  });

  it.each(["assigned", "submitted"])("blocks a second task with an %s event in another region", async (status) => {
    data.history = [["wheel:3:wheel_trailer", status]];
    expect(await offer()).toMatchObject({ status: "pending", slot: 1, token: "" });
    await expect(spinEventWheel("", "en", () => 0)).rejects.toMatchObject({ code: "ieeDecisionNotFound" });
    expect(query('insert into "player_events"')).toBeUndefined();
  });
});

describe("Spinning for a metagame event", () => {
  it("draws without replacement, snapshots proof and reward and publishes only after commit", async () => {
    const tasks = wheelTasks("uk");
    data.history = [[`wheel:0:${tasks[0].key}`, "approved"]];
    const { token } = (await getEventWheel("player", config, "uk"))!;
    const rng = vi.fn(() => 0);
    const result = await spinEventWheel(token, "uk", rng);
    expect(result).toEqual({ id: "new-event", key: tasks[1].key });
    expect(rng).toHaveBeenCalledOnce();
    expect(query('from "seasons"')![0]).toContain("for share");
    const [lock, owner] = query('from "season_players"')!;
    expect(lock).toContain("for update");
    expect(owner).toEqual(["season", "owner"]);
    const eventKey = `wheel:1:${tasks[1].key}`;
    const [insert, params] = query('insert into "player_events"')!;
    expect(insert).toContain("on conflict do nothing");
    expect(params).toEqual(expect.arrayContaining([
      "season", "player", "event_wheel", "pass", eventKey, tasks[1].title, tasks[1].descriptionMd, true, JSON.stringify({ points: 2 }),
    ]));
    expect(io.logEvent).toHaveBeenCalledExactlyOnceWith({
      seasonId: "season", seasonPlayerId: "player", eventType: "event_assigned",
      payload: { eventKey, title: tasks[1].title, playerEventId: "new-event" },
    }, expect.objectContaining({ afterCommit: [io.announce] }));
    expect(io.logEvent).toHaveBeenCalledBefore(io.commit);
    expect(io.commit).toHaveBeenCalledBefore(io.announce);
  });

  it("rechecks the preview after a move, a locale change, a duplicate spin or disabling events", async () => {
    const { token } = await offer();
    const rng = vi.fn(() => 0);
    const denied = (locale: "ru" | "en" = "en") =>
      expect(spinEventWheel(token, locale, rng)).rejects.toMatchObject({ code: "ieeDecisionNotFound" });
    await denied("ru");
    data.passes = [["another-pass", 31]];
    await denied();
    data.passes = [["pass", 30]];
    data.history = [["wheel:1:wheel_trophy", "approved"]];
    await denied();
    data.history = [];
    data.seasons = [["season", {}]];
    await denied();
    expect(rng).not.toHaveBeenCalled();
    expect(io.logEvent).not.toHaveBeenCalled();
  });

  it("will not create a staff proxy, synthetic player or inactive participant assignment", async () => {
    const { token } = await offer();
    const denied = (code: string) => expect(spinEventWheel(token, "en", () => 0)).rejects.toMatchObject({ code });
    io.getCurrentUser.mockResolvedValueOnce(null);
    await denied("gameLoginRequired");
    io.getCurrentUser.mockResolvedValueOnce({ id: "bot", username: "bot_deadbeef_3" });
    await denied("gameNotAllowed");
    data.players = [["player", "withdrawn"]];
    await denied("gamePlayerNotActive");
    data.players = [];
    await denied("gameNotAllowed");
    data.seasons = [];
    await denied("gameSeasonNotActive");
    expect(query('insert into "player_events"')).toBeUndefined();
  });

  it("rejects malformed or lost claims with localized errors and no feed event", async () => {
    const errors = getDictionary("en").core.errors;
    expect(await spinEventWheelAction("wheel_trophy")).toEqual({ ok: false, error: errors.ieeDecisionNotFound });
    expect(io.execute).not.toHaveBeenCalled();
    data.inserted = [];
    expect(await spinEventWheelAction((await offer()).token)).toEqual({ ok: false, error: errors.ieeDecisionSettled });
    expect(io.logEvent).not.toHaveBeenCalled();
    expect(io.revalidatePath).not.toHaveBeenCalled();
  });

  it("returns a real option and the proof target and refreshes the dashboard and feed", async () => {
    const state = await offer();
    const result = await spinEventWheelAction(state.token);
    expect(result).toEqual({ ok: true, key: expect.any(String), id: "new-event" });
    expect(state.options.map((o) => o.key)).toContain(result.ok && result.key);
    expect(io.revalidatePath).toHaveBeenCalledWith("/dashboard");
    expect(io.revalidatePath).toHaveBeenCalledWith("/feed");
  });
});
