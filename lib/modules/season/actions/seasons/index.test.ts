import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { resolveMovement } from "@/lib/engine/board/movement";
import { courseForks } from "@/lib/engine/board/forks";
import { routeSections } from "@/lib/engine/board/route";
import { SeasonConfigSchema } from "@/lib/engine/config";
import { cellTypeCounts, generateBoardCells } from "@/lib/modules/catalog/pool/board-generator";
import { AdminError } from "@/lib/modules/season/service/errors";

import {
  changeStatusAction,
  createSeasonAction,
  resetSeasonAction,
  resetSeasonDirectAction,
  updateSeasonSettingsAction,
} from "./index";

const cache = vi.hoisted(() => ({ revalidatePath: vi.fn() }));
vi.mock("next/cache", () => cache);

const navigation = vi.hoisted(() => ({ redirect: vi.fn() }));
vi.mock("next/navigation", () => navigation);

const session = vi.hoisted(() => ({ getCurrentUser: vi.fn() }));
vi.mock("@/lib/infrastructure/auth/session", () => session);

const i18n = vi.hoisted(() => ({ getT: vi.fn() }));
vi.mock("@/lib/i18n/server", () => i18n);
i18n.getT.mockResolvedValue({
  locale: "en",
  t: {
    core: {
      errors: {
        formUnknown: "Unknown error",
        formConfigInvalidJson: "Bad JSON",
        adminStaffRequired: "Staff only",
        adminInvalidTransition: "Invalid {from}->{to}",
        adminSeasonNotFound: "No season",
      },
    },
    admin: {
      feedback: {
        seasonCreated: "Season {id} created",
        statusChanged: "Status {status}",
        seasonReset: "Season reset",
        settingsSaved: "Settings saved",
      },
    },
  },
});

const logger = vi.hoisted(() => ({
  log: { debug: vi.fn(), info: vi.fn(), warn: vi.fn(), error: vi.fn() },
}));
vi.mock("@/lib/infrastructure/logger", () => logger);

const service = vi.hoisted(() => ({
  changeSeasonStatus: vi.fn(),
  createSeason: vi.fn(),
  resetSeason: vi.fn(),
  updateSeasonSettings: vi.fn(),
}));
vi.mock("@/lib/modules/season/service", () => service);

const EMPTY = {};

function formData(entries: Record<string, string>): FormData {
  const fd = new FormData();
  for (const [key, value] of Object.entries(entries)) fd.set(key, value);
  return fd;
}

beforeEach(() => {
  cache.revalidatePath.mockClear();
  navigation.redirect.mockClear();
  session.getCurrentUser.mockReset();
  session.getCurrentUser.mockResolvedValue({ id: "admin-1", role: "admin" });
  for (const fn of Object.values(service)) fn.mockReset();
  service.createSeason.mockResolvedValue("season-9");
  service.changeSeasonStatus.mockResolvedValue(undefined);
  service.resetSeason.mockResolvedValue(undefined);
  service.updateSeasonSettings.mockResolvedValue(undefined);
});

afterEach(() => {
  vi.unstubAllEnvs();
});

describe("createSeasonAction", () => {
  it("builds eight forks in four equal regions and spends bonus points in either direction", async () => {
    await createSeasonAction(EMPTY, formData({ title: "Journey", longRun: "1", shortRunBypasses: "1" }));
    const config = SeasonConfigSchema.parse(service.createSeason.mock.calls[0][0].config);
    expect(config.board).toMatchObject({ visualTheme: "expedition", loop: false, size: 120, crossroads: true });
    expect(config.board.bypasses).toBeFalsy();
    expect(courseForks(config.board).map(({ start }) => start)).toEqual([2, 17, 32, 47, 62, 77, 92, 107]);
    const regions = [0, 0, 0, 0];
    for (const { slot, start, end } of routeSections(config.board.size, config.board.route)) regions[slot] += end - start;
    expect(regions).toEqual([30, 30, 30, 30]);
    const cells = generateBoardCells(config, () => 0.5);
    expect(cellTypeCounts(cells.map((cell) => cell.cellType))).toEqual({
      start: 1, bonus: 24, penalty: 16, normal: 78, finish: 1,
    });
    const turn = { config, currentPosition: 10, balancePoints: 2, streakPass: 0, streakDrop: 2, rng: () => 0.5 };
    expect(resolveMovement({ ...turn, outcome: "passed" })).toMatchObject({ diceResults: [4], newPosition: 16 });
    expect(resolveMovement({ ...turn, outcome: "dropped" })).toMatchObject({ diceResults: [4], newPosition: 4 });
  });

  it("honours visual edits on a long run while ignoring injected sprint options", async () => {
    const route = { template: "highlands", stopsPerSector: 3, biomes: [{ slot: 1, weight: 1 }] };
    await createSeasonAction(EMPTY, formData({
      title: "Journey", longRun: "1", shortRun: "1", shortRunBypasses: "1", board_visualTheme: "fantasy", board_route: JSON.stringify(route),
    }));
    const config = SeasonConfigSchema.parse(service.createSeason.mock.calls[0][0].config);
    expect(config.board).toMatchObject({ visualTheme: "fantasy", route, size: 120, crossroads: true });
    expect(config.board.bypasses).toBeFalsy();
  });

  it("creates a short linear route with symmetric movement even on consecutive drops", async () => {
    const route = { template: "highlands", stopsPerSector: 3, biomes: [{ slot: 1, weight: 1 }] };
    await createSeasonAction(EMPTY, formData({
      title: "Sprint", shortRun: "1", board_visualTheme: "fantasy", board_route: JSON.stringify(route),
    }));
    const config = SeasonConfigSchema.parse(service.createSeason.mock.calls[0][0].config);
    expect(config.board).toMatchObject({ visualTheme: "fantasy", route, loop: false });
    const cells = generateBoardCells(config, () => 0.5);
    expect(cells.at(-1)).toMatchObject({ position: 23, cellType: "finish" });
    expect(cellTypeCounts(cells.map((cell) => cell.cellType))).toEqual({
      start: 1, bonus: 4, penalty: 2, normal: 16, finish: 1,
    });

    const turn = { config, currentPosition: 10, balancePoints: 4, streakPass: 0, streakDrop: 2, rng: () => 0.99 };
    expect(resolveMovement({ ...turn, outcome: "passed" })).toMatchObject({ diceResults: [6], newPosition: 16 });
    expect(resolveMovement({ ...turn, outcome: "dropped" })).toMatchObject({ diceResults: [6], newPosition: 4 });
  });

  it("builds a short run with two movement choices only by explicit request", async () => {
    await createSeasonAction(EMPTY, formData({ title: "Sprint", shortRun: "1", shortRunBypasses: "1" }));
    const config = SeasonConfigSchema.parse(service.createSeason.mock.calls[0][0].config);
    expect(config.board).toMatchObject({ bypasses: true, size: 24, loop: false });
    expect(config.points.startingBalance).toBe(0);
    const cells = generateBoardCells(config, () => 0.5);
    expect(cells.filter((cell) => cell.config.steps === 1)).toHaveLength(4);
    await createSeasonAction(EMPTY, formData({ title: "Ordinary", shortRunBypasses: "1" }));
    expect(service.createSeason.mock.calls[1][0].config).toBeUndefined();
  });

  it("ignores injected run presets on a clone and keeps its explicit visual edits", async () => {
    const cloneFrom = "22222222-2222-2222-2222-222222222222";
    await createSeasonAction(EMPTY, formData({ title: "Copy", cloneFrom, longRun: "1", shortRun: "1", shortRunBypasses: "1", board_visualTheme: "fantasy" }));
    expect(service.createSeason).toHaveBeenCalledWith(expect.objectContaining({
      cloneBoardFromSeasonId: cloneFrom, config: { board: { visualTheme: "fantasy" } },
    }));
  });

  it("submits the selected map in the same request as the new season", async () => {
    const route = { template: "highlands", stopsPerSector: 3, biomes: [{ slot: 1, weight: 1 }] };
    await createSeasonAction(EMPTY, formData({ title: "Map", board_visualTheme: "fantasy", board_route: JSON.stringify(route) }));
    expect(service.createSeason).toHaveBeenCalledWith(expect.objectContaining({ config: { board: { visualTheme: "fantasy", route } } }));
    service.createSeason.mockClear();
    expect(await createSeasonAction(EMPTY, formData({ title: "Map", board_route: "{" }))).toEqual({ error: "Bad JSON" });
    expect(service.createSeason).not.toHaveBeenCalled();
  });
  it("passes title, slug and clone source through and redirects to the new season", async () => {
    const result = await createSeasonAction(
      EMPTY,
      formData({ title: "Run 1", slug: "run-1", cloneFrom: "22222222-2222-2222-2222-222222222222" }),
    );

    expect(service.createSeason).toHaveBeenCalledWith({
      title: "Run 1",
      slug: "run-1",
      cloneBoardFromSeasonId: "22222222-2222-2222-2222-222222222222",
    });
    expect(navigation.redirect).toHaveBeenCalledWith("/admin/seasons/season-9");
    expect(cache.revalidatePath).toHaveBeenCalledWith("/admin");
    expect(result).toEqual({ ok: "Season season-9 created" });
  });

  it("omits an empty clone source", async () => {
    await createSeasonAction(EMPTY, formData({ title: "Run 1", slug: "run-1" }));
    expect(service.createSeason).toHaveBeenCalledWith({
      title: "Run 1",
      slug: "run-1",
      cloneBoardFromSeasonId: undefined,
    });
  });

  it("translates a domain failure and never redirects", async () => {
    service.createSeason.mockRejectedValue(new AdminError("adminStaffRequired"));
    const result = await createSeasonAction(EMPTY, formData({ title: "Run", slug: "run" }));
    expect(result).toEqual({ error: "Staff only" });
    expect(navigation.redirect).not.toHaveBeenCalled();
    expect(cache.revalidatePath).not.toHaveBeenCalled();
  });
});

describe("changeStatusAction", () => {
  it("changes the status and revalidates the season surfaces", async () => {
    const result = await changeStatusAction(EMPTY, formData({ seasonId: "season-1", status: "active" }));

    expect(service.changeSeasonStatus).toHaveBeenCalledWith("season-1", "active");
    expect(result).toEqual({ ok: "Status active" });
    expect(cache.revalidatePath).toHaveBeenCalledWith("/admin");
    expect(cache.revalidatePath).toHaveBeenCalledWith("/admin/seasons/season-1/players");
  });

  it("translates an illegal transition with its params", async () => {
    service.changeSeasonStatus.mockRejectedValue(
      new AdminError("adminInvalidTransition", { from: "draft", to: "finished" }),
    );
    const result = await changeStatusAction(EMPTY, formData({ seasonId: "season-1", status: "finished" }));
    expect(result).toEqual({ error: "Invalid draft->finished" });
    expect(cache.revalidatePath).not.toHaveBeenCalled();
  });
});

describe("resetSeasonAction", () => {
  it("resets the season and clears every public surface", async () => {
    const result = await resetSeasonAction(EMPTY, formData({ seasonId: "season-1" }));

    expect(service.resetSeason).toHaveBeenCalledWith("season-1");
    expect(result).toEqual({ ok: "Season reset" });
    const paths = cache.revalidatePath.mock.calls.map((c) => c[0]);
    expect(paths).toEqual(
      expect.arrayContaining([
        "/admin",
        "/admin/seasons/season-1",
        "/board",
        "/dashboard",
        "/leaderboard",
        "/feed",
      ]),
    );
  });

  it("translates a domain failure", async () => {
    service.resetSeason.mockRejectedValue(new AdminError("adminSeasonNotFound"));
    const result = await resetSeasonAction(EMPTY, formData({ seasonId: "season-1" }));
    expect(result).toEqual({ error: "No season" });
  });
});

describe("resetSeasonDirectAction", () => {
  it("resets and revalidates but returns nothing", async () => {
    await expect(resetSeasonDirectAction(formData({ seasonId: "season-1" }))).resolves.toBeUndefined();
    expect(service.resetSeason).toHaveBeenCalledWith("season-1");
    expect(cache.revalidatePath).toHaveBeenCalledWith("/board");
    expect(cache.revalidatePath).toHaveBeenCalledWith("/feed");
  });
});

describe("updateSeasonSettingsAction", () => {
  it("parses the structured payload and saves the config", async () => {
    const result = await updateSeasonSettingsAction(
      EMPTY,
      formData({ seasonId: "season-1", structured: "1", dice_sides: "8", rulesMode: "manual", rulesMd: "# Rules" }),
    );

    expect(service.updateSeasonSettings).toHaveBeenCalledWith(
      expect.objectContaining({
        seasonId: "season-1",
        rulesMd: "# Rules",
        config: expect.objectContaining({ dice: expect.objectContaining({ sides: 8 }) }),
      }),
    );
    expect(result).toEqual({ ok: "Settings saved" });
    expect(cache.revalidatePath).toHaveBeenCalledWith("/rules");
    expect(cache.revalidatePath).toHaveBeenCalledWith("/board");
  });

  it("hands the service the season's catalog when the wizard sent one, and only then", async () => {
    const rows = [{ entryId: "e1", revisionId: "r1" }];
    await updateSeasonSettingsAction(EMPTY, formData({ seasonId: "season-1", structured: "1", ieeCatalog: JSON.stringify(rows) }));
    expect(service.updateSeasonSettings).toHaveBeenLastCalledWith(expect.objectContaining({ catalog: rows }));

    await updateSeasonSettingsAction(EMPTY, formData({ seasonId: "season-1", structured: "1" }));
    expect(service.updateSeasonSettings.mock.lastCall![0]).not.toHaveProperty("catalog");
  });

  it("reports malformed legacy JSON without calling the service", async () => {
    const result = await updateSeasonSettingsAction(
      EMPTY,
      formData({ seasonId: "season-1", config: "{oops", rulesMode: "manual", rulesMd: "# R" }),
    );

    expect(result).toEqual({ error: "Bad JSON", debug: undefined });
    expect(service.updateSeasonSettings).not.toHaveBeenCalled();
    expect(cache.revalidatePath).not.toHaveBeenCalled();
  });

  it("exposes the raw payload in the dev-only debug field", async () => {
    vi.stubEnv("NODE_ENV", "development");
    const result = await updateSeasonSettingsAction(EMPTY, formData({ seasonId: "season-1", config: "{oops" }));
    expect(result.error).toBe("Bad JSON");
    expect(result.debug).toContain("JSON.parse failed: {oops");
  });

  it("reports a form that carries neither structured nor legacy config", async () => {
    const result = await updateSeasonSettingsAction(EMPTY, formData({ seasonId: "season-1" }));
    expect(result).toEqual({ error: "Unknown error" });
    expect(service.updateSeasonSettings).not.toHaveBeenCalled();
  });

  it("translates a domain failure from the service", async () => {
    service.updateSeasonSettings.mockRejectedValue(new AdminError("adminSeasonNotFound"));
    const result = await updateSeasonSettingsAction(
      EMPTY,
      formData({ seasonId: "season-1", structured: "1" }),
    );
    expect(result).toEqual({ error: "No season" });
  });
});
