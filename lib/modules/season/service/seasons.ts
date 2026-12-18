import { and, eq, inArray, ne } from "drizzle-orm";
import { z } from "zod";

import { db } from "@/lib/infrastructure/db";
import {
  boardCells,
  boards,
  eventLog,
  gameRolls,
  ledgerEntries,
  playerEvents,
  moves,
  rerollRequests,
  seasons,
  seasonPlayers,
} from "@/db/schema";
import { getCurrentUser, isStaff } from "@/lib/infrastructure/auth/session";
import { getSeasonById } from "@/lib/modules/season/repository/seasons";
import { slugify } from "@/lib/shared/utils/slugify";
import { generateSeasonTitle } from "@/lib/shared/utils/season-names";
import { logAdminAction, logEvent } from "@/lib/infrastructure/events";
import { log } from "@/lib/infrastructure/logger";
import { notifySeasonParticipants } from "@/lib/modules/notifications/service";
import { BoardConfigSchema, DEFAULT_SEASON_CONFIG, SeasonConfigSchema, type SeasonConfig } from "@/lib/engine";
import { chapterLayoutChanged } from "@/lib/engine/board/milestones";
import { courseForks } from "@/lib/engine/board/forks";
import { expeditionChanged, expeditionConflict, expeditionKeys } from "@/lib/engine/board/expedition";
import {
  boardMatchesConfig,
  boardShapeChanged,
  generateBoardCells,
} from "@/lib/modules/catalog/pool/board-generator";

import { auditCatalogSave, saveSeasonCatalog, type CatalogSave } from "@/lib/modules/iee/catalog";
import { resetSeason as resetIeeState } from "@/lib/modules/iee/executor";
import { executionContext } from "@/lib/modules/iee/executor/context";
import { getEventTemplatesByKeys } from "@/lib/modules/iee/repository";

import { AdminError } from "./errors";
import { lighthouseSnapshot } from "./lighthouse";

async function requireStaff(): Promise<NonNullable<Awaited<ReturnType<typeof getCurrentUser>>>> {
  const user = await getCurrentUser();
  if (!user || !isStaff(user)) throw new AdminError("adminStaffRequired");
  return user;
}

async function ensureUniqueSlug(base: string): Promise<string> {
  const existing = await db.select({ slug: seasons.slug }).from(seasons).where(eq(seasons.slug, base)).limit(1);
  if (existing.length === 0) return base;
  for (let i = 2; i < 20; i++) {
    const candidate = `${base}-${i}`;
    const dup = await db.select({ slug: seasons.slug }).from(seasons).where(eq(seasons.slug, candidate)).limit(1);
    if (dup.length === 0) return candidate;
  }
  const suffix = Math.random().toString(36).slice(2, 6);
  return `${base}-${suffix}`;
}

export const createSeasonSchema = z.object({
  title: z.string().min(1).max(200),
  slug: z
    .string()
    .min(1)
    .max(100)
    .regex(/^[a-z0-9-]+$/, "slug: lowercase latin letters, digits, hyphens"),
  config: SeasonConfigSchema.optional(),
  cloneBoardFromSeasonId: z.string().uuid().optional(),
});

function submittedBoard(config: unknown): Record<string, unknown> {
  if (!config || typeof config !== "object" || !("board" in config)) return {};
  return config.board && typeof config.board === "object" ? config.board as Record<string, unknown> : {};
}

export async function createSeason(input: unknown): Promise<string> {
  const actor = await requireStaff();
  const raw = (typeof input === "object" && input !== null ? input : {}) as Record<string, unknown>;
  let title = typeof raw.title === "string" ? raw.title.trim() : "";
  const requestedSlug = typeof raw.slug === "string" ? raw.slug.trim().toLowerCase() : "";

  if (!title) {
    for (let attempt = 0; attempt < 5; attempt++) {
      const candidate = generateSeasonTitle();
      const candSlug = slugify(candidate);
      const exists = await db.select({ slug: seasons.slug }).from(seasons).where(eq(seasons.slug, candSlug)).limit(1);
      if (exists.length === 0) {
        title = candidate;
        break;
      }
    }
    if (!title) title = generateSeasonTitle();
  }

  let slug = requestedSlug || slugify(title);
  slug = slugify(slug);
  if (!slug) slug = slugify(title);
  slug = await ensureUniqueSlug(slug);

  const parsed = createSeasonSchema.parse({ ...raw, title, slug });
  if (parsed.config) await validateExpedition(parsed.config);
  const created = await db.transaction(async (tx) => {
    const source = parsed.cloneBoardFromSeasonId
      ? await tx.query.seasons.findFirst({ where: eq(seasons.id, parsed.cloneBoardFromSeasonId) })
      : undefined;
    const sourceBoard = source && await tx.query.boards.findFirst({ where: eq(boards.seasonId, source.id) });
    const sourceCells = sourceBoard
      ? await tx.select().from(boardCells).where(eq(boardCells.boardId, sourceBoard.id)).orderBy(boardCells.position)
      : null;
    let config = parsed.config;
    if (source) {
      const sourceSettings = BoardConfigSchema.parse(submittedBoard(source.config));
      const base = config ?? DEFAULT_SEASON_CONFIG;
      // Only the board is cloned. A missing source board still supplies its visual settings.
      const inherited = sourceCells ? sourceSettings : { visualTheme: sourceSettings.visualTheme, route: sourceSettings.route };
      config = { ...base, board: BoardConfigSchema.parse({
        ...inherited, ...submittedBoard(raw.config),
        ...(sourceCells?.length ? { size: sourceCells.length } : {}),
        regenerateOnSave: false,
      }) };
    }
    if (config) validateForks(config.board);
    const [season] = await tx
      .insert(seasons)
      .values({ slug: parsed.slug, title: parsed.title, config: config ?? {} })
      .returning({ id: seasons.id });

    const [newBoard] = await tx.insert(boards).values({ seasonId: season!.id }).returning({ id: boards.id });
    const cells = sourceCells ?? generateBoardCells(config ?? DEFAULT_SEASON_CONFIG);
    if (cells.length) {
      await tx.insert(boardCells).values(cells.map(({ position, cellType, label, config: cellConfig }) => ({
        boardId: newBoard!.id, position, cellType, label, config: cellConfig,
      })));
    }
    return season!;
  });

  await logAdminAction({
    actorId: actor.id,
    actionType: "season_created",
    targetType: "season",
    targetId: created.id,
    payload: { title: parsed.title, slug: parsed.slug },
  });
  log.info("season.create.persisted", { actorId: actor.id, seasonId: created.id });
  return created.id;
}

const statusTransitions: Record<string, string[]> = {
  draft: ["active", "archived"],
  active: ["paused", "finished"],
  paused: ["active", "finished"],
  finished: ["archived"],
  archived: [],
};

export async function changeSeasonStatus(
  seasonId: string,
  newStatus: "draft" | "active" | "paused" | "finished" | "archived",
): Promise<void> {
  const actor = await requireStaff();
  const afterCommit: Array<() => Promise<void>> = [];
  const launched = await db.transaction(async (tx) => {
    // Serialize transitions so two staff requests cannot both start the same draft.
    const [season] = await tx.select().from(seasons).where(eq(seasons.id, seasonId)).for("update");
    if (!season) {
      log.debug("season.status_change.season_not_found", { actorId: actor.id, seasonId });
      throw new AdminError("adminSeasonNotFound");
    }
    if (!statusTransitions[season.status]!.includes(newStatus)) {
      log.debug("season.status_change.invalid_transition", { actorId: actor.id, seasonId, from: season.status, to: newStatus });
      throw new AdminError("adminInvalidTransition", { from: season.status, to: newStatus });
    }
    if (newStatus === "active") {
      const [active] = await tx.select({ id: seasons.id, title: seasons.title }).from(seasons).where(and(eq(seasons.status, "active"), ne(seasons.id, seasonId))).limit(1);
      if (active) {
        log.debug("season.status_change.active_blocked", { actorId: actor.id, seasonId, activeSeasonId: active.id });
        throw new AdminError("adminActiveSeasonExists", { title: active.title });
      }
    }
    const starting = season.status === "draft" && newStatus === "active";
    await tx.update(seasons).set({
      status: newStatus,
      ...(starting && { startedAt: new Date() }),
      ...(newStatus === "finished" && { finishedAt: new Date() }),
    }).where(eq(seasons.id, seasonId));
    await logAdminAction({
      actorId: actor.id,
      actionType: `season_status_${newStatus}`,
      targetType: "season",
      targetId: seasonId,
      payload: { from: season.status, to: newStatus },
    }, { tx, afterCommit });
    if (!starting) return null;

    const parsed = SeasonConfigSchema.safeParse(season.config);
    const config = parsed.success ? parsed.data : DEFAULT_SEASON_CONFIG;
    await tx.update(seasonPlayers).set({
      position: 0, balancePoints: config.points.startingBalance, streakPass: 0, streakDrop: 0,
    }).where(eq(seasonPlayers.seasonId, seasonId));
    const payload = await lighthouseSnapshot(tx, seasonId, config);
    await logEvent({ seasonId, eventType: "season_started", payload }, { tx, afterCommit });
    return season;
  });
  for (const announce of afterCommit) await announce();
  if (launched) {
    log.info("season.started", { actorId: actor.id, seasonId });
    await notifySeasonParticipants(seasonId, "season_started", {
      seasonId,
      seasonSlug: launched.slug,
      seasonTitle: launched.title,
    }).catch((error) => log.error("notifications.season_started.failed", { seasonId, err: error instanceof Error ? error : undefined }));
  }
  log.info("season.status_change.persisted", { actorId: actor.id, seasonId, newStatus });
}

export async function resetSeason(seasonId: string): Promise<void> {
  const actor = await requireStaff();
  const season = await getSeasonById(seasonId);
  if (!season) {
    log.debug("season.reset.season_not_found", { actorId: actor.id, seasonId });
    throw new AdminError("adminSeasonNotFound");
  }
  const activeRow = await db.select({ id: seasons.id, title: seasons.title }).from(seasons).where(and(eq(seasons.status, "active"), ne(seasons.id, seasonId))).limit(1);
  if (activeRow[0]) {
    log.debug("season.reset.active_blocked", { actorId: actor.id, seasonId, activeSeasonId: activeRow[0].id });
    throw new AdminError("adminActiveSeasonExists", { title: activeRow[0].title });
  }
  const parsed = SeasonConfigSchema.safeParse(season.config);
  const cfg = parsed.success ? parsed.data : (await import("@/lib/engine")).DEFAULT_SEASON_CONFIG;
  const startingBalance = cfg.points.startingBalance ?? 0;
  const afterCommit: Array<() => Promise<void>> = [];

  await db.transaction(async (tx) => {
    // IEE runtime state: participants are UPDATEd rather than deleted below, so
    // ON DELETE CASCADE never fires here — clear it explicitly, roster or not.
    // Items and effects go through the executor, which also wipes the season's
    // journal and opens the new one with the reset.
    await resetIeeState(
      await executionContext({ tx, seasonId, config: cfg.iee, seasonRollSeq: 0, actorUserId: actor.id }),
    );
    const players = await tx.select({ id: seasonPlayers.id }).from(seasonPlayers).where(eq(seasonPlayers.seasonId, seasonId));
    const ids = players.map((p) => p.id);
    if (ids.length > 0) {
      await tx.delete(rerollRequests).where(inArray(rerollRequests.seasonPlayerId, ids));
      await tx.delete(ledgerEntries).where(inArray(ledgerEntries.seasonPlayerId, ids));
      await tx.delete(playerEvents).where(inArray(playerEvents.seasonPlayerId, ids));
      await tx.delete(moves).where(inArray(moves.seasonPlayerId, ids));
      await tx.delete(gameRolls).where(inArray(gameRolls.seasonPlayerId, ids));
      await tx.delete(eventLog).where(eq(eventLog.seasonId, seasonId));
      await tx.update(seasonPlayers).set({ position: 0, balancePoints: startingBalance, streakPass: 0, streakDrop: 0, rerollsUsed: 0, rollSeq: 0, status: "active" }).where(eq(seasonPlayers.seasonId, seasonId));
    } else {
      await tx.delete(eventLog).where(eq(eventLog.seasonId, seasonId));
    }
    await tx.update(seasons).set({ status: "active", startedAt: new Date(), finishedAt: null }).where(eq(seasons.id, seasonId));
    const snapshot = await lighthouseSnapshot(tx, seasonId, cfg);
    await logAdminAction({ actorId: actor.id, actionType: "season_reset", targetType: "season", targetId: seasonId }, { tx, afterCommit });
    await logEvent({ seasonId, eventType: "season_reset", payload: { by: actor.id, ...snapshot } }, { tx, afterCommit });
  });
  for (const announce of afterCommit) await announce();
  log.info("season.reset.persisted", { actorId: actor.id, seasonId });
}

/** Changing the road graph would move runners between lanes and invalidate queued passes. */
function validateForks(board: SeasonConfig["board"], launched?: SeasonConfig["board"]) {
  if ((board.crossroads && (board.bypasses || !courseForks(board).length)) ||
      (launched && (!!board.crossroads !== !!launched.crossroads ||
        (launched.crossroads && (launched.size !== board.size || launched.loop !== board.loop))))) {
    throw new AdminError("adminForksLocked");
  }
}

/** A retired assignment keeps its snapshot. Only new reservations must still be offered. */
async function validateExpedition(config: SeasonConfig, previous?: SeasonConfig) {
  if (expeditionConflict(config)) throw new AdminError("adminExpeditionPool");
  const reserved = previous ? expeditionKeys(previous) : [];
  const added = expeditionKeys(config).filter((key) => !reserved.includes(key));
  if (added.length && (await getEventTemplatesByKeys(added)).length !== added.length) {
    throw new AdminError("adminExpeditionPool");
  }
}

/** Keys the season's challenges hand out — its catalog must play them (spec §4.2). */
async function rewardSlugs(eventKeys: readonly string[]): Promise<string[]> {
  const out = new Set<string>();
  for (const tpl of await getEventTemplatesByKeys(eventKeys)) {
    const reward = (tpl.reward ?? {}) as { itemKey?: string; effectKey?: string };
    if (reward.itemKey) out.add(reward.itemKey);
    if (reward.effectKey) out.add(reward.effectKey);
  }
  return [...out];
}

/**
 * Saves the season wizard: the config and, when the form carries it, the
 * season's catalog (spec §4.2) — in one transaction, so a season never plays
 * a config with a catalog it was not saved with.
 */
export async function updateSeasonSettings(input: {
  seasonId: string;
  config: unknown;
  rulesMd?: string | null;
  /** The catalog rows as the wizard submitted them; absent = leave the catalog alone. */
  catalog?: unknown;
}): Promise<void> {
  const actor = await requireStaff();
  let config = SeasonConfigSchema.parse(input.config);
  if (config.gamePool.source !== "catalog" && config.gamePool.provider === "internal") {
    throw new AdminError("adminGamePoolProviderRequired");
  }
  // A payload that never mentions `iee` must not wipe the season's pool:
  // SeasonConfigSchema would fill in the empty default and the whole config is
  // replaced below. Absent means "leave it alone", not "clear it".
  const rawInput = input.config as Record<string, unknown> | null;
  const ieeOmitted =
    typeof rawInput !== "object" || rawInput === null || !("iee" in rawInput);
  const rawBoard = submittedBoard(rawInput);
  const themeOmitted = !("visualTheme" in rawBoard);
  const routeOmitted = !("route" in rawBoard);
  const catalogSave = await db.transaction(async (tx): Promise<CatalogSave | null> => {
    const [before] = await tx
      .select({ status: seasons.status, config: seasons.config })
      .from(seasons)
      .where(eq(seasons.id, input.seasonId))
      .limit(1).for("update");

    const previous = before && SeasonConfigSchema.safeParse(before.config);
    if (previous?.success) {
      const old = previous.data;
      config = { ...config, board: {
        ...config.board,
        ...(themeOmitted && { visualTheme: old.board.visualTheme }),
        ...(routeOmitted && old.board.route && { route: old.board.route }),
      }, ...(ieeOmitted && { iee: old.iee }) };
      if (before.status !== "draft" && chapterLayoutChanged(old, config)) {
        throw new AdminError("adminChaptersLocked");
      }
      if (before.status !== "draft" && expeditionChanged(old, config)) {
        throw new AdminError("adminExpeditionLocked");
      }
    }
    validateForks(config.board, before?.status === "draft" ? undefined : previous?.success ? previous.data.board : DEFAULT_SEASON_CONFIG.board);
    await validateExpedition(config, previous?.success ? previous.data : undefined);

    await tx.update(seasons).set({ config, ...(input.rulesMd !== undefined ? { rulesMd: input.rulesMd } : {}) }).where(eq(seasons.id, input.seasonId));

    const saved =
      input.catalog === undefined
        ? null
        : await saveSeasonCatalog(tx, input.seasonId, input.catalog, {
            requiredSlugs: await rewardSlugs([...config.iee.events, ...expeditionKeys(config)]),
          });

    const [existingBoard] = await tx.select().from(boards).where(eq(boards.seasonId, input.seasonId)).limit(1);
    let boardId = existingBoard?.id;

    // A draft season is still being set up, so its layout follows the config
    // automatically. A season that has already started keeps its board unless
    // the admin explicitly asks to regenerate — players stand on those cells.
    let autoRegenerate = false;
    if (before?.status === "draft") {
      const prevBoard = previous?.success ? previous.data.board : null;
      const preserveLayout = prevBoard && (prevBoard.visualTheme !== config.board.visualTheme ||
        JSON.stringify(prevBoard.route) !== JSON.stringify(config.board.route) ||
        !!prevBoard.bypasses !== !!config.board.bypasses);
      if (boardShapeChanged(prevBoard, config.board)) {
        autoRegenerate = true;
      } else if (boardId && !preserveLayout) {
        const rows = await tx.select({ cellType: boardCells.cellType }).from(boardCells).where(eq(boardCells.boardId, boardId));
        autoRegenerate = !boardMatchesConfig(config, rows.map((r) => r.cellType));
      } else if (!boardId) {
        autoRegenerate = true;
      }
    }

    if (config.board.regenerateOnSave || autoRegenerate) {
      if (!boardId) {
        const [created] = await tx.insert(boards).values({ seasonId: input.seasonId }).returning({ id: boards.id });
        boardId = created!.id;
      }
      await tx.delete(boardCells).where(eq(boardCells.boardId, boardId));
      const cells = generateBoardCells(config);
      if (cells.length > 0) {
        await tx.insert(boardCells).values(cells.map((c) => ({ boardId: boardId!, position: c.position, cellType: c.cellType, label: c.label, config: c.config })));
      }
      if (config.board.regenerateOnSave) {
        const withoutRegen = { ...config, board: { ...config.board, regenerateOnSave: false } };
        await tx.update(seasons).set({ config: withoutRegen }).where(eq(seasons.id, input.seasonId));
      }
    }
    return saved;
  });
  log.info("season.settings.update.persisted", { actorId: actor.id, seasonId: input.seasonId });
  await logAdminAction({ actorId: actor.id, actionType: "season_settings_updated", targetType: "season", targetId: input.seasonId, payload: { config } });
  if (catalogSave) await auditCatalogSave(actor.id, input.seasonId, catalogSave);
}
