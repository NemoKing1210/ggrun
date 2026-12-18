"use server";

import { revalidatePath } from "next/cache";
import { getLocale, getT } from "@/lib/i18n/server";
import { makeToError } from "@/lib/use-cases/shared/action-error";
import { GameLoopError } from "../service/errors";
import { spinEventWheel } from "../service/event-wheel";

const toError = makeToError(GameLoopError);

export async function spinEventWheelAction(token: string): Promise<
  { ok: true; key: string; id: string } | { ok: false; error: string }
> {
  try {
    if (typeof token !== "string" || !/^[0-9a-f]{64}$/.test(token)) throw new GameLoopError("ieeDecisionNotFound");
    const result = await spinEventWheel(token, await getLocale(), Math.random);
    revalidatePath("/dashboard");
    revalidatePath("/feed");
    return { ok: true, ...result };
  } catch (e) {
    const { error } = await toError(e, "game.eventWheel.spin");
    return { ok: false, error: error ?? (await getT()).t.core.errors.formUnknown };
  }
}
