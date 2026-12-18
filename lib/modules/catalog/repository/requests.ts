import { and, desc, eq, sql } from "drizzle-orm";

import { db } from "@/lib/infrastructure/db";
import {
  completionRequests,
  gameRolls,
  gamesCatalog,
  rerollRequests,
  seasonPlayers,
  seasons,
  tacticalStops,
  users,
  type CompletionRequest,
  type RerollRequest,
} from "@/db/schema";

export async function createRerollRequest(
  seasonPlayerId: string,
  gameRollId: string,
  reason: string,
  technical: boolean,
  tx: Pick<typeof db, "insert">,
): Promise<RerollRequest> {
  const [created] = await tx.insert(rerollRequests).values({ seasonPlayerId, gameRollId, reason, technical, status: "pending" }).returning();
  return created!;
}

export async function getPendingRerollForRoll(gameRollId: string, tx: Pick<typeof db, "select"> = db): Promise<RerollRequest | null> {
  const rows = await tx
    .select()
    .from(rerollRequests)
    .where(and(eq(rerollRequests.gameRollId, gameRollId), eq(rerollRequests.status, "pending")))
    .limit(1);
  return rows[0] ?? null;
}

/**
 * A judge's approval that the player has not used yet. Approving a reroll
 * grants permission; the player performs it from the dashboard, under the
 * season's pool as it is at that moment. The approval is spent by the reroll
 * itself — once the roll it names is no longer open, nothing matches it.
 */
export async function getApprovedRerollForRoll(gameRollId: string, tx: Pick<typeof db, "select"> = db): Promise<RerollRequest | null> {
  const rows = await tx
    .select()
    .from(rerollRequests)
    .where(and(eq(rerollRequests.gameRollId, gameRollId), eq(rerollRequests.status, "approved")))
    .orderBy(desc(rerollRequests.resolvedAt))
    .limit(1);
  return rows[0] ?? null;
}

export async function getPendingRerollForPlayer(seasonPlayerId: string): Promise<RerollRequest | null> {
  const rows = await db
    .select()
    .from(rerollRequests)
    .where(and(eq(rerollRequests.seasonPlayerId, seasonPlayerId), eq(rerollRequests.status, "pending")))
    .orderBy(desc(rerollRequests.requestedAt))
    .limit(1);
  return rows[0] ?? null;
}

export async function getRerollRequestById(id: string): Promise<RerollRequest | null> {
  const rows = await db.select().from(rerollRequests).where(eq(rerollRequests.id, id)).limit(1);
  return rows[0] ?? null;
}

export type PendingRerollRow = RerollRequest & {
  userId: string;
  username: string;
  displayName: string | null;
  avatarUrl: string | null;
  lastSeenAt: Date | null;
  gameTitle: string | null;
  seasonTitle: string | null;
};

/** All reroll requests of one user (any status), newest first, for the admin user page. */
export type UserRerollRequestRow = RerollRequest & {
  seasonId: string;
  gameTitle: string | null;
  seasonTitle: string | null;
};

export async function listUserRerollRequests(userId: string, limit = 30): Promise<UserRerollRequestRow[]> {
  const rows = await db
    .select({
      request: rerollRequests,
      seasonId: seasonPlayers.seasonId,
      gameTitle: gamesCatalog.title,
      seasonTitle: seasons.title,
    })
    .from(rerollRequests)
    .innerJoin(seasonPlayers, eq(seasonPlayers.id, rerollRequests.seasonPlayerId))
    .innerJoin(seasons, eq(seasons.id, seasonPlayers.seasonId))
    .leftJoin(gameRolls, eq(gameRolls.id, rerollRequests.gameRollId))
    .leftJoin(gamesCatalog, eq(gamesCatalog.id, gameRolls.gameId))
    .where(eq(seasonPlayers.playerId, userId))
    .orderBy(desc(rerollRequests.requestedAt))
    .limit(limit);
  return rows.map((r) => ({
    ...r.request,
    seasonId: r.seasonId,
    gameTitle: r.gameTitle ?? null,
    seasonTitle: r.seasonTitle ?? null,
  }));
}
export async function createCompletionRequest(
  tx: Pick<typeof db, "insert">,
  seasonPlayerId: string,
  gameRollId: string,
  outcome: "passed" | "dropped",
  reason: string | null,
  rating: number | null,
  stop?: { playerEventId: string; target: number },
  bypass?: string,
): Promise<CompletionRequest> {
  const request = { seasonPlayerId, gameRollId, outcome, reason, rating, ...(bypass ? { bypass } : {}), status: "pending" as const };
  const [created] = await tx.insert(completionRequests).values(request).returning();
  if (stop) await tx.insert(tacticalStops).values({ ...stop, completionRequestId: created!.id });
  return created!;
}

export async function getPendingCompletionForRoll(gameRollId: string, tx: Pick<typeof db, "select"> = db): Promise<CompletionRequest | null> {
  const rows = await tx
    .select()
    .from(completionRequests)
    .where(and(eq(completionRequests.gameRollId, gameRollId), eq(completionRequests.status, "pending")))
    .limit(1);
  return rows[0] ?? null;
}

/** Only the latest report can be corrected. A new review supersedes any earlier refusal. */
export async function getRejectedCompletionForRoll(gameRollId: string) {
  const [latest] = await db
    .select({
      id: completionRequests.id,
      gameRollId: completionRequests.gameRollId,
      status: completionRequests.status,
      outcome: completionRequests.outcome,
      reason: completionRequests.reason,
      rating: completionRequests.rating,
      adminNote: completionRequests.adminNote,
    })
    .from(completionRequests)
    .where(eq(completionRequests.gameRollId, gameRollId))
    .orderBy(desc(completionRequests.requestedAt))
    .limit(1);
  if (latest?.status !== "rejected") return null;
  const { id, outcome, reason, rating, adminNote } = latest;
  if (outcome !== "passed" && outcome !== "dropped") return null;
  return { id, gameRollId: latest.gameRollId, outcome, reason, rating, adminNote } as const;
}

export async function getPendingCompletionForPlayer(seasonPlayerId: string): Promise<CompletionRequest | null> {
  const rows = await db
    .select()
    .from(completionRequests)
    .where(and(eq(completionRequests.seasonPlayerId, seasonPlayerId), eq(completionRequests.status, "pending")))
    .orderBy(desc(completionRequests.requestedAt))
    .limit(1);
  return rows[0] ?? null;
}

export async function getCompletionRequestById(id: string): Promise<CompletionRequest | null> {
  const rows = await db.select().from(completionRequests).where(eq(completionRequests.id, id)).limit(1);
  return rows[0] ?? null;
}

export type PendingCompletionRow = CompletionRequest & {
  maxDifficulty: boolean;
  userId: string;
  username: string;
  displayName: string | null;
  avatarUrl: string | null;
  lastSeenAt: Date | null;
  gameTitle: string | null;
  seasonTitle: string | null;
};

/** All completion requests of one user (any status), newest first, for the admin user page. */
export type UserCompletionRequestRow = CompletionRequest & {
  seasonId: string;
  gameTitle: string | null;
  seasonTitle: string | null;
};

export async function listUserCompletionRequests(userId: string, limit = 30): Promise<UserCompletionRequestRow[]> {
  const rows = await db
    .select({
      request: completionRequests,
      seasonId: seasonPlayers.seasonId,
      gameTitle: gamesCatalog.title,
      seasonTitle: seasons.title,
    })
    .from(completionRequests)
    .innerJoin(seasonPlayers, eq(seasonPlayers.id, completionRequests.seasonPlayerId))
    .innerJoin(seasons, eq(seasons.id, seasonPlayers.seasonId))
    .leftJoin(gameRolls, eq(gameRolls.id, completionRequests.gameRollId))
    .leftJoin(gamesCatalog, eq(gamesCatalog.id, gameRolls.gameId))
    .where(eq(seasonPlayers.playerId, userId))
    .orderBy(desc(completionRequests.requestedAt))
    .limit(limit);
  return rows.map((r) => ({
    ...r.request,
    seasonId: r.seasonId,
    gameTitle: r.gameTitle ?? null,
    seasonTitle: r.seasonTitle ?? null,
  }));
}
export async function listPendingCompletionRequests(): Promise<PendingCompletionRow[]> {
  const rows = await db
    .select({
      request: completionRequests,
      maxDifficulty: sql<boolean>`${gameRolls.maxDifficultyAcceptedAt} is not null`,
      userId: users.id,
      username: users.username,
      displayName: users.displayName,
      avatarUrl: users.avatarUrl,
      lastSeenAt: users.lastSeenAt,
      gameTitle: gamesCatalog.title,
      seasonTitle: sql<string | null>`(select title from seasons where id = ${seasonPlayers.seasonId})`,
    })
    .from(completionRequests)
    .innerJoin(seasonPlayers, eq(seasonPlayers.id, completionRequests.seasonPlayerId))
    .innerJoin(users, eq(users.id, seasonPlayers.playerId))
    .leftJoin(gameRolls, eq(gameRolls.id, completionRequests.gameRollId))
    .leftJoin(gamesCatalog, eq(gamesCatalog.id, gameRolls.gameId))
    .where(eq(completionRequests.status, "pending"))
    .orderBy(desc(completionRequests.requestedAt));
  return rows.map((r) => ({
    ...r.request,
    maxDifficulty: r.maxDifficulty,
    userId: r.userId,
    username: r.username,
    displayName: r.displayName,
    avatarUrl: r.avatarUrl,
    lastSeenAt: r.lastSeenAt,
    gameTitle: r.gameTitle ?? null,
    seasonTitle: r.seasonTitle ?? null,
  }));
}

export async function listPendingRerollRequests(): Promise<PendingRerollRow[]> {
  const rows = await db
    .select({
      request: rerollRequests,
      userId: users.id,
      username: users.username,
      displayName: users.displayName,
      avatarUrl: users.avatarUrl,
      lastSeenAt: users.lastSeenAt,
      gameTitle: gamesCatalog.title,
      seasonTitle: sql<string | null>`(select title from seasons where id = ${seasonPlayers.seasonId})`,
    })
    .from(rerollRequests)
    .innerJoin(seasonPlayers, eq(seasonPlayers.id, rerollRequests.seasonPlayerId))
    .innerJoin(users, eq(users.id, seasonPlayers.playerId))
    .leftJoin(gameRolls, eq(gameRolls.id, rerollRequests.gameRollId))
    .leftJoin(gamesCatalog, eq(gamesCatalog.id, gameRolls.gameId))
    .where(eq(rerollRequests.status, "pending"))
    .orderBy(desc(rerollRequests.requestedAt));
  return rows.map((r) => ({
    ...r.request,
    userId: r.userId,
    username: r.username,
    displayName: r.displayName,
    avatarUrl: r.avatarUrl,
    lastSeenAt: r.lastSeenAt,
    gameTitle: r.gameTitle ?? null,
    seasonTitle: r.seasonTitle ?? null,
  }));
}
