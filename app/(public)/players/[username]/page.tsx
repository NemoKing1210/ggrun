import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { and, count, desc, eq, ne } from "drizzle-orm";
import {
  ArrowRightIcon,
  ChartBarIcon,
  MapIcon,
  TrophyIcon,
  ClockIcon,
  BoltIcon,
  FireIcon,
  StarIcon,
} from "@heroicons/react/24/outline";

import { PageContainer } from "@/components/ui/PageContainer";
import { PeerInventoryButton } from "@/components/dashboard/PeerInventoryButton";
import { EmptyState } from "@/components/ui/page-header";
import { Badge } from "@/components/ui/Badge";
import { BotBadge } from "@/components/ui/BotBadge";
import { StatusBadge } from "@/components/ui/status";
import { isBotUsername } from "@/lib/shared/utils/bots";
import { db } from "@/lib/infrastructure/db";
import { getCurrentUser } from "@/lib/infrastructure/auth/session";
import { parseSeasonConfig } from "@/lib/modules/game/service/helpers";
import { canInspectPeer } from "@/lib/modules/iee/peer-access";
import { PlayerTime } from "@/components/ui/PlayerTime";
import { gameRolls, moves, seasonPlayers, seasons, users } from "@/db/schema";
import { getOpenRoll } from "@/lib/modules/catalog/repository";
import {
  getPlayerMoves,
  getSeasonPlayerForUser,
  getUserActivityDays,
} from "@/lib/modules/season/repository/players";
import { getActiveSeason } from "@/lib/modules/season/repository/seasons";
import { getSeasonMemory } from "@/lib/modules/player/service/season-memory";
import { getT } from "@/lib/i18n/server";
import { format } from "@/lib/i18n/format";
import { AvatarWithPresence } from "@/components/ui/Presence";
import { AvatarFallback } from "@/components/ui/AvatarFallback";
import { LiveBadge, LiveFlash, SeasonLiveRefresh } from "@/components/realtime/season-live";
import { ActivityCalendar } from "@/components/profile/ActivityCalendar";
import { SeasonMemoryCard } from "@/components/profile/SeasonMemoryCard";

type Params = { params: Promise<{ username: string }>; searchParams: Promise<{ run?: string | string[] }> };

export async function generateMetadata({ params }: Params): Promise<Metadata> {
  const { username } = await params;
  const { t } = await getT();
  return { title: format(t.profile.metaTitle, { username }) };
}

function roleVariant(role: string): "amber" | "military" | "danger" | "dim" | "violet" {
  if (role === "admin") return "danger";
  if (role === "judge") return "violet";
  if (role === "player") return "military";
  return "dim";
}

export default async function PlayerProfilePage({ params, searchParams }: Params) {
  const { username } = await params;
  const { run } = await searchParams;
  const { t, locale } = await getT();

  const [user] = await db.select().from(users).where(eq(users.username, username)).limit(1);
  if (!user) notFound();

  const [participations, rollStats, activeSeason, viewer] = await Promise.all([
    db
      .select({
        sp: seasonPlayers, season: seasons,
        moveCount: db.$count(moves, eq(moves.seasonPlayerId, seasonPlayers.id)),
      })
      .from(seasonPlayers)
      .innerJoin(seasons, eq(seasons.id, seasonPlayers.seasonId))
      .where(and(eq(seasonPlayers.playerId, user.id), ne(seasons.status, "draft")))
      .orderBy(desc(seasons.createdAt)),
    db
      .select({ status: gameRolls.status, total: count() })
      .from(gameRolls)
      .innerJoin(seasonPlayers, eq(seasonPlayers.id, gameRolls.seasonPlayerId))
      .innerJoin(seasons, eq(seasons.id, seasonPlayers.seasonId))
      .where(and(eq(seasonPlayers.playerId, user.id), ne(seasons.status, "draft")))
      .groupBy(gameRolls.status),
    getActiveSeason(),
    getCurrentUser(),
  ]);

  const activeParticipation = participations.find(({ sp }) => sp.seasonId === activeSeason?.id)?.sp;
  const [recentMoves, openRoll, activityDays, memory, viewerParticipation] = await Promise.all([
    activeParticipation
      ? getPlayerMoves(activeParticipation.id, 10)
      : Promise.resolve([] as Awaited<ReturnType<typeof getPlayerMoves>>),
    activeParticipation ? getOpenRoll(activeParticipation.id) : Promise.resolve(null),
    getUserActivityDays(user.id),
    getSeasonMemory(participations, run, viewer?.id),
    activeParticipation && !user.isBlocked && viewer && viewer.id !== user.id
      && activeSeason && parseSeasonConfig(activeSeason.config).iee.enabled
      ? getSeasonPlayerForUser(activeSeason.id, viewer.id)
      : null,
  ]);

  const rollsByStatus = new Map(rollStats.map((r) => [r.status, Number(r.total)]));
  const totalRolls = rollStats.reduce((acc, r) => acc + Number(r.total), 0);

  const joinedFmt = new Intl.DateTimeFormat(
    locale === "en" ? "en-US" : locale === "uk" ? "uk-UA" : "ru-RU",
    {
      day: "numeric",
      month: "long",
      year: "numeric",
    },
  );
  const totalMoves = participations.reduce((sum, row) => sum + row.moveCount, 0);

  const links = Array.isArray(user.links)
    ? (user.links as Array<{ network: string; url: string }>)
    : [];
  const displayName = user.displayName ?? user.username;

  return (
    <PageContainer>
      {activeSeason && activeParticipation ? (
        <SeasonLiveRefresh
          seasonId={activeSeason.id}
          matchPlayerId={activeParticipation.id}
          labels={{ updated: t.feed.updated }}
        />
      ) : null}
      {/* HERO — banner + dossier */}
      <div className="hud-card overflow-hidden">
        {/* banner */}
        <div className="relative h-44 overflow-hidden border-b border-dim/15 bg-raised sm:h-56">
          {user.bannerUrl ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={user.bannerUrl} alt="" className="size-full object-cover" />
          ) : (
            <div className="absolute inset-0 bg-[repeating-linear-gradient(-45deg,#1a1a18_0_14px,#22221e_14px_28px)]">
              <div className="absolute inset-0 bg-gradient-to-br from-amber/[0.12] via-transparent to-military/[0.08]" />
              <div
                className="absolute inset-0 opacity-[0.035]"
                style={{
                  backgroundImage: "radial-gradient(circle at 1px 1px, #f2a900 1px, transparent 0)",
                  backgroundSize: "22px 22px",
                }}
              />
            </div>
          )}
          <div className="absolute inset-0 bg-gradient-to-t from-black/75 via-black/15 to-transparent" />
          <div
            className="absolute inset-x-0 top-0 h-px bg-gradient-to-r from-transparent via-amber/40 to-transparent"
            aria-hidden
          />
          {/* top row badges */}
          <div className="absolute left-3 top-3 flex flex-wrap gap-2">
            <Badge variant={roleVariant(user.role)}>
              {t.admin.users.roles[user.role as keyof typeof t.admin.users.roles] ?? user.role}
            </Badge>
            {isBotUsername(user.username) ? <BotBadge label={t.core.common.bot} /> : null}
            {user.isBlocked ? <Badge variant="danger">{t.profile.blocked}</Badge> : null}
            <span className="hidden border border-white/15 bg-black/35 px-2 py-0.5 font-mono text-[11px] uppercase tracking-widest text-white/80 backdrop-blur sm:inline-flex">
              {format(t.profile.hero.joined, { date: joinedFmt.format(user.createdAt) })}
            </span>
          </div>
          <div className="absolute right-3 top-3 hidden sm:flex">
            <span className="border border-amber/30 bg-[#111110] px-2 py-1 font-mono text-[11px] uppercase tracking-widest text-amber">
              {format(t.profile.hero.seasonsCount, { count: participations.length })} •{" "}
              {format(t.profile.hero.movesCount, { count: totalMoves })}
            </span>
          </div>
          <div className="hazard-tape absolute inset-x-0 bottom-0 opacity-90" aria-hidden />
        </div>

        {/* dossier */}
        <div className="relative p-5 sm:p-6">
          <div className="flex flex-col gap-5 sm:flex-row sm:items-start">
            {/* avatar */}
            <div className="-mt-10 sm:-mt-14 shrink-0">
              <AvatarWithPresence lastSeenAt={user.lastSeenAt} size="xl" locale={locale}>
                {user.avatarUrl ? (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img src={user.avatarUrl} alt="" className="size-20 object-cover sm:size-24" />
                ) : (
                  <AvatarFallback
                    seed={user.username}
                    name={displayName}
                    className="size-20 sm:size-24"
                    emojiClassName="text-4xl sm:text-5xl"
                  />
                )}
              </AvatarWithPresence>
            </div>

            <div className="min-w-0 flex-1">
              <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1">
                <h1 className="font-display text-2xl uppercase tracking-wide text-amber sm:text-3xl">
                  {displayName}
                </h1>
                <span className="font-mono text-sm text-dim">@{user.username}</span>
                {isBotUsername(user.username) ? <BotBadge label={t.core.common.bot} /> : null}
              </div>

              {user.bio ? (
                <p className="mt-2 max-w-prose whitespace-pre-line text-sm leading-relaxed text-zinc-300">
                  {user.bio}
                </p>
              ) : (
                <p className="mt-2 font-mono text-xs italic text-dim/60">—</p>
              )}

              {links.length ? (
                <div className="mt-3">
                  <p className="mb-1.5 font-mono text-[11px] uppercase tracking-widest text-dim">
                    {t.profile.hero.linksLabel}
                  </p>
                  <div className="flex flex-wrap gap-2">
                    {links.map((l, i) => (
                      <a
                        key={i}
                        href={l.url}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="border border-dim/20 bg-raised px-2.5 py-1 font-mono text-xs text-dim hover:border-amber/40 hover:text-amber"
                      >
                        <span className="uppercase tracking-widest">
                          {t.settings.network[l.network as keyof typeof t.settings.network] ??
                            l.network}
                        </span>
                      </a>
                    ))}
                  </div>
                </div>
              ) : null}

              <div className="mt-3 flex flex-wrap items-center gap-2 font-mono text-xs text-dim">
                <span className="inline-flex items-center gap-1.5 border border-dim/15 bg-raised px-2 py-1">
                  <ClockIcon className="h-3 w-3" aria-hidden />
                  {joinedFmt.format(user.createdAt)}
                </span>
                <span className="inline-flex items-center gap-1.5 border border-dim/15 bg-raised px-2 py-1">
                  <StarIcon className="h-3 w-3 text-amber" aria-hidden />
                  {t.admin.users.roles[user.role]}
                </span>
                {activeSeason ? (
                  <Link
                    href={`/seasons/${activeSeason.slug}`}
                    className="inline-flex items-center gap-1 whitespace-nowrap border border-amber/30 bg-amber/10 px-2 py-1 uppercase tracking-widest text-amber hover:bg-amber hover:text-black"
                  >
                    {t.profile.hero.activeRun}{" "}
                    <ArrowRightIcon className="size-3 shrink-0" aria-hidden /> {activeSeason.title}
                  </Link>
                ) : null}
              </div>
            </div>
          </div>

          {/* active run quick stats — full width below */}
          <div className="mt-5 w-full">
            {activeParticipation ? (
              <LiveFlash
                seasonId={activeSeason?.id ?? null}
                matchPlayerId={activeParticipation.id}
                className="hud-card border-amber/25 bg-raised p-4 sm:p-5"
              >
                {/* header */}
                <div className="flex flex-wrap items-center justify-between gap-3 border-b border-dim/10 pb-3">
                  <div className="min-w-0">
                    <p className="font-display text-[11px] uppercase tracking-widest text-amber">
                      {t.profile.hero.activeRun}
                    </p>
                    <p className="truncate font-mono text-xs text-dim">{activeSeason?.title}</p>
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    <LiveBadge
                      seasonId={activeSeason?.id ?? null}
                      showCount={false}
                      labels={{
                        online: t.feed.live,
                        offline: t.feed.offline,
                        syncing: t.feed.updating,
                        watching: t.feed.watching,
                      }}
                    />
                    <span className="font-mono text-[11px] uppercase tracking-widest text-dim">
                      {format(t.profile.route.usedRerolls, { count: activeParticipation.rerollsUsed })}
                    </span>
                    <StatusBadge
                      kind="player"
                      status={activeParticipation.status}
                      label={t.core.playerStatuses[activeParticipation.status]}
                    />
                    {canInspectPeer(viewerParticipation?.status, activeParticipation.status) && (
                      <PeerInventoryButton player={{
                        seasonPlayerId: activeParticipation.id, position: activeParticipation.position,
                        username: user.username, displayName: user.displayName, avatarUrl: user.avatarUrl,
                      }} />
                    )}
                  </div>
                </div>

                {/* body */}
                <div className="mt-4 grid gap-4 lg:grid-cols-2">
                  {/* current game */}
                  <div className="flex items-center gap-3 border border-amber/20 bg-[#111110] p-3 [clip-path:polygon(6px_0,100%_0,100%_calc(100%-6px),calc(100%-6px)_100%,0_100%,0_6px)]">
                    {openRoll?.game?.coverUrl ? (
                      // eslint-disable-next-line @next/next/no-img-element
                      <img
                        src={openRoll.game.coverUrl}
                        alt=""
                        className="size-16 shrink-0 border border-[#3d3d34] object-cover shadow-[0_4px_12px_rgba(0,0,0,0.4)] [clip-path:polygon(4px_0,100%_0,100%_calc(100%-4px),calc(100%-4px)_100%,0_100%,0_4px)]"
                      />
                    ) : (
                      <span className="flex size-16 shrink-0 items-center justify-center border border-dashed border-dim/30 bg-background/40 font-mono text-[10px] uppercase tracking-widest text-dim [clip-path:polygon(4px_0,100%_0,100%_calc(100%-4px),calc(100%-4px)_100%,0_100%,0_4px)]">
                        {openRoll?.game ? "NO COVER" : "—"}
                      </span>
                    )}
                    <div className="min-w-0 flex-1">
                      <p className="font-mono text-[10px] uppercase tracking-widest text-dim">
                        {t.profile.currentGame}
                      </p>
                      {openRoll?.game ? (
                        <>
                          <p className="mt-1 truncate font-display text-base uppercase tracking-wide text-amber">
                            {openRoll.game.title}
                          </p>
                          <div className="mt-1.5 flex flex-wrap items-center gap-1.5">
                            {openRoll.game.platform ? (
                              <span className="border border-dim/30 bg-background/60 px-1.5 py-0.5 font-mono text-[10px] uppercase tracking-widest text-dim [clip-path:polygon(3px_0,100%_0,100%_calc(100%-3px),calc(100%-3px)_100%,0_100%,0_3px)]">
                                {openRoll.game.platform}
                              </span>
                            ) : null}
                            <span className="inline-flex items-center gap-1.5 border border-amber/30 bg-amber/10 px-1.5 py-0.5 font-mono text-[10px] uppercase tracking-widest text-amber [clip-path:polygon(3px_0,100%_0,100%_calc(100%-3px),calc(100%-3px)_100%,0_100%,0_3px)]">
                              <span
                                className="size-1.5 animate-pulse bg-amber [clip-path:polygon(1px_0,100%_0,100%_calc(100%-1px),calc(100%-1px)_100%,0_100%,0_1px)]"
                                aria-hidden
                              />
                              {"// ACTIVE ROLL"}
                            </span>
                          </div>
                        </>
                      ) : (
                        <p className="mt-1 font-mono text-xs text-dim/60">
                          {t.profile.noCurrentGame}
                        </p>
                      )}
                    </div>
                  </div>

                  {/* run stats */}
                  <div className="grid grid-cols-3 gap-2">
                    <div className="flex min-h-[84px] flex-col items-center justify-center border border-dim/15 bg-[#111110] p-3 text-center">
                      <div className="font-mono text-[10px] uppercase tracking-widest text-dim">
                        {t.profile.cell}
                      </div>
                      <div className="ammo-counter mt-1.5 text-2xl leading-none text-amber">
                        {activeParticipation.position}
                      </div>
                    </div>
                    <div className="flex min-h-[84px] flex-col items-center justify-center border border-dim/15 bg-[#111110] p-3 text-center">
                      <div className="font-mono text-[10px] uppercase tracking-widest text-dim">
                        {t.profile.balance}
                      </div>
                      <div className="ammo-counter mt-1.5 text-2xl leading-none text-amber">
                        {activeParticipation.balancePoints}
                      </div>
                    </div>
                    <div className="flex min-h-[84px] flex-col items-center justify-center border border-dim/15 bg-[#111110] p-3 text-center">
                      <div className="font-mono text-[10px] uppercase tracking-widest text-dim">
                        {t.profile.streak}
                      </div>
                      <div className="mt-1.5 flex items-center justify-center gap-1 font-mono text-sm">
                        <span className="text-military">+{activeParticipation.streakPass}</span>
                        <span className="text-dim/40">/</span>
                        <span className="text-danger">-{activeParticipation.streakDrop}</span>
                      </div>
                    </div>
                  </div>
                </div>
              </LiveFlash>
            ) : (
              <div className="hud-card p-4 text-center">
                <p className="font-mono text-xs uppercase tracking-widest text-dim">
                  {t.profile.hero.noActiveRun}
                </p>
                <p className="mt-1 font-mono text-[11px] text-dim/60">
                  {format(t.profile.route.totalGames, { count: totalRolls })}
                </p>
              </div>
            )}
          </div>
        </div>
      </div>

      {memory && (
        <SeasonMemoryCard memory={memory} username={user.username} labels={t.profile.memory} locale={locale} />
      )}

      {/* roll stats */}
      <section className="mt-6">
        <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
          <h2 className="font-display flex items-center gap-2 text-sm uppercase tracking-widest text-dim">
            <ChartBarIcon className="h-4 w-4 text-amber" aria-hidden />
            {format(t.profile.route.totalGames, { count: totalRolls })}
          </h2>
          <div className="flex items-center gap-3">
            <span className="font-mono text-[11px] uppercase tracking-widest text-dim">
              {format(t.profile.hero.seasonsCount, { count: participations.length })} · {format(t.profile.hero.movesCount, { count: totalMoves })}
            </span>
            <Link
              href={`/players/${user.username}/games`}
              className="hud-btn inline-flex items-center gap-1.5 !px-2.5 !py-1 text-[11px]"
            >
              {t.profile.games.title}
              <ArrowRightIcon className="size-3.5" aria-hidden />
            </Link>
          </div>
        </div>
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-5">
          {(
            [
              { key: "rolled" as const, variant: "neutral" as const, icon: BoltIcon },
              { key: "in_progress" as const, variant: "sky" as const, icon: ClockIcon },
              { key: "passed" as const, variant: "military" as const, icon: TrophyIcon },
              { key: "dropped" as const, variant: "danger" as const, icon: FireIcon },
              { key: "rerolled" as const, variant: "violet" as const, icon: StarIcon },
            ] as const
          ).map(({ key, variant, icon: Icon }) => (
            <div key={key} className="hud-card p-4 text-center">
              <Icon
                className={`mx-auto h-5 w-5 ${variant === "military" ? "text-military" : variant === "danger" ? "text-danger" : variant === "violet" ? "text-violet-400" : variant === "sky" ? "text-sky-400" : "text-amber"}`}
                aria-hidden
              />
              <p className="ammo-counter mt-2 text-2xl leading-none text-amber">
                {rollsByStatus.get(key) ?? 0}
              </p>
              <p className="mt-1.5 font-mono text-[10px] uppercase tracking-widest text-dim">
                {t.profile.rollStats[key]}
              </p>
              <div className="mx-auto mt-2 h-px w-8 bg-dim/20" aria-hidden />
            </div>
          ))}
        </div>
      </section>

      {/* activity calendar — GitHub-style */}
      <div className="mt-6">
        <ActivityCalendar days={activityDays} />
      </div>

      {/* seasons + moves two-column */}
      <div className="mt-6 grid gap-6 lg:grid-cols-5">
        {/* seasons */}
        <section className="lg:col-span-3">
          <div className="mb-3 flex items-center gap-3">
            <h2 className="font-display flex items-center gap-2 text-sm uppercase tracking-widest text-amber">
              <TrophyIcon className="h-4 w-4" aria-hidden />
              {t.profile.seasonsHeading}
            </h2>
            <div className="h-px flex-1 bg-gradient-to-r from-dim/20 to-transparent" aria-hidden />
            <span className="border border-dim/20 bg-raised px-2 py-0.5 font-mono text-[11px] uppercase tracking-widest text-dim">
              {participations.length}
            </span>
          </div>
          <div
            className="mb-3 h-px w-full bg-gradient-to-r from-amber/20 via-dim/10 to-transparent"
            aria-hidden
          />
          {participations.length === 0 ? (
            <EmptyState>{t.profile.emptySeasons}</EmptyState>
          ) : (
            <div className="grid gap-3 sm:grid-cols-2">
              {participations.map(({ sp, season }, pi) => {
                const isActive = season.status === "active";
                return (
                  <Link
                    key={sp.id}
                    href={`/seasons/${season.slug}`}
                    style={{ animationDelay: `${Math.min(pi * 40, 280)}ms` }}
                    className={`hud-card hud-lift animate-hud-rise group flex flex-col overflow-hidden p-0 ${isActive ? "border-amber/35 shadow-[0_0_16px_rgba(242,169,0,0.12)]" : ""}`}
                  >
                    {isActive ? (
                      <div className="h-[2px] w-full bg-amber" aria-hidden />
                    ) : (
                      <div className="h-px w-full bg-dim/10" aria-hidden />
                    )}
                    <div className="flex flex-1 flex-col p-4">
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0 flex-1">
                          <h3 className="truncate font-display text-sm uppercase tracking-wide transition-colors group-hover:text-amber">
                            {season.title}
                          </h3>
                          <p className="mt-1 inline-flex items-center gap-1 font-mono text-[11px] text-dim">
                            <span className="text-dim/50">/</span>
                            <span className="truncate">{season.slug}</span>
                            {isActive ? (
                              <span
                                className="ml-1 inline-block size-1 animate-pulse bg-amber [clip-path:polygon(1px_0,100%_0,100%_calc(100%-1px),calc(100%-1px)_100%,0_100%,0_1px)]"
                                aria-hidden
                              />
                            ) : null}
                          </p>
                        </div>
                        <StatusBadge
                          kind="season"
                          status={season.status}
                          label={t.core.seasonStatuses[season.status]}
                        />
                      </div>

                      <div className="mt-3 grid grid-cols-3 gap-1.5">
                        <div className="border border-dim/15 bg-[#111110] p-2 text-center [clip-path:polygon(3px_0,100%_0,100%_calc(100%-3px),calc(100%-3px)_100%,0_100%,0_3px)]">
                          <div className="font-mono text-[9px] uppercase tracking-widest text-dim">
                            {t.profile.cell}
                          </div>
                          <div className="ammo-counter mt-1 text-lg leading-none text-amber">
                            {sp.position}
                          </div>
                        </div>
                        <div className="border border-dim/15 bg-[#111110] p-2 text-center [clip-path:polygon(3px_0,100%_0,100%_calc(100%-3px),calc(100%-3px)_100%,0_100%,0_3px)]">
                          <div className="font-mono text-[9px] uppercase tracking-widest text-dim">
                            {t.profile.balance}
                          </div>
                          <div className="ammo-counter mt-1 text-lg leading-none text-amber">
                            {sp.balancePoints}
                          </div>
                        </div>
                        <div className="border border-dim/15 bg-[#111110] p-2 text-center [clip-path:polygon(3px_0,100%_0,100%_calc(100%-3px),calc(100%-3px)_100%,0_100%,0_3px)]">
                          <div className="font-mono text-[9px] uppercase tracking-widest text-dim">
                            {t.profile.streak}
                          </div>
                          <div className="mt-1 flex items-center justify-center gap-1 font-mono text-xs">
                            <span className="text-military">+{sp.streakPass}</span>
                            <span className="text-dim/40">/</span>
                            <span className="text-danger">-{sp.streakDrop}</span>
                          </div>
                        </div>
                      </div>

                      <div className="mt-3 flex items-center justify-between border-t border-dim/10 pt-2.5">
                        <StatusBadge
                          kind="player"
                          status={sp.status}
                          label={t.core.playerStatuses[sp.status]}
                        />
                        <span className="inline-flex items-center gap-1.5 font-mono text-[11px] text-dim">
                          {format(t.profile.route.usedRerolls, { count: sp.rerollsUsed })}
                          <ArrowRightIcon
                            className="size-3 text-dim transition-all group-hover:translate-x-0.5 group-hover:text-amber"
                            aria-hidden
                          />
                        </span>
                      </div>
                    </div>
                  </Link>
                );
              })}
            </div>
          )}
        </section>

        {/* moves timeline */}
        <section className="lg:col-span-2">
          <h2 className="font-display mb-3 flex items-center gap-2 text-sm uppercase tracking-widest text-amber">
            <MapIcon className="h-4 w-4" aria-hidden />
            {t.profile.movesHeading}
          </h2>
          {!activeParticipation ? (
            <div className="hud-card p-6 text-center font-mono text-xs uppercase tracking-widest text-dim">
              {t.profile.hero.noActiveRun}
            </div>
          ) : recentMoves.length === 0 ? (
            <EmptyState>{t.profile.emptyMoves}</EmptyState>
          ) : (
            <div className="relative">
              <div
                className="pointer-events-none absolute bottom-0 left-[11px] top-1 w-px bg-gradient-to-b from-amber/40 via-dim/15 to-transparent"
                aria-hidden
              />
              <ul className="space-y-3">
                {recentMoves.map((move, mi) => (
                  <li
                    key={move.id}
                    className="animate-hud-rise relative flex gap-3"
                    style={{ animationDelay: `${Math.min(mi * 30, 300)}ms` }}
                  >
                    <span className="relative z-10 mt-1 flex size-6 shrink-0 items-center justify-center border border-amber bg-amber text-[10px] font-bold text-black [clip-path:polygon(3px_0,100%_0,100%_calc(100%-3px),calc(100%-3px)_100%,0_100%,0_3px)]">
                      {move.diceResults.length}
                    </span>
                    <div className="hud-card min-w-0 flex-1 p-3">
                      <div className="flex flex-wrap items-baseline justify-between gap-2">
                        <span className="font-mono text-sm">
                          <span className="ammo-counter text-amber">{move.fromPosition}</span>
                          <ArrowRightIcon className="mx-1 inline size-3 text-dim" aria-hidden />
                          <span className="ammo-counter text-amber">{move.toPosition}</span>
                          {move.cellLandedType ? (
                            <Badge variant="sky" size="sm" className="ml-2 align-middle">
                              {t.core.cellTypes[move.cellLandedType]}
                            </Badge>
                          ) : null}
                        </span>
                        <PlayerTime at={move.createdAt.toISOString()} className="shrink-0 font-mono text-xs text-dim" />
                      </div>
                      <div className="mt-2 flex flex-wrap items-center gap-2">
                        <span className="inline-flex items-center gap-1 border border-amber/20 bg-amber/10 px-2 py-0.5 font-mono text-xs text-amber">
                          {move.diceResults.join(" + ")}{" "}
                          <span className="text-dim/60">{t.profile.diceLabel}</span>
                        </span>
                        <Link className="text-sm text-amber hover:underline" href={`/board?cell=${move.toPosition}#adventure-map`}>
                          {t.profile.memory.openMap}
                        </Link>
                      </div>
                    </div>
                  </li>
                ))}
              </ul>
              <div className="mt-3 text-center">
                <Link
                  href="/board"
                  className="inline-flex border border-dim/20 px-3 py-1.5 font-mono text-[11px] uppercase tracking-widest text-dim hover:border-amber/40 hover:text-amber"
                >
                  {t.seasons.overview.viewBoard} <ArrowRightIcon className="size-3.5" aria-hidden />
                </Link>
              </div>
            </div>
          )}
        </section>
      </div>
    </PageContainer>
  );
}
