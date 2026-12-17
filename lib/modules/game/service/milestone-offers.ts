import { and, asc, eq, inArray, isNull } from "drizzle-orm";

import { playerMilestones, seasonPlayers, seasons, type EventTemplate } from "@/db/schema";
import { milestonePositions, routeChapters, type RouteChapter } from "@/lib/engine/board/milestones";
import { challengeTrack, milestonePair } from "@/lib/engine/board/milestone-pair";
import { parseEventReward, type EventReward } from "@/lib/engine/iee/events";
import type { ChallengeTrack, SeasonConfig } from "@/lib/engine/types";
import { getCurrentUser } from "@/lib/infrastructure/auth/session";
import { db } from "@/lib/infrastructure/db";
import { logEvent } from "@/lib/infrastructure/events";
import { assignEvent, getAssignedEventKeys, getEventTemplatesByKeys } from "@/lib/modules/iee/repository/events";

import { GameLoopError } from "./errors";
import { parseSeasonConfig } from "./helpers";

type Db = typeof db | Parameters<Parameters<typeof db.transaction>[0]>[0];

export type MilestoneOffer = {
  id: string;
  position: number;
  chapter?: RouteChapter;
  options: Array<Pick<EventTemplate, "key" | "title" | "descriptionMd" | "requiresProof" | "defaultDeadlineHours"> & {
    reward: EventReward;
    track?: ChallengeTrack;
  }>;
};

/** Reached milestones stay earned after a retreat. Offer only the earliest unanswered one. */
async function nextMilestone(tx: Db, playerId: string, config: SeasonConfig) {
  const positions = milestonePositions(config);
  if (!positions.length) return null;
  const [row] = await tx.select().from(playerMilestones).where(and(
    eq(playerMilestones.seasonPlayerId, playerId),
    inArray(playerMilestones.position, positions),
    isNull(playerMilestones.resolvedAt),
  )).orderBy(asc(playerMilestones.position)).limit(1);
  return row ?? null;
}

/** Preserve the host's order even if the database returns templates in a different order. */
async function optionsFor(tx: Db, playerId: string, config: SeasonConfig, preferred?: ChallengeTrack): Promise<EventTemplate[]> {
  if (!config.iee.events.length) return [];
  const assigned = new Set(await getAssignedEventKeys(playerId, tx));
  const keys = [...new Set(config.iee.events)].filter((key) => !assigned.has(key));
  const active = await getEventTemplatesByKeys(keys, tx);
  const byKey = new Map(active.map((template) => [template.key, template]));
  return milestonePair(keys.flatMap((key) => byKey.get(key) ?? []), config.iee.challengeTracks, preferred);
}

async function checkpointOffer(tx: Db, playerId: string, config: SeasonConfig, position: number) {
  const chapter = routeChapters(config).find((c) => c.position === position);
  const templates = await optionsFor(tx, playerId, config, chapter?.track);
  return { chapter, templates };
}

export async function getMilestoneOffer(seasonPlayerId: string, config: SeasonConfig): Promise<MilestoneOffer | null> {
  const row = await nextMilestone(db, seasonPlayerId, config);
  if (!row) return null;
  const { chapter, templates } = await checkpointOffer(db, seasonPlayerId, config, row.position);
  return {
    id: row.id,
    position: row.position,
    ...(chapter && { chapter }),
    options: templates.map(({ key, title, descriptionMd, reward, requiresProof, defaultDeadlineHours }) => ({
      key, title, descriptionMd, reward: parseEventReward(reward), requiresProof, defaultDeadlineHours,
      track: challengeTrack(config.iee.challengeTracks, key),
    })),
  };
}

/** A null selection explicitly skips this milestone without consuming a template. */
export async function chooseMilestone(milestoneId: string, eventKey: string | null): Promise<void> {
  const actor = await getCurrentUser();
  if (!actor) throw new GameLoopError("gameLoginRequired");
  const afterCommit: Array<() => Promise<void>> = [];
  await db.transaction(async (tx) => {
    // Keep the active season and its rules stable, then serialize with the player's other draws.
    const [season] = await tx.select({ id: seasons.id, config: seasons.config }).from(seasons)
      .where(eq(seasons.status, "active")).for("share");
    if (!season) throw new GameLoopError("gameSeasonNotActive");
    const [player] = await tx.select({ id: seasonPlayers.id, status: seasonPlayers.status }).from(seasonPlayers)
      .where(and(eq(seasonPlayers.seasonId, season.id), eq(seasonPlayers.playerId, actor.id))).for("update");
    if (!player) throw new GameLoopError("gameNotAllowed");
    if (player.status !== "active" && player.status !== "finished") throw new GameLoopError("gamePlayerNotActive");

    // The submitted id can only confirm the current offer, never locate another player's milestone.
    const config = parseSeasonConfig(season.config);
    const row = await nextMilestone(tx, player.id, config);
    if (!row || row.id !== milestoneId) throw new GameLoopError("ieeDecisionNotFound");
    const template = eventKey === null ? null
      : (await checkpointOffer(tx, player.id, config, row.position)).templates.find((option) => option.key === eventKey);
    if (template === undefined) throw new GameLoopError("ieeDecisionChoiceInvalid");

    const [claimed] = await tx.update(playerMilestones)
      .set({ resolvedAt: new Date(), selectedKey: eventKey })
      .where(and(eq(playerMilestones.id, row.id), isNull(playerMilestones.resolvedAt)))
      .returning({ id: playerMilestones.id });
    if (!claimed) throw new GameLoopError("ieeDecisionSettled");
    if (!template) return;

    const owner = { seasonId: season.id, seasonPlayerId: player.id };
    const assignment = await assignEvent({ ...owner, template, source: "milestone", sourceMoveId: row.moveId }, tx);
    if (!assignment) throw new GameLoopError("ieeDecisionChoiceInvalid");
    await logEvent({
      ...owner,
      eventType: "event_assigned",
      payload: { eventKey: assignment.eventKey, title: assignment.title, playerEventId: assignment.id },
    }, { tx, afterCommit });
  });
  for (const announce of afterCommit) await announce();
}
