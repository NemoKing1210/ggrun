"use server";

import { revalidatePath } from "next/cache";

import { GameLoopError } from "@/lib/modules/game/service/errors";
import { makeToError, type ActionState } from "@/lib/use-cases/shared/action-error";
import { setGameTip } from "../service/game-tips";

const toError = makeToError(GameLoopError);

export async function gameTipAction(_prev: ActionState, data: FormData): Promise<ActionState> {
  try {
    const [id, extraId] = data.getAll("rollId");
    const [intent, extraIntent] = data.getAll("intent");
    const [text, extraText] = data.getAll("tip");
    if (typeof id !== "string" || extraId !== undefined || extraIntent !== undefined || extraText !== undefined ||
        (intent !== "share" && intent !== "remove") || (intent === "share" && typeof text !== "string")) {
      throw new GameLoopError("gameTipInvalid");
    }
    const owner = await setGameTip(id, intent === "share" ? String(text) : null);
    revalidatePath("/dashboard");
    revalidatePath(`/players/${owner}/games`);
    return { ok: intent };
  } catch (error) {
    return toError(error, "player.gameTip");
  }
}
