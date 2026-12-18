import { composeInventory, inspectablePlayers } from "@/components/dashboard/compose-inventory";
import type { Season } from "@/db/schema";
import { resolveBoardTheme } from "@/lib/engine/config/board-theme";
import { getCurrentUser, isStaff } from "@/lib/infrastructure/auth/session";
import { parseSeasonConfig } from "@/lib/modules/game/service/helpers";
import { boardObjectsBySeason, effectBadgesBySeason } from "@/lib/modules/iee/repository";
import { getSeasonRegistry } from "@/lib/modules/iee/registry";
import { getActiveRolls, getLeaderboard, getSeasonStats } from "@/lib/modules/season/repository/players";
import { getBoardCells, getMainBoard } from "@/lib/modules/season/repository/seasons";
import { getMilestoneProgress } from "@/lib/modules/season/repository/milestones";
import { getLighthouseProgress } from "@/lib/modules/season/service/lighthouse";
import { getExpeditionSites } from "@/lib/modules/game/service/expedition";
import { isBotUsername } from "@/lib/shared/utils/bots";
import { availableStops } from "@/lib/modules/game/service/tactical-stops";
import { tacticalStopsEnabled } from "@/lib/engine/board/tactical-stops";
import type { BoardCharacterProps } from "./BoardCharacter";
import type { BoardPlayer, BoardRoll } from "./board-view";
import { passRules } from "./field/plan";
import { cellGuideSettings } from "./cell-guide";

/** Preview and empty screens still offer account navigation, without session details. */
export async function getBoardViewer(): Promise<BoardCharacterProps["viewer"]> {
  const user = await getCurrentUser();
  if (!user) return null;
  const { id, username, displayName, avatarUrl } = user;
  return { id, username, displayName, avatarUrl, isStaff: isStaff(user) };
}

/** Both public routes display the same positions, seasonal rules and participant identities. */
export async function getBoardScreen(season: Season, requestedCell?: string | string[]) {
  const board = await getMainBoard(season.id);
  if (!board) return { state: "no-board" } as const;
  const cells = await getBoardCells(board.id);
  if (!cells.length) return { state: "no-cells" } as const;

  const [leaderboard, activeRolls, stats, registry, viewer] = await Promise.all([
    getLeaderboard(season.id), getActiveRolls(season.id), getSeasonStats(season.id),
    getSeasonRegistry(season.id), getBoardViewer(),
  ]);
  const config = parseSeasonConfig(season.config);
  const participant = viewer ? leaderboard.find((p) => p.playerId === viewer.id) : undefined;
  const currentRoll = participant && activeRolls.find((r) => r.username === participant.username);
  const bagsEnabled = season.status === "active" && config.iee.enabled;
  const inspectable = bagsEnabled ? inspectablePlayers(leaderboard, participant) : new Set<string>();
  const [effects, objects, milestones, lighthouse, stops, sites, inventory] = await Promise.all([
    effectBadgesBySeason(season.id, registry), boardObjectsBySeason(season.id, registry),
    getMilestoneProgress(config, participant?.id),
    getLighthouseProgress(season.id, config, participant?.id),
    participant && tacticalStopsEnabled(config) ? availableStops(participant.id) : undefined,
    getExpeditionSites(season, config, participant && !isBotUsername(participant.username) ? participant : undefined),
    bagsEnabled && participant ? composeInventory({
      seasonId: season.id, holder: participant, players: leaderboard, inspectable,
      iee: config.iee, registry, hasOpenRoll: !!currentRoll,
    }) : undefined,
  ]);
  const character: BoardCharacterProps = {
    viewer,
    participant: participant && {
      status: participant.status,
      position: participant.position,
      balancePoints: participant.balancePoints,
      finish: cells.length - 1,
      gameTitle: currentRoll?.gameTitle ?? null,
      effects: effects.get(participant.id) ?? [],
      inventory: inventory?.panel,
    },
  };
  const players: BoardPlayer[] = leaderboard.map((row) => ({
    seasonPlayerId: row.id,
    username: row.username,
    displayName: row.displayName,
    avatarUrl: row.avatarUrl,
    lastSeenAt: row.lastSeenAt?.toISOString() ?? null,
    position: row.position,
    balancePoints: row.balancePoints,
    status: row.status,
    streakPass: row.streakPass,
    streakDrop: row.streakDrop,
    rerollsUsed: row.rerollsUsed,
    effects: effects.get(row.id) ?? [],
    canInspectInventory: inspectable.has(row.id),
  }));
  const rolls: BoardRoll[] = activeRolls.map((r) => ({
    username: r.username,
    displayName: r.displayName,
    avatarUrl: r.avatarUrl,
    lastSeenAt: r.lastSeenAt?.toISOString() ?? null,
    gameTitle: r.gameTitle,
    platform: r.platform,
    rolledAt: r.rolledAt.toISOString(),
    status: r.status,
    coverUrl: r.coverUrl,
    genres: r.genres ?? [],
    metacritic: r.metacritic,
    releasedAt: r.releasedAt?.toISOString() ?? null,
    description: r.description,
    playtimeHours: r.playtimeHours,
    externalSource: r.externalSource,
  }));
  const requested = typeof requestedCell === "string" && /^\d+$/.test(requestedCell)
    ? Number(requestedCell) : null;
  const initialPosition = cells.find((c) => c.position === requested)?.position;
  return {
    state: "ready",
    boardId: board.id,
    props: {
      seasonId: season.id, cells, players, rolls, stats, objects, milestones, lighthouse, sites, character,
      seasonStartedAt: season.status === "active" ? season.startedAt?.toISOString() ?? null : null,
      loop: config.board.loop,
      route: config.board.route,
      cellSettings: cellGuideSettings(config),
      rules: passRules(config, !!stops?.length, !!currentRoll?.maxDifficulty),
      rulesHref: `/seasons/${encodeURIComponent(season.slug)}/rules`,
      theme: resolveBoardTheme(season.config),
      focusPlayerId: participant?.id,
      initialPosition,
    },
  } as const;
}
