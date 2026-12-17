import { and, asc, eq } from "drizzle-orm";

import { gameRolls, gamesCatalog, moves, playerEvents, type Season, type SeasonPlayer } from "@/db/schema";
import { db } from "@/lib/infrastructure/db";
import { parseSeasonConfig } from "@/lib/modules/game/service/helpers";
import { getExpeditionSites } from "@/lib/modules/game/service/expedition";
import { getMilestoneProgress } from "@/lib/modules/season/repository/milestones";
import { getLighthouseProgress } from "@/lib/modules/season/service/lighthouse";
import { getPersonalSeasonRecord } from "./season-moments";

type Participation = {
  sp: Pick<SeasonPlayer, "id" | "playerId" | "status" | "finishedAt" | "position">;
  season: Pick<Season, "id" | "slug" | "title" | "status" | "config">;
};

/** The profile already has the newest participation first. Only read details for the selected run. */
export async function getSeasonMemory(
  participations: readonly Participation[],
  run?: string | string[],
  viewerId?: string,
) {
  const eligible = participations.filter(({ season, sp }) =>
    season.status !== "draft" &&
    (season.status === "finished" || season.status === "archived" || sp.status === "finished"),
  );
  const selected = eligible.find(({ season }) => season.slug === run) ?? eligible[0];
  if (!selected) return null;

  const { sp, season } = selected;
  const config = parseSeasonConfig(season.config);
  const owner = sp.playerId === viewerId;
  const [steps, record, milestones, lighthouse, sites, challenges] = await Promise.all([
    db.select({ from: moves.fromPosition, to: moves.toPosition })
      .from(moves)
      .where(eq(moves.seasonPlayerId, sp.id))
      .orderBy(asc(moves.createdAt), asc(moves.id)),
    // Guests only need the list of passes. Never load a runner's recovery history for a spectator.
    owner ? getPersonalSeasonRecord(sp.id, config.board.loop) :
      db.select({ title: gamesCatalog.title, coverUrl: gamesCatalog.coverUrl })
        .from(gameRolls)
        .leftJoin(gamesCatalog, eq(gamesCatalog.id, gameRolls.gameId))
        .where(and(eq(gameRolls.seasonPlayerId, sp.id), eq(gameRolls.status, "passed")))
        .orderBy(asc(gameRolls.resolvedAt), asc(gameRolls.id))
        .then((games) => ({ games, moments: undefined })),
    owner ? getMilestoneProgress(config, sp.id) : undefined,
    getLighthouseProgress(season.id, config, owner ? sp.id : undefined),
    getExpeditionSites({ id: season.id, status: season.status, startedAt: null }, config, owner ? sp : undefined, "memory"),
    owner ? db.select({
      title: playerEvents.title,
      status: playerEvents.status,
      dueAt: playerEvents.dueAt,
    }).from(playerEvents)
      .where(eq(playerEvents.seasonPlayerId, sp.id))
      .orderBy(asc(playerEvents.assignedAt), asc(playerEvents.id)) : [],
  ]);
  const now = new Date();
  const achievements = sites.filter((site) => site.state === "completed" || site.myStatus === "approved")
    .map(({ kind, position, state, myStatus }) => ({ kind, position, completed: state === "completed", contributed: myStatus === "approved" }));
  return {
    runs: eligible.map(({ season }) => ({ slug: season.slug, title: season.title })),
    slug: season.slug,
    title: season.title,
    position: sp.position,
    // A season can end early, and staff can close a participation without a finish move.
    finishedAt: sp.status === "finished" ? sp.finishedAt : null,
    steps,
    ...record,
    milestones,
    lighthouse,
    ...(achievements.length > 0 && { achievements }),
    completedChallenges: challenges.filter((row) => row.status === "approved").map((row) => row.title),
    showReviewLink: config.iee.enabled && season.status === "active" && challenges.some((row) =>
      row.status === "submitted" || (row.status === "assigned" && (!row.dueAt || row.dueAt >= now))),
  };
}

export type SeasonMemory = NonNullable<Awaited<ReturnType<typeof getSeasonMemory>>>;
