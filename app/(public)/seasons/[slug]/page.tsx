import Link from "next/link";
import { ArrowLeftIcon, ArrowRightIcon } from "@heroicons/react/24/outline";
import { notFound } from "next/navigation";
import { PageHeader } from "@/components/ui/page-header";
import { PageContainer } from "@/components/ui/PageContainer";
import { StatusBadge } from "@/components/ui/status";
import { LiveBadge, LiveFlash, SeasonLiveRefresh } from "@/components/realtime/season-live";
import { SeasonTabs } from "@/components/seasons/SeasonTabs";
import { BotBadge } from "@/components/ui/BotBadge";
import { isBotUsername } from "@/lib/shared/utils/bots";
import { CELL_THEME } from "@/components/board/cell-theme";
import { getT } from "@/lib/i18n/server";
import { format } from "@/lib/i18n/format";
import {
  getSeasonBySlug,
  getMainBoard,
  getBoardCells,
} from "@/lib/modules/season/repository/seasons";
import { getLeaderboard, getSeasonStats } from "@/lib/modules/season/repository/players";
import { PlayerTime } from "@/components/ui/PlayerTime";
import { AvatarWithPresence } from "@/components/ui/Presence";
import { AvatarFallback } from "@/components/ui/AvatarFallback";

export async function generateMetadata({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const { t } = await getT();
  const season = await getSeasonBySlug(slug);
  if (!season) return { title: t.seasons.detail.notFound };
  return { title: `${season.title} — ${t.seasons.metaTitle}` };
}

export default async function SeasonOverviewPage({
  params,
}: {
  params: Promise<{ slug: string }>;
}) {
  const { slug } = await params;
  const { t, locale } = await getT();
  const season = await getSeasonBySlug(slug);
  if (!season) notFound();

  const kicker = format(t.core.common.seasonKicker, { season: season.title });

  const [board, leaderboard, stats] = await Promise.all([
    getMainBoard(season.id),
    getLeaderboard(season.id),
    getSeasonStats(season.id),
  ]);

  const cells = board ? await getBoardCells(board.id) : [];
  const top = leaderboard.slice(0, 5);

  const archived = season.status === "finished" || season.status === "archived";
  const profileLink = (name: string) => `/players/${encodeURIComponent(name)}${archived ? `?run=${encodeURIComponent(season.slug)}#season-memory` : ""}`;
  return (
    <PageContainer>
      <SeasonLiveRefresh seasonId={season.id} labels={{ updated: t.feed.updated }} />
      <div className="mb-4">
        <Link
          href="/seasons"
          className="inline-flex items-center gap-1 font-mono text-xs uppercase tracking-widest text-dim hover:text-amber"
        >
          <ArrowLeftIcon className="h-3 w-3" aria-hidden />
          {t.seasons.detail.backToArchive}
        </Link>
      </div>

      <PageHeader
        kicker={kicker}
        title={season.title}
        right={
          <span className="inline-flex flex-wrap items-center gap-2">
            <LiveBadge
              seasonId={season.id}
              labels={{
                online: t.feed.live,
                offline: t.feed.offline,
                syncing: t.feed.updating,
                watching: t.feed.watching,
              }}
            />
            <StatusBadge
              kind="season"
              status={season.status}
              label={t.core.seasonStatuses[season.status]}
            />
          </span>
        }
      />

      <SeasonTabs slug={season.slug} t={t} />

      <LiveFlash seasonId={season.id} className="mt-6 grid gap-6 lg:grid-cols-3">
        {/* Season info */}
        <div className="hud-card animate-hud-rise p-5">
          <h2 className="font-display text-sm uppercase tracking-widest text-amber">
            {t.seasons.overview.seasonInfoTitle}
          </h2>
          <dl className="mt-3 space-y-2 font-mono text-xs">
            <div className="flex justify-between">
              <dt className="text-dim">{t.core.common.status}</dt>
              <dd>{t.core.seasonStatuses[season.status]}</dd>
            </div>
            <div className="flex justify-between">
              <dt className="text-dim">{t.seasons.card.startedAt}</dt>
              <dd>{season.startedAt ? <PlayerTime at={season.startedAt.toISOString()} year /> : "—"}</dd>
            </div>
            <div className="flex justify-between">
              <dt className="text-dim">{t.seasons.card.finishedAt}</dt>
              <dd>{season.finishedAt ? <PlayerTime at={season.finishedAt.toISOString()} year /> : "—"}</dd>
            </div>
            <div className="flex justify-between">
              <dt className="text-dim">{t.seasons.card.cells}</dt>
              <dd>{cells.length}</dd>
            </div>
            <div className="flex justify-between">
              <dt className="text-dim">{t.core.nav.board}</dt>
              <dd>{board?.name === "Main board" ? t.seasons.overview.mainBoard : board?.name ?? "—"}</dd>
            </div>
          </dl>
          {season.status === "active" ? (
            <p className="mt-3 border border-amber/40 bg-amber/10 px-2 py-1 font-mono text-xs text-amber">
              {t.seasons.detail.currentBadge}
            </p>
          ) : null}
        </div>

        {/* Stats */}
        <div className="hud-card animate-hud-rise p-5" style={{ animationDelay: "60ms" }}>
          <h2 className="font-display text-sm uppercase tracking-widest text-amber">
            {t.seasons.overview.statsTitle}
          </h2>
          <div className="mt-3 grid grid-cols-2 gap-2">
            <div className="border border-dim/30 bg-background p-2 text-center">
              <div className="ammo-counter text-lg text-amber">{leaderboard.length}</div>
              <div className="font-mono text-[10px] uppercase tracking-widest text-dim">
                {t.seasons.overview.statPlayers}
              </div>
            </div>
            <div className="border border-dim/30 bg-background p-2 text-center">
              <div className="ammo-counter text-lg text-amber">{stats.totalMoves}</div>
              <div className="font-mono text-[10px] uppercase tracking-widest text-dim">
                {t.seasons.overview.statMoves}
              </div>
            </div>
            <div className="border border-dim/30 bg-background p-2 text-center">
              <div className="ammo-counter text-lg text-military">{stats.passedRolls}</div>
              <div className="font-mono text-[10px] uppercase tracking-widest text-dim">
                {t.seasons.overview.statPassed}
              </div>
            </div>
            <div className="border border-dim/30 bg-background p-2 text-center">
              <div className="ammo-counter text-lg text-danger">{stats.droppedRolls}</div>
              <div className="font-mono text-[10px] uppercase tracking-widest text-dim">
                {t.seasons.overview.statDropped}
              </div>
            </div>
          </div>
        </div>

        {/* Top players */}
        <div className="hud-card animate-hud-rise p-5" style={{ animationDelay: "120ms" }}>
          <h2 className="font-display text-sm uppercase tracking-widest text-amber">
            {t.seasons.overview.topPlayersTitle}
          </h2>
          {top.length === 0 ? (
            <p className="mt-3 text-sm text-dim">{t.seasons.overview.noPlayers}</p>
          ) : (
            <ol className="mt-3 space-y-2">
              {top.map((p, idx) => (
                <li
                  key={p.id}
                  className="animate-hud-rise flex items-center gap-2"
                  style={{ animationDelay: `${Math.min(idx * 30, 200)}ms` }}
                >
                  <span className="ammo-counter w-6 shrink-0 text-center text-xs text-dim">
                    #{idx + 1}
                  </span>
                  <AvatarWithPresence
                    lastSeenAt={p.lastSeenAt}
                    size="sm"
                    locale={locale}
                    href={profileLink(p.username)}
                  >
                    {p.avatarUrl ? (
                      // eslint-disable-next-line @next/next/no-img-element
                      <img
                        src={p.avatarUrl}
                        alt={p.displayName ?? p.username}
                        loading="lazy"
                        decoding="async"
                        className="size-7 object-cover"
                      />
                    ) : (
                      <AvatarFallback
                        seed={p.username}
                        name={p.displayName ?? p.username}
                        className="size-7"
                        emojiClassName="text-sm"
                      />
                    )}
                  </AvatarWithPresence>
                  <Link
                    href={profileLink(p.username)}
                    className="flex-1 truncate font-mono text-sm hover:text-amber"
                  >
                    {p.displayName ?? p.username}
                  </Link>
                  {isBotUsername(p.username) ? <BotBadge label={t.core.common.bot} /> : null}
                  <span className="font-mono text-xs text-amber">#{p.position}</span>
                  <Link
                    href={profileLink(p.username)}
                    className="inline-flex items-center justify-center border border-dim/40 px-1 py-0.5 text-dim hover:text-amber"
                    aria-label={p.username}
                  >
                    <ArrowRightIcon className="h-3 w-3" aria-hidden />
                  </Link>
                </li>
              ))}
            </ol>
          )}
          <Link
            href={`/seasons/${season.slug}/leaderboard`}
            className="mt-3 inline-flex items-center gap-1 font-mono text-xs text-amber hover:underline"
          >
            {t.seasons.overview.viewLeaderboard}
            <ArrowRightIcon className="h-3 w-3" aria-hidden />
          </Link>
        </div>
      </LiveFlash>

      {/* Board preview */}
      <section className="mt-6 hud-card animate-hud-rise p-5" style={{ animationDelay: "60ms" }}>
        <div className="flex items-center justify-between">
          <h2 className="font-display text-sm uppercase tracking-widest text-amber">
            {t.seasons.overview.boardPreviewTitle}
          </h2>
          <Link
            href={`/seasons/${season.slug}/board`}
            className="inline-flex items-center gap-1 font-mono text-xs text-amber hover:underline"
          >
            {t.seasons.overview.viewBoard}
            <ArrowRightIcon className="h-3 w-3" aria-hidden />
          </Link>
        </div>
        {cells.length === 0 ? (
          <p className="mt-3 text-sm text-dim">{t.seasons.overview.noBoard}</p>
        ) : (
          <div className="mt-3 grid grid-cols-8 gap-1 sm:grid-cols-12">
            {cells.slice(0, 48).map((cell) => {
              const theme = CELL_THEME[cell.cellType];
              return (
                <div
                  key={cell.id}
                  className={`flex aspect-square items-center justify-center border text-[10px] ${theme.box}`}
                  title={`${cell.position}: ${t.core.cellTypes[cell.cellType]}${cell.label ? ` — ${cell.label}` : ""}`}
                >
                  <span className="ammo-counter">{cell.position}</span>
                </div>
              );
            })}
            {cells.length > 48 ? (
              <div className="col-span-full text-center font-mono text-xs text-dim">
                {format(t.seasons.overview.moreCells, { count: cells.length - 48 })}
              </div>
            ) : null}
          </div>
        )}
      </section>

      {/* Quick links */}
      <div className="mt-6 grid gap-3 sm:grid-cols-3">
        <Link
          href={`/seasons/${season.slug}/feed`}
          className="hud-card animate-hud-rise p-4 hover:brightness-110"
        >
          <div className="font-mono text-xs uppercase tracking-widest text-dim">
            {t.seasons.tabs.feed}
          </div>
          <div className="mt-1 inline-flex items-center gap-1 font-mono text-xs text-amber">
            {t.seasons.overview.viewFeed}
            <ArrowRightIcon className="h-3 w-3" aria-hidden />
          </div>
        </Link>
        <Link
          href={`/seasons/${season.slug}/rules`}
          className="hud-card animate-hud-rise p-4 hover:brightness-110"
          style={{ animationDelay: "60ms" }}
        >
          <div className="font-mono text-xs uppercase tracking-widest text-dim">
            {t.seasons.tabs.rules}
          </div>
          <div className="mt-1 line-clamp-2 text-sm text-dim">
            {season.rulesMd?.trim() ? season.rulesMd.slice(0, 100) : t.rules.sections.flow}
          </div>
          <div className="mt-1 inline-flex items-center gap-1 font-mono text-xs text-amber">
            {t.seasons.overview.viewRules}
            <ArrowRightIcon className="h-3 w-3" aria-hidden />
          </div>
        </Link>
        <Link
          href={`/seasons/${season.slug}/leaderboard`}
          className="hud-card animate-hud-rise p-4 hover:brightness-110"
          style={{ animationDelay: "120ms" }}
        >
          <div className="font-mono text-xs uppercase tracking-widest text-dim">
            {t.seasons.tabs.leaderboard}
          </div>
          <div className="mt-1 font-display text-lg">{format(t.seasons.card.participants, { count: leaderboard.length })}</div>
          <div className="mt-1 inline-flex items-center gap-1 font-mono text-xs text-amber">
            {t.seasons.overview.viewLeaderboard}
            <ArrowRightIcon className="h-3 w-3" aria-hidden />
          </div>
        </Link>
      </div>
    </PageContainer>
  );
}
