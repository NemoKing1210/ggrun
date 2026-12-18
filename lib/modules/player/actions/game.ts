"use server";

import { revalidatePath } from "next/cache";

import type { BoardJourney, RollOutcome, WheelOutcome } from "@/lib/engine";
import {
  GameLoopError,
  resolveGameRoll,
  rollNewGame,
} from "@/lib/modules/game";
import { getCurrentUser } from "@/lib/infrastructure/auth/session";
import { getT } from "@/lib/i18n/server";
import { errorText } from "@/lib/i18n/errors";
import { log } from "@/lib/infrastructure/logger";
import {
  makeToError,
  type ActionState,
} from "@/lib/use-cases/shared/action-error";

export type PlayerActionState = ActionState & {
  journey?: BoardJourney;
  /**
   * What the landing cell's wheel produced, already decided and persisted by
   * the server. The client animates onto this result — it never picks one.
   */
  wheel?: WheelOutcome;
  /**
   * The turn paused for the player's reaction (wave B, spec §7.4): the faces
   * the window shows. Nothing moved yet.
   */
  reactionFaces?: number[];
  /**
   * The roll opened a choice of games instead (wave C, IEE spec §7.12): how
   * many it offers. No roll yet — the player takes one on the dashboard.
   */
  choosing?: number;
};

const toError = makeToError(GameLoopError);

const outcomes: readonly RollOutcome[] = ["passed", "dropped", "rerolled"];

function requireString(formData: FormData, key: string): string | null {
  const value = formData.get(key);
  return typeof value === "string" && value.length > 0 ? value : null;
}

function optionalString(formData: FormData, key: string): string | undefined {
  const v = formData.get(key);
  return typeof v === "string" ? v : undefined;
}

export async function rollAction(
  _prev: PlayerActionState,
  formData: FormData,
): Promise<PlayerActionState> {
  const actor = await getCurrentUser();
  const { t } = await getT();
  const seasonPlayerId = requireString(formData, "seasonPlayerId");
  if (!seasonPlayerId) {
    return { error: errorText(t.core.errors, "gameParticipantNotFound") };
  }
  let choosing: number | undefined;
  try {
    const rolled = await rollNewGame(seasonPlayerId);
    choosing = rolled.choice?.offered;
    log.info("game.roll", {
      actorId: actor?.id ?? null,
      seasonPlayerId,
      rollId: rolled.rollId,
      choice: rolled.choice?.decisionId ?? null,
    });
  } catch (e) {
    return await toError(e, "game.roll", {
      actorId: actor?.id ?? null,
      seasonPlayerId,
    });
  }
  revalidatePath("/dashboard");
  return choosing === undefined ? {} : { choosing };
}

export async function resolveAction(
  _prev: PlayerActionState,
  formData: FormData,
): Promise<PlayerActionState> {
  const actor = await getCurrentUser();
  const { t } = await getT();
  const seasonPlayerId = requireString(formData, "seasonPlayerId");
  if (!seasonPlayerId) {
    return { error: errorText(t.core.errors, "gameParticipantNotFound") };
  }

  const rollId = requireString(formData, "rollId");
  if (!rollId) return { error: errorText(t.core.errors, "gameRollNotFound") };

  const outcome = requireString(formData, "outcome");
  if (!outcome || !outcomes.includes(outcome as RollOutcome)) {
    return { error: errorText(t.core.errors, "formUnknown") };
  }

  const reason = optionalString(formData, "reason");
  const comment = optionalString(formData, "comment");
  const ratingRaw = optionalString(formData, "rating");
  const rating = ratingRaw !== undefined && ratingRaw !== "" ? Number(ratingRaw) : undefined;
  const confirmation = formData.getAll("difficultyConfirmed");
  if (confirmation.length && (confirmation.length !== 1 || confirmation[0] !== "1" || outcome !== "passed")) {
    return { error: errorText(t.core.errors, "gameChallengeConfirm") };
  }
  const technical = formData.getAll("technical");
  if (technical.length && (technical.length !== 1 || technical[0] !== "1" || outcome !== "rerolled")) {
    return { error: errorText(t.core.errors, "formUnknown") };
  }
  const stop = formData.getAll("stopAt");
  const bypass = formData.getAll("bypass");
  if (bypass.length && (bypass.length !== 1 || typeof bypass[0] !== "string" || stop.length || outcome !== "passed")) {
    return { error: errorText(t.core.errors, "gameBypassInvalid") };
  }
  if (stop.length > 1 || (stop.length === 1 && (typeof stop[0] !== "string" || !/^\d+$/.test(stop[0])))) {
    return { error: errorText(t.core.errors, "gameStopInvalid") };
  }

  let wheel: WheelOutcome | undefined;
  let journey: BoardJourney | undefined;
  let reactionFaces: number[] | undefined;
  try {
    const resolved = await resolveGameRoll({
      rollId,
      outcome: outcome as RollOutcome,
      reason: reason ?? comment,
      comment,
      rating,
      ...(technical.length ? { technical: true } : {}),
      ...(confirmation.length ? { difficultyConfirmed: true } : {}),
      ...(stop.length ? { stopAt: Number(stop[0]) } : {}),
      ...(typeof bypass[0] === "string" ? { bypass: bypass[0] } : {}),
    });
    wheel = resolved.wheel;
    journey = resolved.journey;
    reactionFaces = resolved.reaction?.faces;
    log.info("game.resolve", {
      actorId: actor?.id ?? null,
      seasonPlayerId,
      rollId,
      outcome,
    });
  } catch (e) {
    return await toError(e, "game.resolve", {
      actorId: actor?.id ?? null,
      seasonPlayerId,
      rollId,
      outcome,
    });
  }
  revalidatePath("/dashboard");
  revalidatePath("/board");
  return {
    ...(journey ? { journey } : {}),
    ...(wheel === undefined ? {} : { wheel }),
    ...(reactionFaces === undefined ? {} : { reactionFaces }),
  };
}
