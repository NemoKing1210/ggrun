"use server";

import { revalidatePath } from "next/cache";

import { GameLoopError } from "@/lib/modules/game/service/errors";
import { chooseMilestone } from "@/lib/modules/game/service/milestone-offers";
import { makeToError, type ActionState } from "@/lib/use-cases/shared/action-error";

const toError = makeToError(GameLoopError);

export async function chooseMilestoneAction(_prev: ActionState, formData: FormData): Promise<ActionState> {
  try {
    const ids = formData.getAll("milestoneId");
    const keys = formData.getAll("eventKey");
    const skips = formData.getAll("skip");
    if (ids.length !== 1 || typeof ids[0] !== "string" || !ids[0]) throw new GameLoopError("ieeDecisionNotFound");
    let eventKey: string | null;
    if (skips.length === 1 && skips[0] === "1" && !keys.length) eventKey = null;
    else if (!skips.length && keys.length === 1 && typeof keys[0] === "string" && keys[0].trim()) eventKey = keys[0];
    else throw new GameLoopError("ieeDecisionChoiceInvalid");
    await chooseMilestone(ids[0], eventKey);
    revalidatePath("/dashboard");
    revalidatePath("/feed");
    return { ok: eventKey === null ? "skipped" : "assigned" };
  } catch (e) {
    return toError(e, "iee.milestone.choose");
  }
}
