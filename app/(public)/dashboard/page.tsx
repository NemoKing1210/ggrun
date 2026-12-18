import type { Metadata } from "next";
import {
  ArrowPathIcon,
  ArrowRightIcon,
  BookOpenIcon,
  BanknotesIcon,
  CheckCircleIcon,
  FireIcon,
  FlagIcon,
  MapIcon,
  MapPinIcon,
  TrophyIcon,
} from "@heroicons/react/24/outline";
import Link from "next/link";
import { redirect } from "next/navigation";

import RollCard, { type GameSummary } from "@/components/dashboard/RollCard";
import { composeInventory, inspectablePlayers } from "@/components/dashboard/compose-inventory";
import { InventoryLauncher } from "@/components/dashboard/InventoryLauncher";
import { passRules } from "@/components/board/field/plan";
import { bypassForPlayer } from "@/lib/engine/board/bypass";
import { forkForPlayer } from "@/lib/engine/board/fork-choice";
import { DecisionPanel, type DecisionCard } from "@/components/dashboard/DecisionPanel";
import { GameChoicePanel, type GameChoiceCard } from "@/components/dashboard/GameChoicePanel";
import { ReactionPanel, type ReactionWindowCard } from "@/components/dashboard/ReactionPanel";
import { DecisionsLiveRefresh } from "@/components/realtime/decisions-live";
import { ChallengesPanel, type ChallengeRow } from "@/components/dashboard/ChallengesPanel";
import { EventWheel } from "@/components/dashboard/EventWheel";
import { getEventWheel } from "@/lib/modules/game/service/event-wheel";
import { difficultyChallengeEnabled } from "@/lib/engine/board/difficulty-challenge";
import { MilestoneChoice } from "@/components/dashboard/MilestoneChoice";
import { getMilestoneOffer } from "@/lib/modules/game/service/milestone-offers";
import { getMilestoneProgress } from "@/lib/modules/season/repository/milestones";
import { getLighthouseProgress } from "@/lib/modules/season/service/lighthouse";
import { availableStops } from "@/lib/modules/game/service/tactical-stops";
import { tacticalStopsEnabled } from "@/lib/engine/board/tactical-stops";
import { challengeStatus } from "@/lib/engine/iee/challenge-review";
import { GamesHistory } from "@/components/dashboard/GamesHistory";
import { SeasonMoments } from "@/components/profile/SeasonMoments";
import { getPersonalSeasonRecord } from "@/lib/modules/player/service/season-moments";
import { getExpeditionSites } from "@/lib/modules/game/service/expedition";
import { expeditionLocations } from "@/lib/engine/board/expedition";
import { ExpeditionPanel } from "@/components/board/ExpeditionPanel";
import { LiveBadge, LiveFlash, SeasonLiveRefresh } from "@/components/realtime/season-live";
import { AvatarBadge } from "@/components/ui/AvatarBadge";
import { DashboardAdventure } from "@/components/dashboard/DashboardAdventure";
import { withCurrentGames } from "@/components/board/adventure/current-games";
import { cellGuideSettings } from "@/components/board/cell-guide";
import { SeasonJoinGuide } from "@/components/landing/SeasonJoinGuide";
import { PlayerTime } from "@/components/ui/PlayerTime";
import { EmptyState, PageHeader } from "@/components/ui/page-header";
import { PageContainer } from "@/components/ui/PageContainer";
import { BotBadge } from "@/components/ui/BotBadge";
import { isBotUsername } from "@/lib/shared/utils/bots";
import { StatusBadge } from "@/components/ui/status";
import { getCurrentUser } from "@/lib/infrastructure/auth/session";
import { getGamePeers, getOwnTips } from "@/lib/modules/player/repository/game-tips";
import {
  getCatalogPreview,
  getOpenRoll,
  getApprovedRerollForRoll,
  getPendingRerollForPlayer,
  getPendingCompletionForPlayer,
  getRecentRolls,
  getRejectedCompletionForRoll,
} from "@/lib/modules/catalog/repository";
import { canReroll, SeasonConfigSchema } from "@/lib/engine";
import {
  boardObjectsBySeason,
  getEventTemplatesByKeys,
  getPlayerEvents,
  listRollConditions,
} from "@/lib/modules/iee/repository";
import { getSeasonRegistry } from "@/lib/modules/iee/registry";
import { decisionView, reactionWindowView } from "@/lib/modules/iee/decisions";
import { offeredGames, type GameChoiceContext } from "@/lib/modules/iee/executor";
import { getActiveRolls, getLastSeasonResult, getLeaderboard, getPlayerMoves, getSeasonPlayerForUser } from "@/lib/modules/season/repository/players";
import {
  getActiveSeason,
  getBoardCells,
  getMainBoard,
} from "@/lib/modules/season/repository/seasons";
import { getT } from "@/lib/i18n/server";
import { format } from "@/lib/i18n/format";
import { resolveBoardTheme } from "@/lib/engine/config/board-theme";
function StatTile({
  label,
  value,
  accent,
  icon: Icon,
}: {
  label: string;
  value: string;
  accent?: boolean;
  icon: React.ComponentType<{ className?: string }>;
}) {
  return (
    <div className="flex h-full min-w-0 flex-col justify-between px-1.5 py-1.5 sm:px-3">
      <div className="flex items-center gap-1 font-mono text-[10px] uppercase leading-tight text-dim sm:tracking-wide">
        <Icon className="size-3.5 shrink-0" aria-hidden />
        <span className="min-w-0 [overflow-wrap:anywhere]">{label}</span>
      </div>
      <div className={`ammo-counter mt-1 text-lg leading-none ${accent ? "text-amber" : "text-foreground"}`}>
        {value}
      </div>
    </div>
  );
}

async function PreviousSeason({ userId, username }: { userId: string; username: string }) {
  const last = await getLastSeasonResult(userId);
  if (!last) return null;
  const { t } = await getT();
  return (
    <section className="hud-card mt-4 flex flex-wrap items-center justify-between gap-4 p-4">
      <div>
        <p className="text-sm text-dim">{t.profile.route.previous}</p>
        <h2 className="font-display text-xl">{last.title}</h2>
        <p className="text-sm text-zinc-300">
          {format(t.profile.memory.lastCell, { position: last.position })}
          {" · "}{format(t.profile.memory.moments.total, { count: last.passed })}
        </p>
      </div>
      <Link href={`/players/${encodeURIComponent(username)}?run=${encodeURIComponent(last.slug)}#season-memory`}
        className="hud-btn hud-btn-primary inline-flex min-h-11 items-center gap-2">
        {t.core.dashboard.seasonMemory}<ArrowRightIcon className="size-4" aria-hidden />
      </Link>
    </section>
  );
}

export async function generateMetadata(): Promise<Metadata> {
  const { t } = await getT();
  return { title: t.core.dashboard.metaTitle };
}

export default async function DashboardPage() {
  const user = await getCurrentUser();
  if (!user) redirect("/login");
  const { locale, t } = await getT();

  const season = await getActiveSeason();
  if (!season) {
    return (
      <PageContainer>
        <PageHeader title={t.core.dashboard.heading} />
        <EmptyState
          action={
            <Link className="hud-btn inline-flex min-h-11 items-center gap-2" href="/seasons">
              {t.core.nav.seasons}<ArrowRightIcon className="size-4" aria-hidden />
            </Link>
          }
        >
          {t.core.dashboard.noActiveSeason}
        </EmptyState>
        <PreviousSeason userId={user.id} username={user.username} />
      </PageContainer>
    );
  }

  const seasonPlayer = await getSeasonPlayerForUser(season.id, user.id);
  if (!seasonPlayer) {
    return (
      <PageContainer>
        <PageHeader
          kicker={format(t.core.common.seasonKicker, { season: season.title })}
          title={t.core.dashboard.heading}
          right={
            <StatusBadge
              kind="season"
              status={season.status}
              label={t.core.seasonStatuses[season.status]}
            />
          }
        />
        <SeasonJoinGuide username={user.username} seasonSlug={season.slug} />
        <PreviousSeason userId={user.id} username={user.username} />
      </PageContainer>
    );
  }

  const seasonConfig = SeasonConfigSchema.safeParse(season.config);
  const [
    openRoll,
    pendingReroll,
    pendingCompletion,
    lastMoves,
    recentRolls,
    board,
    catalogPreview,
    boardPlayers,
    boardRolls,
    tips,
    { moments },
  ] = await Promise.all([
    getOpenRoll(seasonPlayer.id),
    getPendingRerollForPlayer(seasonPlayer.id),
    getPendingCompletionForPlayer(seasonPlayer.id),
    getPlayerMoves(seasonPlayer.id, 12),
    getRecentRolls(seasonPlayer.id, 12),
    getMainBoard(season.id),
    getCatalogPreview(20),
    getLeaderboard(season.id),
    getActiveRolls(season.id),
    getOwnTips(user.id, season.id),
    getPersonalSeasonRecord(seasonPlayer.id, !seasonConfig.success || seasonConfig.data.board.loop),
  ]);
  const iee = seasonConfig.success ? seasonConfig.data.iee : null;
  const beforeFirstDraw = !openRoll && !recentRolls.length && seasonPlayer.rollSeq === 0;
  const opening = beforeFirstDraw && iee?.enabled && iee.challengeOnFirstRoll && iee.events.length > 0;
  const pin = opening && iee.firstRollEvent;
  const [approvedReroll, rollConditions, peers, [opener], rejectedCompletion] = await Promise.all([
    openRoll ? getApprovedRerollForRoll(openRoll.id) : null,
    listRollConditions([...(openRoll ? [openRoll.id] : []), ...recentRolls.map((r) => r.id)]),
    openRoll?.game && seasonPlayer.status === "active" && !isBotUsername(user.username) ? getGamePeers(user.id, openRoll.id) : [],
    pin && iee.events.includes(pin) ? getEventTemplatesByKeys([pin]) : [],
    openRoll ? getRejectedCompletionForRoll(openRoll.id) : null,
  ]);
  const conditionsOf = (rollId: string) => (rollConditions.get(rollId) ?? []).map((c) => ({ id: c.id, text: c.text, from: c.from }));

  // --- items, statuses and who they may be aimed at -------------------------
  const inStandings = seasonPlayer.status === "active" || seasonPlayer.status === "finished";
  const registry = await getSeasonRegistry(season.id);
  const inspectable = iee?.enabled ? inspectablePlayers(boardPlayers, seasonPlayer) : new Set<string>();
  const playing = season.status === "active" && seasonPlayer.status === "active" && !isBotUsername(user.username);
  const [inventory, playerEvents, milestones, offer, lighthouse, stops, sites, wheel] = iee?.enabled
    ? await Promise.all([
        composeInventory({
          seasonId: season.id, holder: seasonPlayer, players: boardPlayers, inspectable, iee, registry, hasOpenRoll: !!openRoll,
        }),
        getPlayerEvents(seasonPlayer.id),
        seasonConfig.success ? getMilestoneProgress(seasonConfig.data, seasonPlayer.id) : undefined,
        seasonConfig.success && inStandings ? getMilestoneOffer(seasonPlayer.id, seasonConfig.data) : null,
        seasonConfig.success ? getLighthouseProgress(season.id, seasonConfig.data, seasonPlayer.id) : undefined,
        seasonConfig.success && tacticalStopsEnabled(seasonConfig.data) ? availableStops(seasonPlayer.id) : undefined,
        seasonConfig.success ? getExpeditionSites(season, seasonConfig.data, isBotUsername(user.username) ? undefined : seasonPlayer, "hq") : [],
        seasonConfig.success && playing ? getEventWheel(seasonPlayer.id, seasonConfig.data, locale) : null,
      ])
    : [null, [], undefined, null, undefined, undefined, [], null];
  const pendingDecisions = inventory?.pendingDecisions ?? [];
  const heldItems = inventory?.panel.items ?? [];

  // The season's entries as the client sees them (spec §8): names, rule text
  // with this season's numbers, glyphs. A reward only stores keys, so the
  // challenge list looks its names up here too.
  const views = registry.viewsByKey();
  const namesOf = (kind: "item" | "effect") =>
    Object.fromEntries(
      Object.values(views)
        .filter((v) => v.kind === kind)
        .map((v) => [v.key, v.name[locale]]),
    );
  const itemNames = namesOf("item");
  const effectNames = namesOf("effect");
  const challengeTime = new Date();
  const locations = seasonConfig.success ? expeditionLocations(seasonConfig.data) : [];
  const challenges: ChallengeRow[] = playerEvents.map((e) => ({
    id: e.id,
    expedition: e.source === "expedition" ? locations.find(({ key }) => key === e.eventKey)?.kind : undefined,
    chapter: milestones?.chapters?.find(({ challengeId }) => challengeId === e.id),
    title: e.title,
    descriptionMd: e.descriptionMd,
    status: challengeStatus(e, challengeTime),
    submittedAt: e.submittedAt?.toISOString(),
    requiresProof: e.requiresProof,
    proof: e.proof,
    adminNote: e.adminNote,
    dueAt: e.dueAt ? e.dueAt.toISOString() : null,
    reward: (e.reward ?? {}) as ChallengeRow["reward"],
  }));

  // The choices waiting for the player (spec §7.6), and the bonus items they choose among — what they hold now.
  const decisionCards: DecisionCard[] = pendingDecisions.flatMap((row) => {
    const view = decisionView(row);
    if (!view) return [];
    const asker = view.revisionId ? registry.instanceView(view.revisionId) : null;
    return [
      {
        id: view.id,
        name: view.name,
        ruleText: asker?.ruleText ?? null,
        then: view.then,
        count: view.count,
        orKeep: view.orKeep,
        defaultChoice: view.defaultChoice,
      },
    ];
  });
  const decisionItems = heldItems.flatMap(({ id, view }) => view.character === "bonus" ? [{ id, view }] : []);
  // A turn paused for the player's reaction (spec §7.4): the throw, and the items it offers as they are held now.
  const reactionCards: ReactionWindowCard[] = pendingDecisions.flatMap((row) => {
    const view = reactionWindowView(row);
    if (!view) return [];
    const offers = view.offers.flatMap((o) => {
      const entry = heldItems.find((i) => i.id === o.instanceId)?.view;
      return entry ? [{ instanceId: o.instanceId, view: entry }] : [];
    });
    return [{ id: view.id, outcome: view.outcome, faces: view.faces, result: view.result, from: view.from, to: view.to, offers }];
  });

  // A choice of games waiting for the player (wave C, spec §7.12): the games as they were offered.
  const choiceCard: GameChoiceCard | null =
    pendingDecisions.flatMap((row): GameChoiceCard[] => {
      if (row.kind !== "game_choice") return [];
      const context = row.context as Partial<GameChoiceContext>;
      return [{ id: row.id, games: offeredGames(row), origin: context.origin ?? "roll", itemName: context.names ?? null }];
    })[0] ?? null;
  // What stands on the track — the player's own way included (wave D, spec §6.18).
  const boardObjects = await boardObjectsBySeason(season.id, registry);

  const cells = board ? await getBoardCells(board.id) : [];
  const committed = !!openRoll?.maxDifficultyAcceptedAt;
  const canCommit = playing && openRoll?.status === "rolled" && openRoll.game && !openRoll.hasReported && !pendingCompletion
    && !pendingReroll && !approvedReroll && !pendingDecisions.length
    && seasonConfig.success && difficultyChallengeEnabled(seasonConfig.data);
  const fork = seasonConfig.success ? forkForPlayer(seasonConfig.data, seasonPlayer, committed) : undefined;
  const totalCells = cells.length || 1;
  const progressPct = Math.round((seasonPlayer.position / Math.max(1, totalCells - 1)) * 100);

  const rerollBudget = seasonConfig.success && seasonConfig.data.rerolls.allowed
    ? { limit: seasonConfig.data.rerolls.limitPerGame, used: seasonPlayer.rerollsUsed } : undefined;

  const toGameSummary = (
    g: {
      title: string;
      platform: string | null;
      coverUrl: string | null;
      genres: string[];
      tags: string[];
      metacritic: number | null;
      rating: string | number | null;
      releasedAt: Date | null;
      esrb: string | null;
      description: string | null;
      playtimeHours: number | null;
      stores: unknown;
      website: string | null;
      externalSource: string | null;
    } | null,
  ): GameSummary | null => {
    if (!g) return null;
    const stores = Array.isArray(g.stores)
      ? g.stores
          .filter(
            (s): s is { store?: unknown; url?: unknown } =>
              !!s && typeof s === "object" && !!s.store && !!s.url,
          )
          .map((s) => ({ store: String(s.store), url: String(s.url) }))
      : [];
    return {
      title: g.title,
      platform: g.platform,
      coverUrl: g.coverUrl,
      genres: g.genres,
      tags: g.tags,
      metacritic: g.metacritic,
      rating: g.rating != null ? Number(g.rating) : null,
      releasedAt: g.releasedAt ? g.releasedAt.toISOString() : null,
      esrb: g.esrb,
      description: g.description,
      playtimeHours: g.playtimeHours,
      stores,
      website: g.website,
      externalSource: g.externalSource,
    };
  };

  const d = t.core.dashboard;
  const memoryHref = seasonPlayer.status === "finished"
    ? `/players/${encodeURIComponent(user.username)}?run=${encodeURIComponent(season.slug)}#season-memory` : undefined;
  const rank = boardPlayers.findIndex((p) => p.id === seasonPlayer.id) + 1;
  const challengeCount = challenges.filter((c) => c.status === "assigned" || c.status === "revision").length;

  return (
    <PageContainer className="flex flex-col gap-4">
      <SeasonLiveRefresh
        seasonId={season.id}
        matchPlayerId={seasonPlayer.id}
        includeApprovals={!!lighthouse || sites.length > 0}
        includePasses={sites.some((site) => site.state === "hidden")}
        labels={{ updated: t.feed.updated }}
      />
      {iee?.enabled ? <DecisionsLiveRefresh userId={user.id} seasonId={season.id} /> : null}
      <LiveFlash seasonId={season.id} matchPlayerId={seasonPlayer.id}>
        <section className="hud-card overflow-hidden" aria-label={d.statsTitle}>
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#464638] px-3 py-2 sm:px-4">
            <div className="flex min-w-0 items-center gap-3">
              <Link href={`/players/${user.username}`} aria-label={t.profile.listing.viewProfile}>
                <AvatarBadge name={user.displayName ?? user.username} src={user.avatarUrl ?? null} seed={user.username} size="md" />
              </Link>
              <div className="min-w-0">
                <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
                  <h1 className="font-display text-xl uppercase leading-tight tracking-wide">{d.heading}</h1>
                  <StatusBadge kind="player" status={seasonPlayer.status} label={t.core.playerStatuses[seasonPlayer.status]} />
                  {isBotUsername(user.username) && <BotBadge label={t.core.common.bot} />}
                </div>
                <p className="break-words text-base leading-tight text-zinc-300">
                  {format(d.seasonLine, { season: season.title, player: user.displayName ?? user.username })}
                </p>
              </div>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <LiveBadge seasonId={season.id} labels={{ online: t.feed.live, offline: t.feed.offline, syncing: t.feed.updating, watching: t.feed.watching }} />
              {cells.length > 0 && (
                <a className="hud-btn inline-flex items-center gap-1 text-xs" href="#hq-field">
                  <MapIcon className="size-4 text-amber" aria-hidden />{d.route}
                </a>
              )}
              <Link className="hud-btn inline-flex items-center gap-1 text-xs" href={`/seasons/${season.slug}/rules`}>
                <BookOpenIcon className="size-4" aria-hidden />{t.core.nav.rules}
              </Link>
              {offer && (
                <a className="hud-btn inline-flex min-h-11 items-center gap-1 text-xs text-amber" href="#hq-milestone">
                  <FlagIcon className="size-4" aria-hidden />{format(t.iee.milestone.heading, { position: offer.position })}
                </a>
              )}
              {challengeCount > 0 && (
                <a className="hud-btn inline-flex items-center gap-1 text-xs" href="#hq-challenges">
                  <FlagIcon className="size-4" aria-hidden />{d.tasks} · {challengeCount}
                </a>
              )}
            </div>
          </div>
          <div className="grid grid-cols-3 gap-px bg-[#414135] sm:grid-cols-6 [&>*]:bg-[#22231e]">
            <StatTile label={d.statPosition} value={`${seasonPlayer.position} / ${Math.max(0, totalCells - 1)}`} accent icon={MapPinIcon} />
            <StatTile label={d.statBalance} value={String(seasonPlayer.balancePoints)} accent icon={BanknotesIcon} />
            <Link href={`/seasons/${season.slug}/leaderboard`} className="hover:text-amber" title={t.core.nav.leaderboard}>
              <StatTile label={d.rank} value={inStandings && rank > 0 ? `#${rank} / ${boardPlayers.length}` : "—"} icon={TrophyIcon} />
            </Link>
            <StatTile label={d.statStreakPass} value={String(seasonPlayer.streakPass)} icon={CheckCircleIcon} />
            <StatTile label={d.statStreakDrop} value={String(seasonPlayer.streakDrop)} icon={FireIcon} />
            <StatTile label={d.statRerolls} value={rerollBudget ? `${Math.max(0, rerollBudget.limit - rerollBudget.used)} / ${rerollBudget.limit}` : "—"} icon={ArrowPathIcon} />
          </div>
          <div role="progressbar" aria-label={d.statProgress} aria-valuenow={progressPct} className="h-1 bg-background" title={`${d.statProgress} · ${progressPct}%`}>
            <div className="h-full bg-amber" style={{ width: `${Math.min(100, progressPct)}%` }} />
          </div>
        </section>
      </LiveFlash>

      <DashboardAdventure
        key={seasonPlayer.id}
        userId={user.id}
        seasonId={season.id}
        seasonSlug={season.slug}
        loop={seasonConfig.success && seasonConfig.data.board.loop}
        theme={resolveBoardTheme(season.config)}
        route={seasonConfig.success ? seasonConfig.data.board.route : undefined}
        cells={cells.map(({ position, cellType, label, config }) => ({ position, cellType, label, config }))}
        rules={seasonConfig.success ? passRules(seasonConfig.data, !!stops?.length, committed) : undefined}
        milestones={milestones}
        lighthouse={lighthouse}
        sites={sites}
        expedition={sites.length ? (
          <ExpeditionPanel key="expedition" sites={sites} hq itemNames={itemNames} effectNames={effectNames} earnsStop={stops !== undefined} />
        ) : null}
        cellSettings={seasonConfig.success ? cellGuideSettings(seasonConfig.data) : undefined}
        roster={withCurrentGames(boardPlayers.map((p) => ({
          seasonPlayerId: p.id, username: p.username, displayName: p.displayName, avatarUrl: p.avatarUrl,
          canInspectInventory: inspectable.has(p.id),
          position: p.position, status: p.status, balancePoints: p.balancePoints, streakPass: p.streakPass, streakDrop: p.streakDrop,
        })), boardRolls)}
        player={{
          seasonPlayerId: seasonPlayer.id,
          username: user.username,
          displayName: user.displayName,
          avatarUrl: user.avatarUrl,
          position: seasonPlayer.position,
        }}
        objects={boardObjects}
        entries={views}
        turnState={{
          latestMove: lastMoves[0]?.id,
          balance: seasonPlayer.balancePoints,
          memoryHref,
          hasGame: !!openRoll,
          wheelReady: wheel?.status === "ready",
          checkpoint: offer?.position,
        }}
        equipment={inventory || wheel ? <div key="gear" className="grid min-w-0 gap-4">
          {inventory && (
            <InventoryLauncher key="equipment" userId={user.id}
              {...inventory.panel}
              deciding={decisionCards.length > 0 || reactionCards.length > 0 || choiceCard !== null}
            />
          )}
          {wheel && <EventWheel key="wheel" wheel={wheel} theme={resolveBoardTheme(season.config)} earnsStop={stops !== undefined} />}
        </div> : null}
        challenges={iee?.enabled && challenges.length > 0 ? (
          <ChallengesPanel key="challenges" challenges={challenges} itemNames={itemNames} effectNames={effectNames}
            earnsStop={stops !== undefined} />
        ) : null}
      >
        {/* The turn waits for the player's reaction to the dice (spec §7.4). */}
        {iee?.enabled ? <ReactionPanel key="reaction" windows={reactionCards} /> : null}

        {/* A choice waits above the inventory: the player answers it before using items (spec §7.6). */}
        {iee?.enabled && decisionCards.length > 0 ? <DecisionPanel key="decisions" decisions={decisionCards} items={decisionItems} /> : null}

        {/* A choice of games: the player takes one, and it is their roll (spec §7.12). */}
        {iee?.enabled ? <GameChoicePanel key="choice" choice={choiceCard} /> : null}

        {/*
          A finished run offers no roll.

          `player_status` used to be display-only: the button stayed live for a
          participant who had finished, withdrawn or been eliminated, and the
          server took the roll. The server refuses it now, and a button that only
          produces an error is worse than no button.
        */}
        {seasonPlayer.status !== "active" ? (
          <section key="finished" className="hud-card animate-hud-rise flex flex-col items-center gap-2 p-8 text-center">
            <TrophyIcon className="size-10 text-amber" aria-hidden />
            <h2 className="font-display text-lg uppercase tracking-widest">
              {t.core.dashboard.runOver}
            </h2>
            <StatusBadge
              kind="player"
              status={seasonPlayer.status}
              label={t.core.playerStatuses[seasonPlayer.status]}
            />
            {seasonPlayer.finishedAt ? (
              <p className="text-base text-zinc-300">
                <PlayerTime at={seasonPlayer.finishedAt.toISOString()} template={t.core.dashboard.finishedOn} />
              </p>
            ) : null}
            <p className="text-sm text-dim">{t.core.dashboard.runOverHint}</p>
            {memoryHref && (
              <Link href={memoryHref}
                className="hud-btn hud-btn-primary inline-flex min-h-11 items-center gap-2">
                {t.core.dashboard.seasonMemory}
                <ArrowRightIcon className="size-4" aria-hidden />
              </Link>
            )}
          </section>
        ) : (
          <RollCard key="current-game"
            rejectedCompletion={rejectedCompletion}
            reportRules={seasonConfig.success ? {
              dice: seasonConfig.data.dice, points: seasonConfig.data.points,
              needsApproval: seasonConfig.data.moderation.completionRequireApproval,
              streakDrop: seasonPlayer.streakDrop, balancePoints: seasonPlayer.balancePoints,
            } : undefined}
            rerollBudget={rerollBudget}
            completionGuideHref={seasonConfig.success && seasonConfig.data.rules.mode === "manual" && season.rulesMd?.trim()
              ? undefined : `/seasons/${season.slug}/rules`}
            difficultyChallenge={committed ? "accepted" : canCommit ? "available" : undefined}
            peers={peers}
            bypass={seasonConfig.success && !seasonConfig.data.board.crossroads
              ? bypassForPlayer(seasonConfig.data, seasonPlayer, cells) : undefined}
            fork={fork && {
              ...fork,
              cells: cells.filter((c) => c.position > fork.start && c.position < fork.end)
                .map(({ position, cellType, config }) => ({ position, cellType, config })),
            }}
            tacticalStops={stops && seasonConfig.success ? {
              available: stops.length, position: seasonPlayer.position, finish: seasonConfig.data.board.size - 1,
              crossroads: seasonConfig.data.board.crossroads,
            } : undefined}
            seasonPlayerId={seasonPlayer.id}
            openRoll={
              openRoll
                ? {
                    id: openRoll.id,
                    game: toGameSummary(openRoll.game),
                    rolledAt: openRoll.rolledAt.toISOString(),
                  }
                : null
            }
            pendingCompletion={
              pendingCompletion
                ? {
                    id: pendingCompletion.id,
                    outcome: pendingCompletion.outcome as "passed" | "dropped",
                    reason: pendingCompletion.reason,
                    rating: pendingCompletion.rating,
                    requestedAt: pendingCompletion.requestedAt.toISOString(),
                  }
                : null
            }
            pendingReroll={
              pendingReroll
                ? {
                    id: pendingReroll.id,
                    reason: pendingReroll.reason,
                    technical: pendingReroll.technical,
                    requestedAt: pendingReroll.requestedAt.toISOString(),
                  }
                : null
            }
            rerollAvailability={
              !seasonConfig.success || !seasonConfig.data.rerolls.allowed ? "disabled"
                : canReroll(seasonPlayer.rerollsUsed, seasonConfig.data) ? "allowed" : "spent"
            }
            technicalReplacements={seasonConfig.success && seasonConfig.data.rerolls.technicalReplacements}
            rerollApproved={approvedReroll?.technical ? "technical" : !!approvedReroll}
            rerollNeedsApproval={
              seasonConfig.success ? seasonConfig.data.rerolls.requireApproval : true
            }
            lastDice={lastMoves[0]?.diceResults ?? null}
            reacting={reactionCards.length > 0}
            choosing={choiceCard !== null}
            openingChallenge={!!opening && !playerEvents.some((e) => e.source === "first_roll") && (!pin || !!opener)}
            opener={opener ? { title: opener.title, hours: opener.defaultDeadlineHours } : undefined}
            conditions={openRoll ? conditionsOf(openRoll.id) : []}
            catalogGames={catalogPreview.map((g) => ({
              title: g.title,
              coverUrl: g.coverUrl,
              platform: g.platform,
            }))}
          />
        )}
        {offer && (
          <MilestoneChoice key={offer.id} offer={offer} itemNames={itemNames} effectNames={effectNames}
            earnsStop={stops !== undefined} />
        )}
      </DashboardAdventure>

      <SeasonMoments moments={moments} labels={t.profile.memory} slug={season.slug}
        mode={seasonPlayer.status === "active" ? "active" : "inactive"} />

      <section aria-label={t.profile.route.history} className="hud-card min-w-0">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#3d3d34] bg-raised/40 px-4 py-2">
          <h2 className="font-display text-base uppercase tracking-wider">{t.profile.route.history}</h2>
          <Link href={`/players/${user.username}/games`} className="inline-flex min-h-11 items-center gap-1 text-sm text-amber hover:underline">
            {d.allGames}<ArrowRightIcon className="size-4" aria-hidden />
          </Link>
        </div>
        <div className="p-3 sm:p-4">
          {!recentRolls.length && !lastMoves.length ? (
            <p className="py-4 text-center text-sm text-dim">{t.profile.route.empty}</p>
          ) : (
            <GamesHistory
              boardPath={`/seasons/${season.slug}/board`}
              moves={lastMoves.map((move) => ({
                id: move.id, gameRollId: move.gameRollId, createdAt: move.createdAt.toISOString(),
                from: move.fromPosition, to: move.toPosition, dice: move.diceResults, cell: move.cellLandedType,
              }))}
              rolls={recentRolls.map((roll) => ({
                id: roll.id,
                status: roll.status,
                rolledAt: roll.rolledAt.toISOString(),
                resolvedAt: roll.resolvedAt?.toISOString(),
                game: toGameSummary(roll.game),
                rating: roll.rating != null ? Number(roll.rating) : null,
                notes: roll.notes,
                tipEditor: roll.status === "passed" && !isBotUsername(user.username)
                  ? { body: tips.get(roll.id) ?? null, canShare: !!roll.game && inStandings }
                  : undefined,
                conditions: roll.maxDifficultyAcceptedAt
                  ? [{ id: "max-difficulty", text: { ru: t.core.common.maxDifficulty }, from: null }, ...conditionsOf(roll.id)]
                  : conditionsOf(roll.id),
              }))}
            />
          )}
        </div>
      </section>
    </PageContainer>
  );
}
