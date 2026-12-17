/**
 * The events lifecycle: assigned on a cell or the first draw, proved by the
 * player, judged by staff, rewarded on approval.
 *
 * Events are the one part of IEE that is content rather than code, so this
 * reuses the moderation *pattern* the reroll and completion queues already
 * established rather than their tables — `completion_requests` is bound to
 * `game_rolls` by a non-null foreign key.
 */
import { eq, sql } from "drizzle-orm";

import { db } from "@/lib/infrastructure/db";
import { ledgerEntries, seasonPlayers, type PlayerEventRow, type SeasonPlayer } from "@/db/schema";
import { getCurrentUser, isStaff } from "@/lib/infrastructure/auth/session";
import { logAdminAction, logEvent } from "@/lib/infrastructure/events";
import { log } from "@/lib/infrastructure/logger";
import { getSeasonById } from "@/lib/modules/season/repository/seasons";
import {
  assignEvent,
  getAssignedEventKeys,
  getEventTemplatesByKeys,
  getPlayerEvent,
  getSeasonRollSeq,
  resolveEvent,
  returnEventForRevision,
  submitEventProof,
} from "@/lib/modules/iee/repository";
import { parseEventReward, pickEventKey, type EventReward } from "@/lib/engine";
import { challengeStatus, revisionDeadline, REVISION_NOTE_MAX, REVISION_NOTE_MIN } from "@/lib/engine/iee/challenge-review";
import { notifyUser } from "@/lib/modules/notifications/service";

import { grant, type DecisionNote, type GrantState } from "@/lib/modules/iee/executor";
import { executionContext } from "@/lib/modules/iee/executor/context";
import { announceDecisions } from "@/lib/modules/iee/decisions";

import { GameLoopError } from "./errors";
import { parseSeasonConfig } from "./helpers";
import type { FeedEntry } from "./iee";

type Tx = typeof db | Parameters<Parameters<typeof db.transaction>[0]>[0];

interface EventDraw {
  seasonId: string;
  seasonPlayerId: string;
  pool: readonly string[];
  rng: () => number;
}

export function assignEventFromCell(tx: Tx, params: EventDraw & { moveId: string }): Promise<FeedEntry[]> {
  return drawEvent(tx, params, { source: "cell_event", sourceMoveId: params.moveId });
}

export function assignFirstRollEvent(tx: Tx, params: EventDraw): Promise<FeedEntry[]> {
  return drawEvent(tx, params, { source: "first_roll", sourceMoveId: null });
}

/** Both sources draw from the same pool, once per template and participant. */
async function drawEvent(
  tx: Tx,
  params: EventDraw,
  origin: { source: "cell_event"; sourceMoveId: string } | { source: "first_roll"; sourceMoveId: null },
): Promise<FeedEntry[]> {
  if (params.pool.length === 0) return [];

  const assigned = await getAssignedEventKeys(params.seasonPlayerId, tx);
  const templates = await getEventTemplatesByKeys(params.pool, tx);
  // Keep the season's ordering. A retired template cannot consume a draw.
  const active = new Map(templates.map((template) => [template.key, template]));
  const key = pickEventKey(params.pool.filter((k) => active.has(k)), assigned, params.rng);
  if (!key) return [];

  const row = await assignEvent(
    {
      seasonId: params.seasonId,
      seasonPlayerId: params.seasonPlayerId,
      template: active.get(key)!,
      ...origin,
    },
    tx,
  );
  // Null means the unique index caught a race the pre-filter did not.
  if (!row) return [];

  return [
    {
      eventType: "event_assigned",
      payload: { eventKey: row.eventKey, title: row.title, playerEventId: row.id },
    },
  ];
}

/** The player attaches proof. Guarded, so a double submit cannot re-open a row. */
export async function submitEventProofUseCase(params: {
  playerEventId: string;
  proof: string | null;
  submittedAt?: string;
}): Promise<PlayerEventRow> {
  const actor = await getCurrentUser();
  if (!actor) throw new GameLoopError("gameLoginRequired");

  const row = await getPlayerEvent(params.playerEventId);
  if (!row) throw new GameLoopError("ieeEventNotFound");

  const sp = await getSeasonPlayerRow(row.seasonPlayerId);
  if (!sp) throw new GameLoopError("gameParticipantNotFound");
  if (sp.playerId !== actor.id) throw new GameLoopError("gameNotAllowed");

  const status = challengeStatus(row, new Date());
  if (status !== "assigned" && status !== "revision") throw new GameLoopError("ieeEventNotOpen");
  if (row.submittedAt?.toISOString() !== params.submittedAt) throw new GameLoopError("ieeProofChanged");
  const proof = params.proof?.trim() || null;
  if ((row.requiresProof || status === "revision") && (!proof || proof.length < 5)) {
    throw new GameLoopError("ieeProofRequired");
  }
  if (status === "revision") {
    if (proof === row.proof?.trim()) throw new GameLoopError("ieeProofUnchanged");
    const season = await getSeasonById(row.seasonId);
    if (!season || season.status !== "active" || !parseSeasonConfig(season.config).iee.enabled) {
      throw new GameLoopError("ieeRevisionUnavailable");
    }
  }

  const afterCommit: Array<() => Promise<void>> = [];
  const updated = await db.transaction(async (tx) => {
    const submitted = await submitEventProof(row.id, proof, row.submittedAt, tx);
    if (!submitted) throw new GameLoopError("ieeEventNotOpen");
    // Keep requests and corrections private. The public feed already has the initial submission.
    if (status === "assigned") {
      await logEvent({
        seasonId: row.seasonId,
        seasonPlayerId: row.seasonPlayerId,
        eventType: "event_submitted",
        payload: { eventKey: row.eventKey, title: row.title },
      }, { tx, afterCommit });
    }
    return submitted;
  });
  for (const announce of afterCommit) await announce();
  log.info("iee.event.submitted", { actorId: actor.id, playerEventId: row.id });
  return updated;
}

async function getSeasonPlayerRow(id: string): Promise<SeasonPlayer | null> {
  const rows = await db.select().from(seasonPlayers).where(eq(seasonPlayers.id, id)).limit(1);
  return rows[0] ?? null;
}

/**
 * Staff verdict. On approval the reward — points, an item, an effect, or any
 * combination — is granted in the same transaction as the status change, so an
 * approved event can never be left unpaid.
 */
export async function resolveEventUseCase(params: {
  playerEventId: string;
  outcome: "approved" | "rejected" | "revision";
  submittedAt: string;
  adminNote?: string | null;
}): Promise<void> {
  const actor = await getCurrentUser();
  if (!actor || !isStaff(actor)) throw new GameLoopError("adminStaffRequired");

  const row = await getPlayerEvent(params.playerEventId);
  if (!row) throw new GameLoopError("ieeEventNotFound");

  const sp = await getSeasonPlayerRow(row.seasonPlayerId);
  if (!sp) throw new GameLoopError("gameParticipantNotFound");
  const season = await getSeasonById(row.seasonId);
  if (!season) throw new GameLoopError("gameSeasonNotFound");

  const config = parseSeasonConfig(season.config);
  const { submittedAt } = row;
  if (row.status !== "submitted" || !submittedAt) throw new GameLoopError("ieeEventNotOpen");
  if (submittedAt.toISOString() !== params.submittedAt) throw new GameLoopError("ieeProofChanged");
  const note = params.adminNote?.trim() || null;
  const afterCommit: Array<() => Promise<void>> = [];
  const { outcome } = params;
  if (outcome === "revision") {
    if (!note || note.length < REVISION_NOTE_MIN || note.length > REVISION_NOTE_MAX) {
      throw new GameLoopError("ieeRevisionNoteRequired");
    }
    if (season.status !== "active" || !config.iee.enabled) throw new GameLoopError("ieeRevisionUnavailable");
    const dueAt = revisionDeadline(row.dueAt, new Date());
    await db.transaction(async (tx) => {
      const returned = await returnEventForRevision(row.id, submittedAt, note, dueAt, tx);
      if (!returned) throw new GameLoopError("ieeEventNotOpen");
      await logAdminAction({
        actorId: actor.id,
        actionType: "iee_event_revision",
        targetType: "player_event",
        targetId: row.id,
        payload: { eventKey: row.eventKey, submittedAt: submittedAt.toISOString(), dueAt: dueAt?.toISOString() ?? null },
      }, { tx, afterCommit });
    });
    for (const announce of afterCommit) await announce();
    await notifyUser(sp.playerId, "challenge_revision", {
      seasonId: season.id, seasonPlayerId: sp.id, seasonTitle: season.title,
      requestId: `${row.id}:${submittedAt.toISOString()}`, params: { challenge: row.title },
    }).catch((err) => log.error("notifications.challenge_revision.failed", { playerEventId: row.id, err }));
    return;
  }

  const reward: EventReward =
    params.outcome === "approved" ? parseEventReward(row.reward) : {};
  const seasonRollSeq = await getSeasonRollSeq(row.seasonId);

  // A reward may ask its player to choose (§7.6): announced once this commits.
  const decisions: DecisionNote[] = [];
  await db.transaction(async (tx) => {
    const updated = await resolveEvent(
      row.id,
      outcome,
      actor.id,
      note,
      submittedAt,
      tx,
    );
    if (!updated) throw new GameLoopError("ieeEventNotOpen");

    if (reward.points) {
      // Points move through the ledger like every other point in the game.
      await tx.insert(ledgerEntries).values({
        seasonPlayerId: sp.id,
        delta: reward.points,
        reason: `event_reward:${row.eventKey}`,
        createdBy: actor.id,
      });
      await tx
        .update(seasonPlayers)
        .set({ balancePoints: sql`${seasonPlayers.balancePoints} + ${reward.points}` })
        .where(eq(seasonPlayers.id, sp.id));
    }

    // Both grants go through the executor, so a challenge reward obeys the
    // season's tuning and the effect's stacking policy like every other grant
    // — and, like every other grant, never touches a game already in flight.
    if (reward.itemKey || reward.effectKey) {
      const exec = await executionContext({
        tx,
        seasonId: row.seasonId,
        config: config.iee,
        seasonRollSeq,
        actorUserId: actor.id,
        decisions,
      });
      if (reward.itemKey) {
        const granted = await grant(exec, { entry: reward.itemKey, to: sp.id, source: "event_reward", reveal: false });
        noteRewardGrant(row.id, { itemKey: reward.itemKey }, granted.state);
      }
      if (reward.effectKey) {
        const granted = await grant(exec, { entry: reward.effectKey, to: sp.id, source: "event_reward", reveal: false });
        noteRewardGrant(row.id, { effectKey: reward.effectKey }, granted.state);
      }
    }
    await logEvent({
      seasonId: row.seasonId,
      seasonPlayerId: row.seasonPlayerId,
      eventType: outcome === "approved" ? "event_approved" : "event_rejected",
      payload: { eventKey: row.eventKey, title: row.title, reward },
    }, { tx, afterCommit });
    await logAdminAction({
      actorId: actor.id,
      actionType: `iee_event_${outcome}`,
      targetType: "player_event",
      targetId: row.id,
      payload: { eventKey: row.eventKey, reward },
    }, { tx, afterCommit });
  });

  for (const announce of afterCommit) await announce();
  await announceDecisions(decisions);
  log.info("iee.event.resolved", {
    actorId: actor.id,
    playerEventId: row.id,
    outcome: params.outcome,
  });
}

/**
 * A reward cannot be refused the way an item use can — the challenge is
 * already approved — so a grant that does not land is only noted, and the
 * rest of the reward still lands. A `unique` effect the player already has is
 * expected; anything else means the season's catalog or limits keep the
 * reward out (the journal holds the refusal too).
 */
function noteRewardGrant(
  playerEventId: string,
  ref: { itemKey: string } | { effectKey: string },
  state: GrantState,
): void {
  if (state === "granted" || state === "refreshed") return;
  if (state === "blocked_unique") log.debug("iee.event.reward_blocked_unique", { playerEventId, ...ref });
  else log.warn("iee.event.reward_not_granted", { playerEventId, ...ref, state });
}
