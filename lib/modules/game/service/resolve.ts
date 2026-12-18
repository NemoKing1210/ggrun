import { eq } from "drizzle-orm";

import { db } from "@/lib/infrastructure/db";
import { eventLog, gameRolls, gamesCatalog, seasonPlayers, type User } from "@/db/schema";
import { getCurrentUser } from "@/lib/infrastructure/auth/session";
import { getBoardCells, getMainBoard, getSeasonById } from "@/lib/modules/season/repository/seasons";
import { bypassForPlayer } from "@/lib/engine/board/bypass";
import { canReachOnMain, forkForPlayer } from "@/lib/engine/board/fork-choice";
import { forkKey } from "@/lib/engine/board/forks";
import {
  countRerollsForGame,
  createCompletionRequest,
  createRerollRequest,
  getApprovedRerollForRoll,
  POOL_EMPTY_ERROR,
} from "@/lib/modules/catalog/repository";
import { canReroll, type RollOutcome } from "@/lib/engine";

import { GameLoopError } from "./errors";
import { assertReportAvailable, lockForReport } from "./report-guard";
import { planStop } from "./tactical-stops";
import { assertActorAllowed, parseSeasonConfig } from "./helpers";
import { endGameInFlight, pickNextGame, replacementPayload, startNextGame } from "./pick";
import { applyResolvedTurn, type ResolvedTurnResult } from "./turn";
import { notifyStaff, notifyUser } from "@/lib/modules/notifications/service";
import { announceDecisions } from "@/lib/modules/iee/decisions";
import type { DecisionNote } from "@/lib/modules/iee/executor";
import { log } from "@/lib/infrastructure/logger";

export async function resolveGameRoll(
  params: {
    rollId: string;
    outcome: RollOutcome;
    /** Required for dropped (reason) and rerolled (request reason). */
    reason?: string;
    /** Request a technical replacement. Only a judge's recorded decision grants one. */
    technical?: boolean;
    difficultyConfirmed?: boolean;
    /** Optional for passed — player comment. */
    comment?: string;
    /** Optional for passed — 1-10 rating. */
    rating?: number;
    stopAt?: number;
    bypass?: string;
  },
  opts?: { actor?: User },
): Promise<Omit<ResolvedTurnResult, "diceResults"> & { diceResults?: number[] }> {
  const actor = opts?.actor ?? (await getCurrentUser());
  if (!actor) throw new GameLoopError("gameLoginRequired");

  const rollRows = await db
    .select()
    .from(gameRolls)
    .where(eq(gameRolls.id, params.rollId))
    .limit(1);
  const roll = rollRows[0];
  if (!roll) throw new GameLoopError("gameRollNotFound");
  if (
    roll.status === "passed" ||
    roll.status === "dropped" ||
    roll.status === "rerolled"
  ) {
    throw new GameLoopError("gameRollAlreadyResolved");
  }

  const spRows = await db
    .select()
    .from(seasonPlayers)
    .where(eq(seasonPlayers.id, roll.seasonPlayerId))
    .limit(1);
  const sp = spRows[0];
  if (!sp) throw new GameLoopError("gameParticipantNotFound");
  await assertActorAllowed(sp.id, sp.playerId, actor);

  const season = await getSeasonById(sp.seasonId);
  if (!season) throw new GameLoopError("gameSeasonNotFound");
  if (season.status !== "active") throw new GameLoopError("gameSeasonNotActive");
  // A run that has ended has ended.
  //
  // `player_status` was display-only on the write path: a participant marked
  // `finished`, `eliminated` or `withdrawn` kept rolling, moving, drawing from
  // the wheel and being targeted, and the dashboard kept offering the button.
  // Now that the board's finish cell actually finishes people, that had to
  // stop meaning nothing.
  if (sp.status !== "active") throw new GameLoopError("gamePlayerNotActive");

  const config = parseSeasonConfig(season.config);

  // Fail fast before loading the board or drawing a game. The write checks again under lock.
  await assertReportAvailable(sp.id, roll.id);
  if (roll.maxDifficultyAcceptedAt && params.outcome === "passed" && !params.difficultyConfirmed) {
    throw new GameLoopError("gameChallengeConfirm");
  }
  if (params.technical && params.outcome !== "rerolled") throw new GameLoopError("gameNotAllowed");
  if (params.bypass !== undefined) {
    if (params.outcome !== "passed" || params.stopAt !== undefined || config.board.loop) {
      throw new GameLoopError("gameBypassInvalid");
    }
    if (config.board.crossroads) {
      const fork = forkForPlayer(config, sp, !!roll.maxDifficultyAcceptedAt);
      if (!fork || forkKey(fork) !== params.bypass) throw new GameLoopError("gameBypassInvalid");
    } else {
      const board = config.board.bypasses && await getMainBoard(sp.seasonId);
      if (!board || bypassForPlayer(config, sp, await getBoardCells(board.id))?.key !== params.bypass) {
        throw new GameLoopError("gameBypassInvalid");
      }
    }
  }
  if (params.stopAt !== undefined && config.board.crossroads && !canReachOnMain(config.board, sp.position, params.stopAt)) {
    throw new GameLoopError("gameStopInvalid");
  }
  const stop = params.stopAt === undefined ? undefined : await planStop(config, sp, params.outcome, params.stopAt);

  const completionRequireApproval = (config.moderation as { completionRequireApproval?: boolean })?.completionRequireApproval ?? false;

  // --- rerolled: pending, approved or instant -------------------------------
  //
  // A judge's approval is permission, not the reroll itself. It used to be the
  // reroll: approving drew the new game on the spot, from the judge's click,
  // under whatever the pool was at that moment, and the player found it already
  // swapped. Now an approved request lets the player reroll this roll once,
  // without asking again — the draw happens when they press the button.
  if (params.outcome === "rerolled") {
    const approved = await getApprovedRerollForRoll(roll.id);
    if (approved && (params.technical || approved.seasonPlayerId !== sp.id)) throw new GameLoopError("gameNotAllowed");
    const technical = approved ? approved.technical : params.technical === true;
    if (technical && !config.rerolls.technicalReplacements) throw new GameLoopError("gameNotAllowed");
    const rerollRequireApproval = technical || config.rerolls.requireApproval !== false;
    const reason = params.reason?.trim() ?? "";
    if (!approved && rerollRequireApproval && reason.length < 5) throw new GameLoopError("formReasonRequired");
    if (!technical) {
      if (roll.maxDifficultyAcceptedAt) throw new GameLoopError("gameChallengeLocked");
      if (!config.rerolls.allowed || !canReroll(sp.rerollsUsed, config)) throw new GameLoopError("gameRerollLimit");
      if (await countRerollsForGame(sp.id, roll.gameId) >= config.rerolls.limitPerGame) {
        throw new GameLoopError("gameRerollLimitForGame");
      }
    }
    // The draw may involve a provider. Acquire the lock only when we are ready to write,
    // then recheck for a request or approval committed while this tab was waiting.
    const lockReroll = async (tx: Parameters<typeof lockForReport>[0]) => {
      await lockForReport(tx, sp.id, roll.id, undefined, !!roll.maxDifficultyAcceptedAt);
      if ((await getApprovedRerollForRoll(roll.id, tx))?.id !== approved?.id) throw new GameLoopError("gameNotAllowed");
    };
    if (approved || !rerollRequireApproval) {
      // A reroll with nothing to reroll into used to insert a roll row with a
      // null game: the player was left holding an open roll that named no game
      // and could not be resolved, and their reroll count had been spent on it.
      // Refusing costs them nothing and says why — and an approval stays
      // usable, so they can try again once the pool has games.
      // The new pick is any pick (spec §7.12): a set-aside game that is due, or
      // the pool as the holder's rules shape it — a choice they ask for opens.
      const next = await pickNextGame(sp, config);
      if (next.kind === "none") throw new GameLoopError(POOL_EMPTY_ERROR[next.reason]);
      if (technical && (next.kind === "choice" ? next.games.some((game) => game.id === roll.gameId) : next.game.id === roll.gameId)) {
        throw new GameLoopError(POOL_EMPTY_ERROR.all_played);
      }
      const decisions: DecisionNote[] = [];
      await db.transaction(async (tx) => {
        await lockReroll(tx);
        if (!(await endGameInFlight(tx, sp, config, roll.id, null, technical && !!roll.maxDifficultyAcceptedAt))) throw new GameLoopError("gameRollAlreadyResolved");
        const started = await startNextGame(tx, sp, config, next, { origin: "reroll", replacedRollId: roll.id, item: null, decisions });
        if (!technical) {
          await tx.update(seasonPlayers).set({ rerollsUsed: sp.rerollsUsed + 1 }).where(eq(seasonPlayers.id, sp.id));
        }
        await tx.insert(eventLog).values({
          seasonId: sp.seasonId,
          seasonPlayerId: sp.id,
          eventType: "game_rerolled",
          payload: {
            oldGameId: roll.gameId,
            ...replacementPayload(started),
            ...(approved ? { requestId: approved.id } : { instant: true }),
            ...(technical ? { technical: true } : {}),
          },
        });
      });
      await announceDecisions(decisions);
      return {
        fromPosition: sp.position,
        toPosition: sp.position,
        newBalancePoints: sp.balancePoints,
      };
    }
    const requestId = await db.transaction(async (tx) => {
      await lockReroll(tx);
      const request = await createRerollRequest(sp.id, roll.id, reason, technical, tx);
      await tx.insert(eventLog).values({
        seasonId: sp.seasonId,
        seasonPlayerId: sp.id,
        eventType: "reroll_requested",
        payload: { gameId: roll.gameId, ...(technical ? { technical: true } : { reason }) },
      });
      return request.id;
    });
    const rerollGame = roll.gameId
      ? (await db.select().from(gamesCatalog).where(eq(gamesCatalog.id, roll.gameId)).limit(1))[0]
      : undefined;
    const rerollInput = {
      seasonId: sp.seasonId,
      seasonSlug: season.slug,
      seasonTitle: season.title,
      seasonPlayerId: sp.id,
      gameId: roll.gameId,
      gameTitle: rerollGame?.title ?? "",
      imageUrl: rerollGame?.coverUrl ?? null,
      rollId: roll.id,
      requestId,
      ...(technical && { data: { technical: true } }),
    };
    await notifyUser(sp.playerId, "reroll_requested", rerollInput).catch((error) =>
      log.error("notifications.reroll_requested.failed", { rollId: roll.id, err: error instanceof Error ? error : undefined }),
    );
    await notifyStaff("reroll_requested", technical ? {
      ...rerollInput, data: { technical: true, review: true },
    } : rerollInput).catch((error) =>
      log.error("notifications.reroll_requested_staff.failed", { rollId: roll.id, err: error instanceof Error ? error : undefined }),
    );
    return {
      fromPosition: sp.position,
      toPosition: sp.position,
      newBalancePoints: sp.balancePoints,
    };
  }

  // --- completion moderation: if season requires approval, queue request ------
  if ((params.outcome === "passed" || params.outcome === "dropped") && completionRequireApproval) {
    let reason: string | null = null;
    let rating: number | null = null;
    if (params.outcome === "dropped") {
      const r = params.reason?.trim() ?? params.comment?.trim() ?? "";
      if (r.length < 5) throw new GameLoopError("formReasonRequired");
      reason = r;
    }
    if (params.outcome === "passed") {
      if (params.comment !== undefined) reason = params.comment.trim() || null;
      if (params.rating !== undefined && params.rating !== null) {
        const rr = Number(params.rating);
        if (!Number.isInteger(rr) || rr < 1 || rr > 10) throw new GameLoopError("formRatingInvalid");
        rating = rr;
      }
    }
    const { outcome, bypass } = params;
    await db.transaction(async (tx) => {
      await lockForReport(tx, sp.id, roll.id, undefined, !!roll.maxDifficultyAcceptedAt);
      await createCompletionRequest(tx, sp.id, roll.id, outcome, reason, rating, stop, bypass);
      await tx.insert(eventLog).values({
        seasonId: sp.seasonId,
        seasonPlayerId: sp.id,
        eventType: "completion_requested",
        payload: { gameId: roll.gameId, outcome, reason, rating },
      });
    });
    const completionGame = roll.gameId
      ? (await db.select().from(gamesCatalog).where(eq(gamesCatalog.id, roll.gameId)).limit(1))[0]
      : undefined;
    const completionInput = {
      seasonId: sp.seasonId,
      seasonSlug: season.slug,
      seasonTitle: season.title,
      seasonPlayerId: sp.id,
      gameId: roll.gameId,
      gameTitle: completionGame?.title ?? "",
      imageUrl: completionGame?.coverUrl ?? null,
      rollId: roll.id,
      outcome: params.outcome,
    };
    await notifyUser(sp.playerId, "completion_requested", completionInput).catch((error) =>
      log.error("notifications.completion_requested.failed", { rollId: roll.id, err: error instanceof Error ? error : undefined }),
    );
    await notifyStaff("completion_requested", completionInput).catch((error) =>
      log.error("notifications.completion_requested_staff.failed", { rollId: roll.id, err: error instanceof Error ? error : undefined }),
    );
    return {
      fromPosition: sp.position,
      toPosition: sp.position,
      newBalancePoints: sp.balancePoints,
    };
  }

  // --- dropped: reason required --------------------------------------------
  let notesToSave: string | null = null;
  let ratingToSave: number | null = null;
  if (params.outcome === "dropped") {
    const reason = params.reason?.trim() ?? params.comment?.trim() ?? "";
    if (reason.length < 5) throw new GameLoopError("formReasonRequired");
    notesToSave = reason;
  }
  if (params.outcome === "passed") {
    if (params.comment !== undefined) notesToSave = params.comment.trim() || null;
    if (params.rating !== undefined && params.rating !== null) {
      const r = Number(params.rating);
      if (!Number.isInteger(r) || r < 1 || r > 10) throw new GameLoopError("formRatingInvalid");
      ratingToSave = r;
    }
  }

  // One turn, one implementation.
  //
  // The judge's approval path (`approveCompletionRequest`) used to carry its own
  // copy of what this call does, written before items and effects existed and
  // never updated: with `moderation.completionRequireApproval` on, no wheel
  // spun, no status fired and `roll_seq` never advanced, which made every
  // item-granted status permanent. A moderation checkbox may change *when* a
  // turn happens; it may not change what a turn is.
  return applyResolvedTurn({
    sp,
    roll,
    outcome: params.outcome,
    notes: notesToSave,
    rating: ratingToSave,
    ...(stop ? { stop } : {}),
    ...(params.bypass ? { bypass: params.bypass } : {}),
    config,
  });
}
