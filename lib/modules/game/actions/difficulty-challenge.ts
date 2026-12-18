"use server";

import { revalidatePath } from "next/cache";

import { getT } from "@/lib/i18n/server";
import { makeToError } from "@/lib/use-cases/shared/action-error";
import { acceptDifficultyChallenge } from "../service/difficulty-challenge";
import { GameLoopError } from "../service/errors";

const toError = makeToError(GameLoopError);

export async function acceptDifficultyChallengeAction(rollId: string): Promise<{ ok: true } | { error: string }> {
  try {
    await acceptDifficultyChallenge(rollId);
    revalidatePath("/dashboard");
    revalidatePath("/board");
    return { ok: true };
  } catch (e) {
    const result = await toError(e, "game.challenge.accept");
    return { error: result.error ?? (await getT()).t.core.errors.gameChallengeUnavailable };
  }
}
