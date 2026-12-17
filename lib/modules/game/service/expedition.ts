import { createHash } from "node:crypto";
import { and, eq, gte, inArray, isNotNull, lt, or } from "drizzle-orm";

import {
  eventTemplates, gameRolls, moves, playerEvents, seasonPlayers, seasons, users,
  type EventTemplate, type Season, type SeasonPlayer,
} from "@/db/schema";
import { expeditionLocations, type ExpeditionKind } from "@/lib/engine/board/expedition";
import { challengeStatus } from "@/lib/engine/iee/challenge-review";
import { parseEventReward, type EventReward } from "@/lib/engine/iee/events";
import type { SeasonConfig } from "@/lib/engine/types";
import { getCurrentUser } from "@/lib/infrastructure/auth/session";
import { db } from "@/lib/infrastructure/db";
import { logEvent } from "@/lib/infrastructure/events";
import { assignEvent } from "@/lib/modules/iee/repository/events";
import { isBotUsername } from "@/lib/shared/utils/bots";
import { GameLoopError } from "./errors";
import { parseSeasonConfig } from "./helpers";

type Db = typeof db | Parameters<Parameters<typeof db.transaction>[0]>[0];
type Run = Pick<Season, "id" | "status" | "startedAt">;
type Viewer = Pick<SeasonPlayer, "id" | "status">;

export type ExpeditionSite = {
  kind: ExpeditionKind;
  position: number;
  state: "hidden" | "open" | "completed";
  contributors: number;
  target: number;
  myStatus?: ReturnType<typeof challengeStatus>;
  canJoin?: boolean;
  unavailable?: boolean;
  offer?: Pick<EventTemplate, "title" | "descriptionMd" | "defaultDeadlineHours" | "requiresProof"> & {
    token: string;
    reward: EventReward;
  };
};

/** Match the exact preview, including its timer, even across a season reset or a template edit. */
function offerToken(season: Run, playerId: string, template: EventTemplate) {
  return createHash("sha256").update(JSON.stringify([
    season.id, season.startedAt, playerId, template.id, template.updatedAt, template.title,
    template.descriptionMd, template.requiresProof, template.defaultDeadlineHours, template.reward,
  ])).digest("hex");
}

/**
 * Discoveries follow confirmed passes. No exact roll, live position or new table is needed.
 * The private lookup and the accept transaction use exactly the same eligibility rules.
 */
async function readSites(
  tx: Db, season: Run, config: SeasonConfig, viewer: Viewer | undefined,
  surface: "board" | "hq" | "memory" | "join",
) {
  const locations = expeditionLocations(config);
  if (!locations.length) return [];
  const keys = locations.map((l) => l.key);
  const eligible = viewer && season.status === "active" && (viewer.status === "active" || viewer.status === "finished");
  const templates = tx.select().from(eventTemplates)
    .where(and(inArray(eventTemplates.key, keys), eq(eventTemplates.isActive, true)));
  const [passes, assignments, active] = await Promise.all([
    tx.selectDistinct({ username: users.username, from: moves.fromPosition, to: moves.toPosition })
      .from(moves)
      .innerJoin(gameRolls, and(eq(gameRolls.id, moves.gameRollId), eq(gameRolls.seasonPlayerId, moves.seasonPlayerId)))
      .innerJoin(seasonPlayers, eq(seasonPlayers.id, moves.seasonPlayerId))
      .innerJoin(users, eq(users.id, seasonPlayers.playerId))
      .where(and(eq(seasonPlayers.seasonId, season.id), eq(gameRolls.status, "passed"), isNotNull(gameRolls.resolvedAt),
        or(...locations.map(({ position }) => and(lt(moves.fromPosition, position), gte(moves.toPosition, position)))))),
    tx.select({
      playerId: playerEvents.seasonPlayerId, username: users.username, key: playerEvents.eventKey,
      source: playerEvents.source, status: playerEvents.status, dueAt: playerEvents.dueAt, submittedAt: playerEvents.submittedAt,
    }).from(playerEvents)
      .innerJoin(seasonPlayers, and(eq(seasonPlayers.id, playerEvents.seasonPlayerId), eq(seasonPlayers.seasonId, season.id)))
      .innerJoin(users, eq(users.id, seasonPlayers.playerId))
      .where(and(eq(playerEvents.seasonId, season.id), inArray(playerEvents.eventKey, keys))),
    !eligible || surface === "memory" ? [] : surface === "join" ? templates.for("share") : templates,
  ]);
  const now = new Date();
  return locations.map(({ kind, position, key, target }) => {
    const participants = assignments.filter((a) => a.key === key && a.source === "expedition" && !isBotUsername(a.username));
    const contributors = new Set(participants.filter((a) => a.status === "approved").map((a) => a.playerId)).size;
    // A surviving assignment also records discovery if the original pioneer leaves the roster.
    const discovered = participants.length > 0 || passes.some((p) => p.from < position && p.to >= position && !isBotUsername(p.username));
    const site: ExpeditionSite = {
      kind, position, target, contributors,
      state: contributors >= target ? "completed" : discovered ? "open" : "hidden",
    };
    const mine = participants.find((a) => a.playerId === viewer?.id);
    if (mine && (eligible || surface === "memory")) site.myStatus = challengeStatus(mine, now);
    const unassigned = eligible && discovered && surface !== "memory" &&
      !assignments.some((a) => a.key === key && a.playerId === viewer.id);
    const template = unassigned ? active.find((t) => t.key === key) : undefined;
    if (unassigned && !template) site.unavailable = true;
    if (template && viewer) {
      site.canJoin = true;
      if (surface === "hq" || surface === "join") {
        site.offer = {
          token: offerToken(season, viewer.id, template), title: template.title, descriptionMd: template.descriptionMd,
          requiresProof: template.requiresProof, defaultDeadlineHours: template.defaultDeadlineHours,
          reward: parseEventReward(template.reward),
        };
      }
    }
    return { site, template };
  });
}

export async function getExpeditionSites(
  season: Run, config: SeasonConfig, viewer?: Viewer, surface: "board" | "hq" | "memory" = "board",
): Promise<ExpeditionSite[]> {
  return (await readSites(db, season, config, viewer, surface)).map(({ site }) => site);
}

export async function joinExpedition(token: string): Promise<void> {
  const actor = await getCurrentUser();
  if (!actor) throw new GameLoopError("gameLoginRequired");
  if (isBotUsername(actor.username)) throw new GameLoopError("gameNotAllowed");
  const afterCommit: Array<() => Promise<void>> = [];
  await db.transaction(async (tx) => {
    const [season] = await tx.select().from(seasons).where(eq(seasons.status, "active")).for("share");
    if (!season) throw new GameLoopError("gameSeasonNotActive");
    const [player] = await tx.select({ id: seasonPlayers.id, status: seasonPlayers.status }).from(seasonPlayers)
      .where(and(eq(seasonPlayers.seasonId, season.id), eq(seasonPlayers.playerId, actor.id))).for("update");
    if (!player) throw new GameLoopError("gameNotAllowed");
    if (player.status !== "active" && player.status !== "finished") throw new GameLoopError("gamePlayerNotActive");
    const choices = await readSites(tx, season, parseSeasonConfig(season.config), player, "join");
    const match = choices.find(({ site }) => site.offer?.token === token);
    if (!match?.template) throw new GameLoopError("ieeExpeditionChanged");
    const owner = { seasonId: season.id, seasonPlayerId: player.id };
    const row = await assignEvent({ ...owner, template: match.template, source: "expedition" }, tx);
    if (!row) throw new GameLoopError("ieeDecisionSettled");
    await logEvent({
      ...owner, eventType: "event_assigned",
      payload: { eventKey: row.eventKey, title: row.title, playerEventId: row.id },
    }, { tx, afterCommit });
  });
  for (const announce of afterCommit) await announce();
}
