import { SeasonTabs } from "@/components/seasons/SeasonTabs";
import { BackLink } from "@/components/ui/BackLink";
import { PageContainer } from "@/components/ui/PageContainer";
import { PageHeader } from "@/components/ui/page-header";
import { StatusBadge } from "@/components/ui/status";
import type { Season } from "@/db/schema";
import { isFeedFilterKey } from "@/lib/engine/feed/filters";
import { format } from "@/lib/i18n/format";
import { getT } from "@/lib/i18n/server";
import { getCurrentUser } from "@/lib/infrastructure/auth/session";
import { getEventFeed, getSeasonPlayerForUser } from "@/lib/modules/season/repository/players";
import { FeedExplorer } from "./feed-explorer";
import { FEED_LIMIT, serializeFeedRows } from "./feed-wire";

export type FeedSearch = { filter?: string; mine?: string };

export async function FeedScreen({ season, query, showSeasonNav }: {
  season: Season;
  query: FeedSearch;
  showSeasonNav?: boolean;
}) {
  const [{ t }, rows, player] = await Promise.all([
    getT(),
    getEventFeed(season.id, FEED_LIMIT),
    getCurrentUser().then((user) => user && getSeasonPlayerForUser(season.id, user.id)),
  ]);

  return (
    <PageContainer>
      {showSeasonNav && <BackLink href="/seasons" label={t.seasons.detail.backToArchive} />}
      <PageHeader
        kicker={format(t.core.common.seasonKicker, { season: season.title })}
        title={t.feed.pageTitle}
        right={<StatusBadge kind="season" status={season.status} label={t.core.seasonStatuses[season.status]} />}
      />
      {showSeasonNav && <SeasonTabs slug={season.slug} t={t} />}
      <div className="mt-4">
        <FeedExplorer
          key={season.id}
          seasonId={season.id}
          seasonSlug={season.slug}
          status={season.status}
          viewerPlayerId={player?.id}
          initialRows={serializeFeedRows(rows)}
          initialFilter={isFeedFilterKey(query.filter) ? query.filter : "all"}
          initialMine={query.mine === "1"}
        />
      </div>
    </PageContainer>
  );
}
