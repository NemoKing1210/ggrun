import { and, eq } from "drizzle-orm";

import { playerEvents, playerMilestones } from "@/db/schema";
import { milestonePositions, routeChapters, type RouteChapter } from "@/lib/engine/board/milestones";
import type { SeasonConfig } from "@/lib/engine/types";
import { db } from "@/lib/infrastructure/db";

export type ChapterProgress = RouteChapter & { challengeId?: string; stamped?: boolean };
export type RouteMilestones = { positions: number[]; reached: number[]; chapters?: ChapterProgress[] };

/** The same move can unlock several offers. Pair the selection with the exact assignment. */
async function chapterResults(participantId: string) {
  return db.select({
    position: playerMilestones.position, id: playerEvents.id, status: playerEvents.status,
  }).from(playerMilestones).leftJoin(playerEvents, and(
    eq(playerEvents.seasonPlayerId, playerMilestones.seasonPlayerId),
    eq(playerEvents.source, "milestone"),
    eq(playerEvents.sourceMoveId, playerMilestones.moveId),
    eq(playerEvents.eventKey, playerMilestones.selectedKey),
  )).where(eq(playerMilestones.seasonPlayerId, participantId));
}

/** A spectator receives the route alone. No challenge proof or review text goes to the map. */
export async function getMilestoneProgress(config: SeasonConfig, participantId?: string): Promise<RouteMilestones | undefined> {
  const positions = milestonePositions(config);
  if (!positions.length) return undefined;
  const chapters = routeChapters(config);
  if (chapters.length) {
    const rows = participantId ? await chapterResults(participantId) : [];
    const byPosition = new Map(rows.map((row) => [row.position, row]));
    return {
      positions,
      reached: positions.filter((position) => byPosition.has(position)),
      chapters: chapters.map((chapter) => {
        const row = byPosition.get(chapter.position);
        return row?.id ? { ...chapter, challengeId: row.id, stamped: row.status === "approved" } : chapter;
      }),
    };
  }
  const rows = participantId
    ? await db.select({ position: playerMilestones.position }).from(playerMilestones)
        .where(eq(playerMilestones.seasonPlayerId, participantId))
    : [];
  const reached = positions.filter((position) => rows.some((row) => row.position === position));
  return { positions, reached };
}
