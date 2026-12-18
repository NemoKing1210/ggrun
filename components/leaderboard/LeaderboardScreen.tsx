import { LiveBadge, LiveFlash, SeasonLiveRefresh } from "@/components/realtime/season-live";
import { SeasonTabs } from "@/components/seasons/SeasonTabs";
import { BackLink } from "@/components/ui/BackLink";
import { PageContainer } from "@/components/ui/PageContainer";
import { EmptyState, PageHeader } from "@/components/ui/page-header";
import { StatusBadge } from "@/components/ui/status";
import type { Season } from "@/db/schema";
import { format } from "@/lib/i18n/format";
import { getT } from "@/lib/i18n/server";
import { getCurrentUser } from "@/lib/infrastructure/auth/session";
import { parseSeasonConfig } from "@/lib/modules/game/service/helpers";
import { getSeasonRegistry } from "@/lib/modules/iee/registry";
import { effectBadgesBySeason } from "@/lib/modules/iee/repository";
import { getLeaderboard } from "@/lib/modules/season/repository/players";
import { Standings } from "./Standings";

export async function LeaderboardScreen({ season, showSeasonNav }: {
  season: Season;
  showSeasonNav?: boolean;
}) {
  const [{ t, locale }, viewer, rows, effects] = await Promise.all([
    getT(),
    getCurrentUser(),
    getLeaderboard(season.id),
    getSeasonRegistry(season.id).then((registry) => effectBadgesBySeason(season.id, registry)),
  ]);
  const { board } = parseSeasonConfig(season.config);
  const closed = season.status === "finished" || season.status === "archived";

  return (
    <PageContainer>
      <SeasonLiveRefresh seasonId={season.id} labels={{ updated: t.feed.updated }} />
      {showSeasonNav && <BackLink href="/seasons" label={t.seasons.detail.backToArchive} />}
      <PageHeader
        kicker={format(t.core.common.seasonKicker, { season: season.title })}
        title={t.leaderboard.pageTitle}
        right={
          <span className="inline-flex flex-wrap items-center gap-2">
            {season.status === "active" && (
              <LiveBadge seasonId={season.id} labels={{
                online: t.feed.live,
                offline: t.feed.offline,
                syncing: t.feed.updating,
                watching: t.feed.watching,
              }} />
            )}
            <StatusBadge kind="season" status={season.status} label={t.core.seasonStatuses[season.status]} />
          </span>
        }
      />
      {showSeasonNav && <SeasonTabs slug={season.slug} t={t} />}
      <LiveFlash seasonId={season.id} className="mt-4">
        {rows.length ? (
          <Standings
            rows={rows}
            viewerId={viewer?.id}
            effects={effects}
            seasonSlug={season.slug}
            closed={closed}
            boardSize={board.size}
            linear={!board.loop && !board.crossroads}
            locale={locale}
            t={t}
          />
        ) : <EmptyState>{t.leaderboard.empty}</EmptyState>}
      </LiveFlash>
    </PageContainer>
  );
}
