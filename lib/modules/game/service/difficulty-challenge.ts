import { and, eq, isNotNull, isNull, notExists } from "drizzle-orm";
import { z } from "zod";

import { completionRequests, gameRolls, seasonPlayers, seasons } from "@/db/schema";
import { difficultyChallengeEnabled } from "@/lib/engine/board/difficulty-challenge";
import { getCurrentUser } from "@/lib/infrastructure/auth/session";
import { db } from "@/lib/infrastructure/db";
import { getApprovedRerollForRoll } from "@/lib/modules/catalog/repository";
import { isBotUsername } from "@/lib/shared/utils/bots";
import { GameLoopError } from "./errors";
import { parseSeasonConfig } from "./helpers";
import { assertReportAvailable } from "./report-guard";

/** The commitment belongs to the roll. A pending verdict or visible dice close the offer. */
export async function acceptDifficultyChallenge(rollId: string): Promise<void> {
  const actor = await getCurrentUser();
  if (!actor) throw new GameLoopError("gameLoginRequired");
  if (isBotUsername(actor.username) || !z.uuid().safeParse(rollId).success) throw new GameLoopError("gameNotAllowed");
  await db.transaction(async (tx) => {
    const [row] = await tx.select({ playerId: seasonPlayers.id, config: seasons.config })
      .from(gameRolls)
      .innerJoin(seasonPlayers, eq(seasonPlayers.id, gameRolls.seasonPlayerId))
      .innerJoin(seasons, eq(seasons.id, seasonPlayers.seasonId))
      .where(and(
        eq(gameRolls.id, rollId), isNotNull(gameRolls.gameId), eq(gameRolls.status, "rolled"),
        isNull(gameRolls.resolvedAt), isNull(gameRolls.maxDifficultyAcceptedAt),
        eq(seasonPlayers.playerId, actor.id), eq(seasonPlayers.status, "active"), eq(seasons.status, "active"),
      )).for("update", { of: gameRolls });
    if (!row || !difficultyChallengeEnabled(parseSeasonConfig(row.config))) throw new GameLoopError("gameChallengeUnavailable");
    await assertReportAvailable(row.playerId, rollId, tx);
    if (await getApprovedRerollForRoll(rollId, tx)) throw new GameLoopError("gameChallengeUnavailable");
    // A previous rejected completion is still evidence that the game was reported.
    const [saved] = await tx.update(gameRolls).set({ maxDifficultyAcceptedAt: new Date() })
      .where(and(eq(gameRolls.id, rollId), notExists(tx.select({ id: completionRequests.id })
        .from(completionRequests).where(eq(completionRequests.gameRollId, rollId)))))
      .returning({ id: gameRolls.id });
    if (!saved) throw new GameLoopError("gameChallengeUnavailable");
  });
}
