import { and, desc, eq, inArray } from "drizzle-orm";

import { eventLog, playerEvents, seasonPlayers, seasons, users } from "@/db/schema";
import type { SeasonConfig } from "@/lib/engine/types";
import { db } from "@/lib/infrastructure/db";
import { isBotUsername } from "@/lib/shared/utils/bots";

type Tx = Parameters<Parameters<typeof db.transaction>[0]>[0];

export type LighthouseProgress = {
  contributors: number;
  target: number;
  contributed: boolean;
  lit: boolean;
};

function targetFor(starters: number): number {
  return Math.max(1, Math.ceil(starters * 3 / 5));
}

/** Freeze the target with the launch event. No names or participant IDs enter the feed. */
export async function lighthouseSnapshot(tx: Tx, seasonId: string, config: SeasonConfig) {
  if (!config.iee.enabled || !config.iee.lighthouse) return {};
  const roster = await tx.select({ username: users.username }).from(seasonPlayers)
    .innerJoin(users, eq(users.id, seasonPlayers.playerId))
    .where(eq(seasonPlayers.seasonId, seasonId));
  // The season roster has a unique (season_id, player_id) constraint.
  return { lighthouseTarget: targetFor(roster.filter((player) => !isBotUsername(player.username)).length) };
}

function savedTarget(payload: unknown): number | undefined {
  if (!payload || typeof payload !== "object" || !("lighthouseTarget" in payload)) return undefined;
  const value = payload.lighthouseTarget;
  return typeof value === "number" && Number.isSafeInteger(value) && value > 0 ? value : undefined;
}

/** The optional viewer ID is a season participant ID. Public views get aggregate counts only. */
export async function getLighthouseProgress(
  seasonId: string,
  config: SeasonConfig,
  viewerId?: string,
): Promise<LighthouseProgress | undefined> {
  if (!config.iee.enabled || !config.iee.lighthouse) return undefined;
  const [[launch], roster] = await Promise.all([
    db.select({ payload: eventLog.payload }).from(eventLog)
      .where(and(eq(eventLog.seasonId, seasonId), inArray(eventLog.eventType, ["season_started", "season_reset"])))
      .orderBy(desc(eventLog.createdAt)).limit(1),
    // The left join retains starters without a submission. Distinct collapses repeated approvals.
    db.selectDistinct({
      id: seasonPlayers.id,
      username: users.username,
      joinedAt: seasonPlayers.joinedAt,
      startedAt: seasons.startedAt,
      status: playerEvents.status,
    }).from(seasonPlayers)
      .innerJoin(users, eq(users.id, seasonPlayers.playerId))
      .innerJoin(seasons, eq(seasons.id, seasonPlayers.seasonId))
      .leftJoin(playerEvents, and(
        eq(playerEvents.seasonPlayerId, seasonPlayers.id),
        eq(playerEvents.seasonId, seasonId),
        eq(playerEvents.status, "approved"),
      ))
      .where(eq(seasonPlayers.seasonId, seasonId)),
  ]);
  const humans = roster.filter((player) => !isBotUsername(player.username));
  // Runs started before opt-in have no snapshot. Late arrivals can help without raising the goal.
  const target = savedTarget(launch?.payload) ?? targetFor(
    humans.filter(({ joinedAt, startedAt }) => !startedAt || joinedAt <= startedAt).length,
  );
  const contributions = humans.filter((player) => player.status === "approved");
  return {
    contributors: contributions.length,
    target,
    contributed: contributions.some((player) => player.id === viewerId),
    lit: contributions.length >= target,
  };
}
