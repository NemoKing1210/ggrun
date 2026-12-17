import { and, asc, eq, inArray, isNotNull } from "drizzle-orm";

import { gameRolls, gamesCatalog, moves } from "@/db/schema";
import { db } from "@/lib/infrastructure/db";

/** Resolution order matters when a postponed game is played later. A replacement is neither a pass nor a drop. */
export function getSeasonResults(seasonPlayerId: string) {
  return db.select({
    title: gamesCatalog.title,
    coverUrl: gamesCatalog.coverUrl,
    status: gameRolls.status,
    from: moves.fromPosition,
    to: moves.toPosition,
  }).from(gameRolls)
    .leftJoin(gamesCatalog, eq(gamesCatalog.id, gameRolls.gameId))
    .leftJoin(moves, and(eq(moves.seasonPlayerId, gameRolls.seasonPlayerId), eq(moves.gameRollId, gameRolls.id)))
    .where(and(
      eq(gameRolls.seasonPlayerId, seasonPlayerId),
      inArray(gameRolls.status, ["passed", "dropped"]),
      isNotNull(gameRolls.resolvedAt),
    ))
    .orderBy(asc(gameRolls.resolvedAt), asc(gameRolls.id));
}
