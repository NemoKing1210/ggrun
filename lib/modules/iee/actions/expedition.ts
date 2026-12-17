"use server";

import { revalidatePath } from "next/cache";
import { GameLoopError } from "@/lib/modules/game/service/errors";
import { joinExpedition } from "@/lib/modules/game/service/expedition";
import { makeToError, type ActionState } from "@/lib/use-cases/shared/action-error";

const toError = makeToError(GameLoopError);

export async function joinExpeditionAction(_previous: ActionState, data: FormData): Promise<ActionState> {
  try {
    const [token, extra] = data.getAll("token");
    if (extra !== undefined || typeof token !== "string" || !/^[0-9a-f]{64}$/.test(token)) {
      throw new GameLoopError("ieeExpeditionChanged");
    }
    await joinExpedition(token);
    revalidatePath("/dashboard");
    revalidatePath("/board");
    revalidatePath("/feed");
    return { ok: "assigned" };
  } catch (e) {
    return toError(e, "iee.expedition.join");
  }
}
