import { and, eq } from "drizzle-orm";
import { db } from "@/lib/infrastructure/db";
import { logAdminAction } from "@/lib/infrastructure/events";
import { eventLog, gameRolls, gamesCatalog, rerollRequests, seasonPlayers } from "@/db/schema";
import { getSeasonById } from "@/lib/modules/season/repository/seasons";
import { countRerollsForGame, getRerollRequestById, lockOpenRoll } from "@/lib/modules/catalog/repository";
import { canReroll } from "@/lib/engine";
import { GameLoopError } from "../service/errors";
import { parseSeasonConfig, requireStaffActor } from "../service/helpers";
import { notifyUser } from "@/lib/modules/notifications/service";
import { log } from "@/lib/infrastructure/logger";

type VerdictOptions = { ordinaryOnly?: boolean };

async function pendingRequest(requestId: string, opts?: VerdictOptions) {
  const req = await getRerollRequestById(requestId);
  if (!req || req.status !== "pending") throw new GameLoopError("gameRerollRequestNotFound");
  // Technical replacements need an individual decision even if a bulk form supplies their ids.
  if (opts?.ordinaryOnly && req.technical) throw new GameLoopError("gameNotAllowed");
  return req;
}

/**
 * Grants the player a reroll of the roll the request names. It does not draw
 * the new game: the player does, from the dashboard, when they press Reroll
 * (see `resolveGameRoll`). This used to swap the game here, at the judge's
 * click — the player never saw it happen, and the draw used the pool as it was
 * at approval time rather than when they chose to reroll.
 */
export async function approveRerollRequest(requestId: string, opts?: VerdictOptions): Promise<void> {
  const actor = await requireStaffActor();
  const req = await pendingRequest(requestId, opts);

  const rollRows = await db.select().from(gameRolls).where(eq(gameRolls.id, req.gameRollId)).limit(1);
  const roll = rollRows[0];
  if (!roll || roll.seasonPlayerId !== req.seasonPlayerId) throw new GameLoopError("gameRollNotFound");
  // Permission for a roll that is no longer open would be permission for nothing.
  if (roll.status !== "rolled" && roll.status !== "in_progress") throw new GameLoopError("gameRollAlreadyResolved");

  const spRows = await db.select().from(seasonPlayers).where(eq(seasonPlayers.id, req.seasonPlayerId)).limit(1);
  const sp = spRows[0];
  if (!sp) throw new GameLoopError("gameParticipantNotFound");

  const season = await getSeasonById(sp.seasonId);
  if (!season) throw new GameLoopError("gameSeasonNotFound");
  // Staff verdicts apply whenever the request was filed — including after the
  // season (or the participant) stopped being active. That is the judge's call,
  // and the trail (resolvedBy) records who made it. Using the permission is a
  // player action, and that path refuses a season that is not running.

  // The limits are checked here so a judge cannot approve what the player could
  // never use, and again when the player uses it.
  const config = parseSeasonConfig(season.config);
  if (req.technical) {
    if (!config.rerolls.technicalReplacements) throw new GameLoopError("gameNotAllowed");
  } else {
    if (!config.rerolls.allowed || !canReroll(sp.rerollsUsed, config)) throw new GameLoopError("gameRerollLimit");
    if (await countRerollsForGame(sp.id, roll.gameId) >= config.rerolls.limitPerGame) {
      throw new GameLoopError("gameRerollLimitForGame");
    }
  }

  const afterCommit: Array<() => Promise<void>> = [];
  await db.transaction(async (tx) => {
    if (!(await lockOpenRoll(tx, sp.id, roll.id))) throw new GameLoopError("gameRollAlreadyResolved");
    const [claimed] = await tx
      .update(rerollRequests)
      .set({ status: "approved", resolvedAt: new Date(), resolvedBy: actor.id })
      .where(and(eq(rerollRequests.id, req.id), eq(rerollRequests.status, "pending")))
      .returning({ id: rerollRequests.id });
    if (!claimed) throw new GameLoopError("gameRerollRequestNotFound");
    await tx.insert(eventLog).values({
      seasonId: sp.seasonId,
      seasonPlayerId: sp.id,
      eventType: "reroll_approved",
      payload: { gameId: roll.gameId, requestId: req.id, ...(req.technical ? { technical: true } : {}) },
    });
    await logAdminAction({
      actorId: actor.id, actionType: "reroll_approved", targetType: "reroll_request", targetId: req.id,
      payload: { gameRollId: req.gameRollId, seasonPlayerId: sp.id, technical: req.technical },
    }, { tx, afterCommit });
  });
  for (const announce of afterCommit) await announce();
  // Approval is a permission, not a game: the new game is drawn when the
  // player presses Reroll (see `resolveGameRoll`), so this notice carries the
  // request, not a title or a cover.
  await notifyUser(sp.playerId, "reroll_approved", {
    seasonId: sp.seasonId,
    seasonSlug: season.slug,
    seasonTitle: season.title,
    seasonPlayerId: sp.id,
    rollId: roll.id,
    requestId: req.id,
    ...(req.technical && { data: { technical: true } }),
  }).catch((error) => log.error("notifications.reroll_approved.failed", { requestId, err: error instanceof Error ? error : undefined }));
}

export async function rejectRerollRequest(requestId: string, adminNote: string, opts?: VerdictOptions): Promise<void> {
  const actor = await requireStaffActor();
  const reason = adminNote?.trim() ?? "";
  if (reason.length < 5) throw new GameLoopError("formReasonRequired");
  const req = await pendingRequest(requestId, opts);

  const spRows = await db.select().from(seasonPlayers).where(eq(seasonPlayers.id, req.seasonPlayerId)).limit(1);
  const sp = spRows[0];
  if (!sp) throw new GameLoopError("gameParticipantNotFound");

  const rollRow = (await db.select().from(gameRolls).where(eq(gameRolls.id, req.gameRollId)).limit(1))[0];
  const afterCommit: Array<() => Promise<void>> = [];
  await db.transaction(async (tx) => {
    const [claimed] = await tx
      .update(rerollRequests)
      .set({ status: "rejected", adminNote: reason, resolvedAt: new Date(), resolvedBy: actor.id })
      .where(and(eq(rerollRequests.id, req.id), eq(rerollRequests.status, "pending")))
      .returning({ id: rerollRequests.id });
    if (!claimed) throw new GameLoopError("gameRerollRequestNotFound");
    await tx.insert(eventLog).values({
      seasonId: sp.seasonId,
      seasonPlayerId: sp.id,
      eventType: "reroll_rejected",
      payload: {
        gameId: rollRow?.gameId ?? null,
        ...(req.technical ? { technical: true } : { reason }),
        requestId: req.id,
      },
    });
    await logAdminAction({
      actorId: actor.id, actionType: "reroll_rejected", targetType: "reroll_request", targetId: req.id,
      payload: { gameRollId: req.gameRollId, seasonPlayerId: sp.id, technical: req.technical },
    }, { tx, afterCommit });
  });
  for (const announce of afterCommit) await announce();
  const season = await getSeasonById(sp.seasonId);
  const catalogRow = rollRow?.gameId
    ? (await db.select().from(gamesCatalog).where(eq(gamesCatalog.id, rollRow.gameId)).limit(1))[0]
    : undefined;
  await notifyUser(sp.playerId, "reroll_rejected", {
    seasonId: sp.seasonId,
    seasonSlug: season?.slug ?? null,
    seasonTitle: season?.title ?? "",
    seasonPlayerId: sp.id,
    gameId: rollRow?.gameId ?? null,
    gameTitle: catalogRow?.title ?? "",
    imageUrl: catalogRow?.coverUrl ?? null,
    rollId: req.gameRollId,
    requestId: req.id,
    adminNote: reason,
    ...(req.technical && { data: { technical: true } }),
  }).catch((error) => log.error("notifications.reroll_rejected.failed", { requestId, err: error instanceof Error ? error : undefined }));
}

