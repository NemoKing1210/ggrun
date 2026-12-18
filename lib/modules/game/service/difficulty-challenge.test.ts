import { beforeEach, describe, expect, it, vi } from "vitest";
import { SeasonConfigSchema } from "@/lib/engine/config";
import { getDictionary } from "@/lib/i18n/dictionaries";
import { acceptDifficultyChallengeAction } from "../actions/difficulty-challenge";
import { acceptDifficultyChallenge } from "./difficulty-challenge";

const io = vi.hoisted(() => ({
  execute: vi.fn(), user: vi.fn(), reaction: vi.fn(), completion: vi.fn(), reroll: vi.fn(), approval: vi.fn(), refresh: vi.fn(),
}));
vi.mock("@/lib/infrastructure/auth/session", () => ({ getCurrentUser: io.user }));
vi.mock("@/lib/modules/catalog/repository", () => ({
  getPendingCompletionForRoll: io.completion, getPendingRerollForRoll: io.reroll, getApprovedRerollForRoll: io.approval,
}));
vi.mock("@/lib/modules/iee/decisions", () => ({ hasPendingDecision: io.reaction }));
vi.mock("next/cache", () => ({ revalidatePath: io.refresh }));
vi.mock("@/lib/i18n/server", () => ({ getT: async () => ({ t: getDictionary("en"), locale: "en" }) }));
vi.mock("@/lib/infrastructure/db", async () => {
  const { drizzle } = await import("drizzle-orm/pg-proxy");
  const db = drizzle(io.execute);
  return { db: Object.assign(db, { transaction: (run: (tx: typeof db) => unknown) => run(db) }) };
});

const rollId = "7b2865d8-e80f-4fa2-8761-d796b63281cb";
const config = SeasonConfigSchema.parse({ iee: { enabled: true, milestones: true, routeChapters: true } });

beforeEach(() => {
  vi.resetAllMocks();
  io.user.mockResolvedValue({ id: "owner", username: "test" });
  io.execute.mockResolvedValueOnce({ rows: [["participant", config]] }).mockResolvedValue({ rows: [[rollId]] });
});

describe("difficulty challenge", () => {
  it("locks only the owner's fresh roll, commits before refreshing the two forecasts", async () => {
    expect(await acceptDifficultyChallengeAction(rollId)).toEqual({ ok: true });
    const [[read, params], [write]] = io.execute.mock.calls;
    expect(read).toMatch(/for update/);
    expect(params).toEqual(expect.arrayContaining([rollId, "owner", "active", "rolled"]));
    expect(write).toContain("max_difficulty_accepted_at");
    expect(write).toContain("not exists");
    expect(io.refresh.mock.calls).toEqual([["/dashboard"], ["/board"]]);
  });

  it("requires a real session and a valid roll id", async () => {
    io.user.mockResolvedValueOnce(null);
    await expect(acceptDifficultyChallenge(rollId)).rejects.toMatchObject({ code: "gameLoginRequired" });
    await expect(acceptDifficultyChallenge("invalid")).rejects.toMatchObject({ code: "gameNotAllowed" });
    expect(io.execute).not.toHaveBeenCalled();
  });

  it.each([[], [["participant", {}]], [["participant", { ...config, board: { ...config.board, loop: true } }]]])(
    "does not write for missing, disabled or looping games %j", async (...rows) => {
      io.execute.mockReset().mockResolvedValue({ rows });
      await expect(acceptDifficultyChallenge(rollId)).rejects.toMatchObject({ code: "gameChallengeUnavailable" });
      expect(io.execute).toHaveBeenCalledTimes(1);
    },
  );

  it.each([
    ["completion", "gameCompletionPending"], ["approval", "gameChallengeUnavailable"],
    ["reroll", "gameRerollPending"], ["reaction", "gameReactionPending"],
  ] as const)("rejects an outstanding %s", async (key, code) => {
    io[key].mockResolvedValue(true);
    await expect(acceptDifficultyChallenge(rollId)).rejects.toMatchObject({ code });
    expect(io.execute).toHaveBeenCalledTimes(1);
  });

  it("cannot add the stake to an already reported roll", async () => {
    io.execute.mockResolvedValue({ rows: [] });
    expect(await acceptDifficultyChallengeAction(rollId)).toEqual({ error: getDictionary("en").core.errors.gameChallengeUnavailable });
    expect(io.refresh).not.toHaveBeenCalled();
  });
});
