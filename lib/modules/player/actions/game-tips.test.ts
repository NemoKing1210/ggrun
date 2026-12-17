import { beforeEach, describe, expect, it, vi } from "vitest";
import { getDictionary } from "@/lib/i18n/dictionaries";
import { GAME_TIP_LIMIT } from "@/lib/shared/constants/game-tips";
import { gameTipAction } from "./game-tips";

const io = vi.hoisted(() => ({
  session: vi.fn(),
  write: vi.fn(),
  refresh: vi.fn(),
}));
vi.mock("@/lib/infrastructure/auth/session", () => ({ getCurrentUser: io.session }));
vi.mock("../repository/game-tips", () => ({ writeGameTip: io.write }));
vi.mock("next/cache", () => ({ revalidatePath: io.refresh }));
vi.mock("@/lib/i18n/server", () => ({ getT: async () => ({ locale: "en", t: getDictionary("en") }) }));

const errors = getDictionary("en").core.errors;
const rollId = "312cfe00-b900-47a1-b531-6ba409846dab";
const owner = { id: "owner", username: "ada" };

function form() {
  const data = new FormData();
  data.set("rollId", rollId);
  data.set("intent", "share");
  data.set("tip", "  Look under the bridge.  ");
  return data;
}

describe("game tips through the player action and service", () => {
  beforeEach(() => {
    io.session.mockReset().mockResolvedValue(owner);
    io.write.mockReset().mockResolvedValue(true);
    io.refresh.mockReset();
  });

  it("uses only the signed-in owner and explicit tip, never the review or proof", async () => {
    const data = form();
    data.set("userId", "other");
    data.set("username", "other");
    data.set("comment", "My personal review");
    data.set("proof", "Private proof");
    expect(await gameTipAction({}, data)).toEqual({ ok: "share" });
    expect(io.write).toHaveBeenCalledExactlyOnceWith(owner.id, rollId, "Look under the bridge.");
    expect(io.refresh.mock.calls).toEqual([["/dashboard"], ["/players/ada/games"]]);
  });

  it("withdraws only on explicit removal, even when there is no replacement text", async () => {
    const data = form();
    data.set("intent", "remove");
    data.delete("tip");
    expect(await gameTipAction({}, data)).toEqual({ ok: "remove" });
    expect(io.write).toHaveBeenCalledExactlyOnceWith(owner.id, rollId, null);
    expect(io.refresh.mock.calls).toEqual([["/dashboard"], ["/players/ada/games"]]);
  });

  it.each(["rollId", "intent", "tip"])("rejects a missing or ambiguous %s before touching the tip", async (field) => {
    const data = form();
    data.append(field, field === "intent" ? "remove" : "another value");
    expect(await gameTipAction({}, data)).toMatchObject({ error: errors.gameTipInvalid });
    data.delete(field);
    expect(await gameTipAction({}, data)).toMatchObject({ error: errors.gameTipInvalid });
    expect(io.write).not.toHaveBeenCalled();
    expect(io.refresh).not.toHaveBeenCalled();
  });

  it("does not interpret other actions or a file upload as consent to share", async () => {
    const data = form();
    data.set("intent", "save");
    expect(await gameTipAction({}, data)).toMatchObject({ error: errors.gameTipInvalid });
    data.set("intent", "share");
    data.set("tip", new Blob(["hello"]));
    expect(await gameTipAction({}, data)).toMatchObject({ error: errors.gameTipInvalid });
    expect(io.write).not.toHaveBeenCalled();
  });

  it("checks the length after trimming, and rejects blank or invalid text without withdrawing a tip", async () => {
    const data = form();
    const full = "a".repeat(GAME_TIP_LIMIT);
    for (const invalid of ["", "  \n", full + "!", "Go\0west"]) {
      data.set("tip", invalid);
      expect(await gameTipAction({}, data)).toMatchObject({ error: errors.gameTipInvalid });
    }
    expect(io.write).not.toHaveBeenCalled();
    data.set("tip", "  " + full + "\n");
    expect(await gameTipAction({}, data)).toEqual({ ok: "share" });
    expect(io.write).toHaveBeenCalledExactlyOnceWith(owner.id, rollId, full);
  });

  it.each(["share", "remove"])("requires an authenticated human and an accessible roll to %s", async (intent) => {
    const data = form();
    data.set("intent", intent);
    // Blocked or revoked sessions resolve to null at the authentication boundary.
    io.session.mockResolvedValueOnce(null).mockResolvedValueOnce({ ...owner, username: "bot_1234abcd_3" });
    expect(await gameTipAction({}, data)).toMatchObject({ error: errors.gameLoginRequired });
    expect(await gameTipAction({}, data)).toMatchObject({ error: errors.gameTipUnavailable });
    data.set("rollId", "bad-id");
    expect(await gameTipAction({}, data)).toMatchObject({ error: errors.gameTipUnavailable });
    expect(io.write).not.toHaveBeenCalled();
    io.write.mockResolvedValueOnce(false);
    data.set("rollId", rollId);
    expect(await gameTipAction({}, data)).toMatchObject({ error: errors.gameTipUnavailable });
    expect(io.write).toHaveBeenCalledOnce();
    expect(io.refresh).not.toHaveBeenCalled();
  });
});
