import type { Metadata } from "next";
import {
  ArrowPathIcon,
  ArrowRightIcon,
  BookOpenIcon,
  ArrowsRightLeftIcon,
  BanknotesIcon,
  BoltIcon,
  ChartBarIcon,
  CheckCircleIcon,
  FireIcon,
  FlagIcon,
  MapIcon,
  MapPinIcon,
  StarIcon,
  TrophyIcon,
} from "@heroicons/react/24/outline";
import Link from "next/link";
import { redirect } from "next/navigation";

import RollCard, { type GameSummary } from "@/components/dashboard/RollCard";
import { canInspectPeer } from "@/lib/modules/iee/peer-access";
import { InventoryLauncher } from "@/components/dashboard/InventoryLauncher";
import { passRules } from "@/components/board/field/plan";
import { bypassForPlayer } from "@/lib/engine/board/bypass";
import type { PickOffer } from "@/components/dashboard/InventoryPanel";
import { DecisionPanel, type DecisionCard } from "@/components/dashboard/DecisionPanel";
import { GameChoicePanel, type GameChoiceCard } from "@/components/dashboard/GameChoicePanel";
import { ReactionPanel, type ReactionWindowCard } from "@/components/dashboard/ReactionPanel";
import { DecisionsLiveRefresh } from "@/components/realtime/decisions-live";
import { ChallengesPanel, type ChallengeRow } from "@/components/dashboard/ChallengesPanel";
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
import { CELL_THEME } from "@/components/board/cell-theme";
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
} from "@/lib/modules/catalog/repository";
import { canReroll, SeasonConfigSchema } from "@/lib/engine";
import {
  boardObjectsBySeason,
  getEventTemplatesByKeys,
  getPlayerEvents,
  listActiveEffects,
  listHeldItems,
  listRollConditions,
  listTargetOptions,
  standingBySeason,
} from "@/lib/modules/iee/repository";
import { getSeasonRegistry } from "@/lib/modules/iee/registry";
import { decisionView, listPendingDecisions, reactionWindowView } from "@/lib/modules/iee/decisions";
import { offeredGames, type GameChoiceContext } from "@/lib/modules/iee/executor";
import { pickOffers } from "@/lib/modules/catalog/repository";
import { freeObjectCells } from "@/lib/modules/game/service/objects";
import { entryChoiceOptions } from "@/lib/modules/iee/use";
import { getActiveRolls, getLeaderboard, getPlayerMoves, getSeasonPlayerForUser } from "@/lib/modules/season/repository/players";
import {
  getActiveSeason,
  getBoardCells,
  getMainBoard,
} from "@/lib/modules/season/repository/seasons";
import { getT } from "@/lib/i18n/server";
import { format } from "@/lib/i18n/format";
import { resolveBoardTheme } from "@/lib/engine/config/board-theme";
import type { Locale } from "@/lib/i18n/config";

const dateLocales: Record<Locale, string> = {
  en: "en-US",
  ru: "ru-RU",
  uk: "uk-UA",
};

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

function CellMiniIcon({ type, className }: { type: string; className?: string }) {
  const cls = className ?? "size-3.5";
  switch (type) {
    case "start":
      return <FlagIcon className={cls} aria-hidden />;
    case "finish":
      return <TrophyIcon className={cls} aria-hidden />;
    case "penalty":
      return <FireIcon className={cls} aria-hidden />;
    case "bonus":
      return <StarIcon className={cls} aria-hidden />;
    case "teleport":
      return <ArrowsRightLeftIcon className={cls} aria-hidden />;
    case "event":
      return <BoltIcon className={cls} aria-hidden />;
    default:
      return null;
  }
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
        <EmptyState
          action={
            <Link className="hud-btn inline-flex min-h-11 items-center gap-2" href={`/seasons/${season.slug}/board`}>
              {t.seasons.overview.viewBoard}<ArrowRightIcon className="size-4" aria-hidden />
            </Link>
          }
        >
          {t.core.dashboard.notInSeason}
        </EmptyState>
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
    getRecentRolls(seasonPlayer.id, 8),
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
  const [approvedReroll, rollConditions, peers, [opener]] = await Promise.all([
    openRoll ? getApprovedRerollForRoll(openRoll.id) : null,
    listRollConditions([...(openRoll ? [openRoll.id] : []), ...recentRolls.map((r) => r.id)]),
    openRoll?.game && seasonPlayer.status === "active" && !isBotUsername(user.username) ? getGamePeers(user.id, openRoll.id) : [],
    pin && iee.events.includes(pin) ? getEventTemplatesByKeys([pin]) : [],
  ]);
  const conditionsOf = (rollId: string) => (rollConditions.get(rollId) ?? []).map((c) => ({ id: c.id, text: c.text, from: c.from }));

  // --- items, statuses and who they may be aimed at -------------------------
  const inStandings = seasonPlayer.status === "active" || seasonPlayer.status === "finished";
  const registry = await getSeasonRegistry(season.id);
  const [heldItems, activeEffects, targetOptions, playerEvents, standing, pendingDecisions, milestones, offer, lighthouse, stops, sites] = iee?.enabled
    ? await Promise.all([
        listHeldItems(seasonPlayer.id, registry),
        listActiveEffects(seasonPlayer.id, registry),
        iee.allowTargetingOthers
          ? listTargetOptions(season.id, seasonPlayer.id, iee.pvpProtectionMoves)
          : boardPlayers.filter((p) => p.status === "active" && p.id !== seasonPlayer.id).map((p) => ({
              seasonPlayerId: p.id, username: p.username, displayName: p.displayName,
              avatarUrl: p.avatarUrl, position: p.position, targetable: false,
            })),
        getPlayerEvents(seasonPlayer.id),
        // What holds (wave B, spec §6.13): whether the player may use items, who is out of reach.
        standingBySeason(season.id, registry),
        // What waits for the player to choose (wave B, spec §7.6).
        listPendingDecisions(seasonPlayer.id),
        seasonConfig.success ? getMilestoneProgress(seasonConfig.data, seasonPlayer.id) : undefined,
        seasonConfig.success && inStandings ? getMilestoneOffer(seasonPlayer.id, seasonConfig.data) : null,
        seasonConfig.success ? getLighthouseProgress(season.id, seasonConfig.data, seasonPlayer.id) : undefined,
        seasonConfig.success && tacticalStopsEnabled(seasonConfig.data) ? availableStops(seasonPlayer.id) : undefined,
        seasonConfig.success ? getExpeditionSites(season, seasonConfig.data, isBotUsername(user.username) ? undefined : seasonPlayer, "hq") : [],
      ])
    : [[], [], [], [], new Map(), [], undefined, null, undefined, undefined, []];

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
  const decisionItems = heldItems.flatMap((i) => {
    const view = registry.instanceView(i.revisionId);
    return view && view.character === "bonus" ? [{ id: i.id, view }] : [];
  });
  // A turn paused for the player's reaction (spec §7.4): the throw, and the items it offers as they are held now.
  const reactionCards: ReactionWindowCard[] = pendingDecisions.flatMap((row) => {
    const view = reactionWindowView(row);
    if (!view) return [];
    const offers = view.offers.flatMap((o) => {
      const held = heldItems.find((i) => i.id === o.instanceId);
      const entry = held ? registry.instanceView(held.revisionId) : null;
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
  // What a pick for the next game may take (wave C, spec §6.16): read once, and only when a held item asks.
  const picksAsked = heldItems.some((i) => {
    const kind = registry.item(i.revisionId)?.usage.pick;
    return kind === "genre" || kind === "years";
  });
  const offers = picksAsked ? await pickOffers(seasonPlayer.id) : null;
  // The cells an object may stand on (wave D, spec §6.18): read only when a held item places itself.
  const cellsAsked = heldItems.some((i) => registry.item(i.revisionId)?.usage.pick === "cell");
  const freeCells = cellsAsked ? await freeObjectCells(season.id) : [];
  // What stands on the track — the player's own way included (wave D, spec §6.18).
  const boardObjects = await boardObjectsBySeason(season.id, registry);
  const pickOf = (kind: "genre" | "years" | "game" | "cell" | null | undefined): PickOffer | undefined =>
    kind === "genre"
      ? { kind, options: offers?.genres ?? [] }
      : kind === "years"
        ? { kind, options: offers?.decades ?? [] }
        : kind === "game"
          ? { kind }
          : kind === "cell"
            ? { kind, options: freeCells }
            : undefined;

  // What the *next* roll will actually experience.
  //
  // Counters are eager (docs/IEE_CONSTRUCTOR_SPEC.md §7.9): the executor ends a
  // status the moment its last unit is spent, so an active row is in force and
  // `remaining` is exactly what is left — rolls it will still affect, counting
  // the next one, so it never reads zero while the status is on screen.
  // An instance is drawn from the revision it holds: an older one keeps its
  // own text, and one the season no longer attaches still shows (spec §8).
  const statuses = activeEffects.flatMap((e) => {
    const view = registry.instanceView(e.revisionId);
    return view ? [{ id: e.id, remaining: e.remaining, castByUsername: e.castByUsername, view }] : [];
  });

  const cells = board ? await getBoardCells(board.id) : [];
  const inspectable = new Set(boardPlayers
    .filter((p) => iee?.enabled && !p.isBlocked && p.id !== seasonPlayer.id && canInspectPeer(seasonPlayer.status, p.status))
    .map((p) => p.id));
  const totalCells = cells.length || 1;
  const progressPct = Math.round((seasonPlayer.position / Math.max(1, totalCells - 1)) * 100);

  const dateFormatter = new Intl.DateTimeFormat(dateLocales[locale], {
    day: "2-digit",
    month: "short",
    hour: "2-digit",
    minute: "2-digit",
    timeZone: "UTC",
  });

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
                <AvatarBadge name={user.displayName ?? user.username} src={user.avatarUrl ?? null} seed={user.id} size="md" />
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
            <StatTile label={d.statRerolls} value={String(seasonPlayer.rerollsUsed)} icon={ArrowPathIcon} />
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
        rules={seasonConfig.success ? passRules(seasonConfig.data, !!stops?.length) : undefined}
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
        equipment={iee?.enabled ? (
          <InventoryLauncher key="equipment" userId={user.id}
            hasOpenRoll={!!openRoll}
            selfId={seasonPlayer.id}
            inactive={seasonPlayer.status !== "active"}
            items={heldItems.flatMap((i) => {
              const view = registry.instanceView(i.revisionId);
              if (!view) return [];
              // An item that asks for a pick from the catalog offers what the server would accept (spec §6.12).
              const item = registry.item(i.revisionId);
              const entryOptions = item?.usage.entryChoice
                ? entryChoiceOptions(item.usage.entryChoice, registry, item).map((e) => registry.view(e))
                : undefined;
              // An item that asks for a pick for the next game offers what the season's pool does (spec §6.16).
              const pick = pickOf(item?.usage.pick);
              return [{ id: i.id, chargesLeft: i.chargesLeft, source: i.source, view, ...(entryOptions ? { entryOptions } : {}), ...(pick ? { pick } : {}) }];
            })}
            statuses={statuses}
            targets={targetOptions.map((o) => ({
              ...o, canInspectInventory: inspectable.has(o.seasonPlayerId),
              untargetable: standing.get(o.seasonPlayerId)?.untargetable ?? false,
            }))}
            allowTargeting={iee.allowTargetingOthers}
            selfPosition={seasonPlayer.position}
            forbidden={standing.get(seasonPlayer.id)?.forbidItems ?? false}
            deciding={decisionCards.length > 0 || reactionCards.length > 0 || choiceCard !== null}
          />
        ) : null}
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
                {format(t.core.dashboard.finishedOn, {
                  date: dateFormatter.format(seasonPlayer.finishedAt),
                })}
              </p>
            ) : null}
            <p className="text-sm text-dim">{t.core.dashboard.runOverHint}</p>
            {seasonPlayer.status === "finished" && (
              <Link href={`/players/${encodeURIComponent(user.username)}?run=${encodeURIComponent(season.slug)}#season-memory`}
                className="hud-btn hud-btn-primary inline-flex min-h-11 items-center gap-2">
                {t.core.dashboard.seasonMemory}
                <ArrowRightIcon className="size-4" aria-hidden />
              </Link>
            )}
          </section>
        ) : (
          <RollCard key="current-game"
            peers={peers}
            bypass={seasonConfig.success ? bypassForPlayer(seasonConfig.data, seasonPlayer, cells) : undefined}
            tacticalStops={stops && seasonConfig.success ? {
              available: stops.length, position: seasonPlayer.position, finish: seasonConfig.data.board.size - 1,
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

      {/* Game history */}
      <section
        aria-label={t.core.dashboard.history}
        className="grid animate-hud-rise gap-6 lg:grid-cols-2"
        style={{ animationDelay: "90ms" }}
      >
        <div className="hud-card flex flex-col p-0">
          <div className="flex items-center gap-2 border-b border-[#3d3d34] bg-raised/40 px-4 py-3">
            <ChartBarIcon className="size-4 text-amber" aria-hidden />
            <h2 className="font-display text-sm uppercase tracking-widest">
              {t.core.dashboard.history}
            </h2>
            <span className="ml-auto font-mono text-[10px] tracking-widest text-dim">
              {lastMoves.length}
            </span>
          </div>
          <div className="flex-1 p-4">
            {lastMoves.length === 0 ? (
              <p className="border border-dashed border-dim/20 bg-background/30 px-4 py-8 text-center font-mono text-xs tracking-wide text-dim">
                {t.core.dashboard.historyEmpty}
              </p>
            ) : (
              <ul className="flex flex-col gap-1.5">
                {lastMoves.map((move) => (
                  <li
                    key={move.id}
                    className="group flex items-center gap-3 border border-[#3d3d34] bg-background/40 px-3 py-2.5 transition-colors hover:border-amber/30 hover:bg-background/60 [clip-path:polygon(4px_0,100%_0,100%_calc(100%-4px),calc(100%-4px)_100%,0_100%,0_4px)]"
                  >
                    <span className="ammo-counter inline-flex shrink-0 items-center justify-center border border-amber/40 bg-amber/10 px-2 py-1 font-mono text-xs tracking-wide text-amber [clip-path:polygon(3px_0,100%_0,100%_calc(100%-3px),calc(100%-3px)_100%,0_100%,0_3px)]">
                      {move.diceResults.join("+")}
                    </span>
                    <span className="font-mono text-sm tracking-wide">
                      {format(t.core.dashboard.moveFormat, {
                        from: move.fromPosition,
                        to: move.toPosition,
                      })}
                    </span>
                    <span className="hidden items-center gap-1.5 sm:inline-flex">
                      {move.cellLandedType ? (
                        <>
                          <span
                            className={`inline-block size-2 ${CELL_THEME[move.cellLandedType].dot} [clip-path:polygon(1px_0,100%_0,100%_calc(100%-1px),calc(100%-1px)_100%,0_100%,0_1px)]`}
                            aria-hidden
                          />
                          <span className="font-mono text-[11px] uppercase tracking-widest text-dim">
                            {t.core.cellTypes[move.cellLandedType]}
                          </span>
                          <CellMiniIcon
                            type={move.cellLandedType}
                            className="size-3.5 opacity-50"
                          />
                        </>
                      ) : (
                        <span className="font-mono text-xs text-dim">—</span>
                      )}
                    </span>
                    <time
                      dateTime={move.createdAt.toISOString()}
                      className="ml-auto hidden shrink-0 font-mono text-[11px] text-dim sm:block"
                    >
                      {dateFormatter.format(move.createdAt)}
                    </time>
                  </li>
                ))}
              </ul>
            )}
          </div>
        </div>

        <div className="hud-card flex flex-col p-0">
          <div className="flex items-center gap-2 border-b border-[#3d3d34] bg-raised/40 px-4 py-3">
            <TrophyIcon className="size-4 text-amber" aria-hidden />
            <h2 className="font-display text-sm uppercase tracking-widest">
              {t.core.dashboard.games}
            </h2>
            <span className="ml-auto font-mono text-[10px] tracking-widest text-dim">
              {recentRolls.length}
            </span>
            <Link href={`/players/${user.username}/games`} className="inline-flex items-center gap-1 text-sm text-amber hover:underline">
              {d.allGames}<ArrowRightIcon className="size-4" aria-hidden />
            </Link>
          </div>
          <div className="flex-1 p-4">
            {recentRolls.length === 0 ? (
              <p className="border border-dashed border-dim/20 bg-background/30 px-4 py-8 text-center font-mono text-xs tracking-wide text-dim">
                {t.core.dashboard.historyEmpty}
              </p>
            ) : (
              <GamesHistory
                rolls={recentRolls.map((roll) => {
                  const fromLabel = dateFormatter.format(roll.rolledAt);
                  const toLabel = roll.resolvedAt ? dateFormatter.format(roll.resolvedAt) : null;
                  return {
                    id: roll.id,
                    status: roll.status,
                    rolledAt: roll.rolledAt.toISOString(),
                    timeLabel: toLabel ? `${fromLabel} → ${toLabel}` : fromLabel,
                    game: toGameSummary(roll.game),
                    rating: roll.rating != null ? Number(roll.rating) : null,
                    notes: roll.notes,
                    tipEditor: roll.status === "passed" && !isBotUsername(user.username)
                      ? { body: tips.get(roll.id) ?? null, canShare: !!roll.game && inStandings }
                      : undefined,
                    conditions: conditionsOf(roll.id),
                  };
                })}
              />
            )}
          </div>
        </div>
      </section>
    </PageContainer>
  );
}
