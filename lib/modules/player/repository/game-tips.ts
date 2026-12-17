import { and, desc, eq, inArray, isNotNull, isNull, ne, or } from "drizzle-orm";
import { alias } from "drizzle-orm/pg-core";

import { gameRolls, gameTips, seasonPlayers, seasons, users } from "@/db/schema";
import { db } from "@/lib/infrastructure/db";
import { isBotUsername } from "@/lib/shared/utils/bots";

export type GamePeer = {
  username: string;
  displayName: string | null;
  passed: boolean;
  tip: string | null;
};

/** Match by catalog identity and season. The viewer must still hold the open roll. */
export async function getGamePeers(userId: string, openRollId: string): Promise<GamePeer[]> {
  const viewer = alias(seasonPlayers, "viewer");
  const assignment = alias(gameRolls, "assignment");
  const rows = await db.select({
    username: users.username,
    displayName: users.displayName,
    status: gameRolls.status,
    tip: gameTips.body,
  }).from(assignment)
    .innerJoin(viewer, eq(viewer.id, assignment.seasonPlayerId))
    .innerJoin(seasons, eq(seasons.id, viewer.seasonId))
    .innerJoin(seasonPlayers, eq(seasonPlayers.seasonId, viewer.seasonId))
    .innerJoin(users, eq(users.id, seasonPlayers.playerId))
    .innerJoin(gameRolls, and(eq(gameRolls.seasonPlayerId, seasonPlayers.id), eq(gameRolls.gameId, assignment.gameId)))
    .leftJoin(gameTips, and(eq(gameTips.gameRollId, gameRolls.id), eq(gameRolls.status, "passed")))
    .where(and(
      eq(assignment.id, openRollId), eq(viewer.playerId, userId), eq(viewer.status, "active"),
      eq(seasons.status, "active"), inArray(assignment.status, ["rolled", "in_progress"]), isNull(assignment.resolvedAt),
      ne(users.id, userId), eq(users.isBlocked, false),
      or(
        and(eq(gameRolls.status, "passed"), inArray(seasonPlayers.status, ["active", "finished"])),
        and(inArray(gameRolls.status, ["rolled", "in_progress"]), isNull(gameRolls.resolvedAt), eq(seasonPlayers.status, "active")),
      ),
    )).orderBy(desc(gameRolls.rolledAt), gameRolls.id);

  // Repeated plays count as one person. Keep their most recent shared tip.
  const byName = new Map<string, GamePeer>();
  for (const { username, displayName, status, tip } of rows) {
    if (isBotUsername(username)) continue;
    const peer = byName.get(username) ?? { username, displayName, passed: false, tip: null };
    if (status === "passed") {
      peer.passed = true;
      peer.tip ??= tip;
    }
    byName.set(username, peer);
  }
  return [...byName.values()];
}

/** Owner controls remain reachable from the full game history after the season ends. */
export async function getOwnTips(userId: string, seasonId?: string) {
  const rows = await db.select({ id: gameTips.gameRollId, body: gameTips.body })
    .from(gameTips)
    .innerJoin(gameRolls, eq(gameRolls.id, gameTips.gameRollId))
    .innerJoin(seasonPlayers, eq(seasonPlayers.id, gameRolls.seasonPlayerId))
    .where(and(eq(seasonPlayers.playerId, userId), seasonId ? eq(seasonPlayers.seasonId, seasonId) : undefined));
  return new Map(rows.map(({ id, body }) => [id, body]));
}

/** One opt-in note per confirmed game. A roll lock serializes edits and withdrawal. */
export async function writeGameTip(userId: string, rollId: string, body: string | null): Promise<boolean> {
  return db.transaction(async (tx) => {
    const [owned] = await tx.select({ id: gameRolls.id })
      .from(gameRolls)
      .innerJoin(seasonPlayers, eq(seasonPlayers.id, gameRolls.seasonPlayerId))
      .innerJoin(seasons, eq(seasons.id, seasonPlayers.seasonId))
      .where(and(eq(gameRolls.id, rollId), eq(seasonPlayers.playerId, userId),
        body === null ? undefined : and(
          eq(gameRolls.status, "passed"), isNotNull(gameRolls.gameId),
          inArray(seasonPlayers.status, ["active", "finished"]), eq(seasons.status, "active"),
        ),
      )).for("update", { of: gameRolls });
    if (!owned) return false;
    if (body === null) {
      await tx.delete(gameTips).where(eq(gameTips.gameRollId, owned.id));
    } else {
      await tx.insert(gameTips).values({ gameRollId: owned.id, body })
        .onConflictDoUpdate({ target: gameTips.gameRollId, set: { body } });
    }
    return true;
  });
}
