import { createHash } from "node:crypto";
import { and, desc, eq, isNotNull } from "drizzle-orm";

import { gameRolls, moves, playerEvents, seasonPlayers, seasons } from "@/db/schema";
import { routeSections } from "@/lib/engine/board/route";
import { pickEventKey } from "@/lib/engine/iee/events";
import type { SeasonConfig } from "@/lib/engine/types";
import type { BiomeSlot } from "@/lib/engine/types/board";
import type { Locale } from "@/lib/i18n/config";
import { wheelTasks } from "@/lib/i18n/event-wheel";
import { getCurrentUser } from "@/lib/infrastructure/auth/session";
import { db } from "@/lib/infrastructure/db";
import { logEvent } from "@/lib/infrastructure/events";
import { isBotUsername } from "@/lib/shared/utils/bots";
import { GameLoopError } from "./errors";
import { parseSeasonConfig } from "./helpers";

type Db = typeof db | Parameters<Parameters<typeof db.transaction>[0]>[0];
const SOURCE = "event_wheel";
const POINTS = 2;

export type EventWheelState = {
  status: "ready" | "need_pass" | "claimed" | "pending";
  slot: BiomeSlot | null;
  options: { key: string; title: string; descriptionMd: string }[];
  points: number;
  token: string;
};

/** A pass earns a spin in the biome where the move ended, even after a later retreat. */
async function readWheel(tx: Db, playerId: string, config: SeasonConfig, locale: Locale) {
  const { board, iee } = config;
  if (!iee.enabled || !iee.milestones || !iee.routeChapters || board.loop) return null;
  const [[pass], history] = await Promise.all([
    tx.select({ id: moves.id, position: moves.toPosition }).from(moves)
      .innerJoin(gameRolls, and(eq(gameRolls.id, moves.gameRollId), eq(gameRolls.seasonPlayerId, moves.seasonPlayerId)))
      .where(and(eq(moves.seasonPlayerId, playerId), eq(gameRolls.status, "passed"), isNotNull(gameRolls.resolvedAt)))
      .orderBy(desc(gameRolls.resolvedAt), desc(moves.createdAt), desc(moves.id)).limit(1),
    tx.select({ key: playerEvents.eventKey, status: playerEvents.status }).from(playerEvents)
      .where(and(eq(playerEvents.seasonPlayerId, playerId), eq(playerEvents.source, SOURCE))),
  ]);
  const slot = pass ? routeSections(board.size, board.route)
    .find(({ start, end }) => start <= pass.position && pass.position < end)?.slot ?? null : null;

  // The key snapshots the spent biome even if the move reference is later cleared.
  // Colons keep these assignments separate from host-authored template slugs.
  const used = new Set(history.map(({ key }) => key.split(":")[2]));
  const options = wheelTasks(locale).filter(({ key }) => !used.has(key));
  const pending = history.some(({ status }) => status === "assigned" || status === "submitted");
  const claimed = history.some(({ key }) => key.startsWith(`wheel:${slot}:`));
  const status = pending ? "pending" : slot === null ? "need_pass" : claimed || !options.length ? "claimed" : "ready";
  const token = status === "ready" ? createHash("sha256")
    .update(JSON.stringify([playerId, pass.id, slot, POINTS, options])).digest("hex") : "";
  const state: EventWheelState = { status, slot, options, points: POINTS, token };
  return { state, moveId: pass?.id };
}

export async function getEventWheel(playerId: string, config: SeasonConfig, locale: Locale): Promise<EventWheelState | null> {
  return (await readWheel(db, playerId, config, locale))?.state ?? null;
}

export async function spinEventWheel(token: string, locale: Locale, rng: () => number) {
  const actor = await getCurrentUser();
  if (!actor) throw new GameLoopError("gameLoginRequired");
  if (isBotUsername(actor.username)) throw new GameLoopError("gameNotAllowed");
  const afterCommit: Array<() => Promise<void>> = [];
  const result = await db.transaction(async (tx) => {
    const [season] = await tx.select({ id: seasons.id, config: seasons.config }).from(seasons)
      .where(eq(seasons.status, "active")).for("share");
    if (!season) throw new GameLoopError("gameSeasonNotActive");
    // Serialize all draws for this player before reading the latest pass and prior spins.
    const [player] = await tx.select({ id: seasonPlayers.id, status: seasonPlayers.status }).from(seasonPlayers)
      .where(and(eq(seasonPlayers.seasonId, season.id), eq(seasonPlayers.playerId, actor.id))).for("update");
    if (!player) throw new GameLoopError("gameNotAllowed");
    if (player.status !== "active") throw new GameLoopError("gamePlayerNotActive");
    const offer = await readWheel(tx, player.id, parseSeasonConfig(season.config), locale);
    if (!offer?.moveId || offer.state.status !== "ready" || offer.state.token !== token) {
      throw new GameLoopError("ieeDecisionNotFound");
    }

    const { slot, options, points } = offer.state;
    const key = pickEventKey(options.map((task) => task.key), [], rng);
    const task = options.find((option) => option.key === key);
    if (!task) throw new GameLoopError("ieeDecisionNotFound");
    const owner = { seasonId: season.id, seasonPlayerId: player.id };
    const eventKey = `wheel:${slot}:${task.key}`;
    const [assigned] = await tx.insert(playerEvents).values({
      ...owner, source: SOURCE, sourceMoveId: offer.moveId, eventKey,
      eventTemplateId: null, title: task.title, descriptionMd: task.descriptionMd,
      requiresProof: true, dueAt: null, reward: { points },
    }).onConflictDoNothing().returning({ id: playerEvents.id });
    if (!assigned) throw new GameLoopError("ieeDecisionSettled");
    await logEvent({
      ...owner, eventType: "event_assigned",
      payload: { eventKey, title: task.title, playerEventId: assigned.id },
    }, { tx, afterCommit });
    return { key: task.key, id: assigned.id };
  });
  for (const announce of afterCommit) await announce();
  return result;
}
