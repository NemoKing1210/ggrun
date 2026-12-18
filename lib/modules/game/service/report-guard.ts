import { db } from "@/lib/infrastructure/db";
import { getPendingCompletionForRoll, getPendingRerollForRoll, lockOpenRoll } from "@/lib/modules/catalog/repository";
import { hasPendingDecision } from "@/lib/modules/iee/decisions";

import { GameLoopError } from "./errors";

type Tx = Parameters<Parameters<typeof db.transaction>[0]>[0];

/** Recheck after the roll row is locked. Only the decision being settled may still be pending. */
export async function assertReportAvailable(
  seasonPlayerId: string,
  rollId: string,
  tx: Tx | typeof db = db,
  own: { completionRequestId?: string; answeringReaction?: boolean } = {},
) {
  if (!own.answeringReaction && await hasPendingDecision(seasonPlayerId, "reaction_window", tx)) {
    throw new GameLoopError("gameReactionPending");
  }
  // An approved replacement is optional until used. The player can still finish the game.
  if (await getPendingRerollForRoll(rollId, tx)) throw new GameLoopError("gameRerollPending");
  const pending = await getPendingCompletionForRoll(rollId, tx);
  if (own.completionRequestId && pending?.id !== own.completionRequestId) throw new GameLoopError("gameCompletionRequestNotFound");
  if (pending && !own.completionRequestId) throw new GameLoopError("gameCompletionPending");
}

/** Requests and reaction windows leave the roll open, so they need an explicit row lock. */
export async function lockForReport(tx: Tx, seasonPlayerId: string, rollId: string, completionRequestId?: string, maxDifficulty?: boolean) {
  if (!(await lockOpenRoll(tx, seasonPlayerId, rollId, maxDifficulty))) throw new GameLoopError("gameRollAlreadyResolved");
  await assertReportAvailable(seasonPlayerId, rollId, tx, { completionRequestId });
}
