import { and, asc, eq, isNotNull, isNull } from "drizzle-orm";

import { playerEvents, tacticalStops } from "@/db/schema";
import type { RollOutcome, SeasonConfig } from "@/lib/engine";
import { canStopAt, tacticalStopsEnabled } from "@/lib/engine/board/tactical-stops";
import { db } from "@/lib/infrastructure/db";
import { GameLoopError } from "./errors";

export type StopPlan = { playerEventId: string; target: number };

/** Approved challenges are the grants. Only a committed move can spend one. */
export function availableStops(seasonPlayerId: string) {
  return db.select({ playerEventId: playerEvents.id })
    .from(playerEvents)
    .leftJoin(tacticalStops, and(eq(tacticalStops.playerEventId, playerEvents.id), isNotNull(tacticalStops.moveId)))
    .where(and(eq(playerEvents.seasonPlayerId, seasonPlayerId), eq(playerEvents.status, "approved"), isNull(tacticalStops.id)))
    .orderBy(asc(playerEvents.resolvedAt), asc(playerEvents.id));
}

export async function planStop(
  config: SeasonConfig,
  player: { id: string; position: number },
  outcome: RollOutcome,
  target: number,
): Promise<StopPlan> {
  if (!tacticalStopsEnabled(config) || outcome !== "passed" || !canStopAt(target, player.position, config.board.size - 1)) {
    throw new GameLoopError("gameStopInvalid");
  }
  const [credit] = await availableStops(player.id);
  if (!credit) throw new GameLoopError("gameStopUnavailable");
  return { playerEventId: credit.playerEventId, target };
}

export async function requestedStop(requestId: string, seasonPlayerId: string): Promise<StopPlan | undefined> {
  const [plan] = await db.select({ playerEventId: tacticalStops.playerEventId, target: tacticalStops.target })
    .from(tacticalStops)
    .innerJoin(playerEvents, eq(playerEvents.id, tacticalStops.playerEventId))
    .where(and(eq(tacticalStops.completionRequestId, requestId), eq(playerEvents.seasonPlayerId, seasonPlayerId),
      eq(playerEvents.status, "approved"), isNull(tacticalStops.moveId)))
    .limit(1);
  return plan;
}

/** Keep private requests separate from receipts so a rejection never burns a grant. */
export async function commitStop(
  tx: Parameters<Parameters<typeof db.transaction>[0]>[0],
  plan: StopPlan,
  moveId: string,
) {
  const [receipt] = await tx.insert(tacticalStops)
    .values({ playerEventId: plan.playerEventId, target: plan.target, moveId })
    .onConflictDoNothing()
    .returning({ id: tacticalStops.id });
  if (!receipt) throw new GameLoopError("gameStopUnavailable");
}
