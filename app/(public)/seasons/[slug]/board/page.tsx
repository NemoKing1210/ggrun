import { notFound } from "next/navigation";

import { BackLink } from "@/components/ui/BackLink";

import { CELL_THEME } from "@/components/board/cell-theme";
import { BoardView } from "@/components/board/board-view";
import { getBoardScreen } from "@/components/board/get-board-screen";
import { BoardLiveRefresh } from "@/components/board/board-live-refresh";
import { LiveBadge } from "@/components/realtime/season-live";
import { SeasonTabs } from "@/components/seasons/SeasonTabs";
import { PageContainer } from "@/components/ui/PageContainer";
import { EmptyState, PageHeader } from "@/components/ui/page-header";
import { StatusBadge } from "@/components/ui/status";
import { format } from "@/lib/i18n/format";
import { getT } from "@/lib/i18n/server";
import { getSeasonBySlug } from "@/lib/modules/season/repository/seasons";

export async function generateMetadata({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const { t } = await getT();
  const season = await getSeasonBySlug(slug);
  if (!season) return { title: t.seasons.detail.notFound };
  return { title: `${season.title} · ${t.board.metaTitle}` };
}

export default async function SeasonBoardPage({ params, searchParams }: {
  params: Promise<{ slug: string }>;
  searchParams: Promise<{ cell?: string | string[] }>;
}) {
  const { slug } = await params;
  const { t } = await getT();
  const season = await getSeasonBySlug(slug);
  if (!season) notFound();

  const kicker = format(t.core.common.seasonKicker, { season: season.title });

  const screen = await getBoardScreen(season, (await searchParams).cell);
  if (screen.state !== "ready") {
    return (
      <PageContainer>
        <BackLink href="/seasons" label={t.seasons.detail.backToArchive} />
        <PageHeader
          kicker={kicker}
          title={t.board.pageTitle}
          right={
            <StatusBadge
              kind="season"
              status={season.status}
              label={t.core.seasonStatuses[season.status]}
            />
          }
        />
        <SeasonTabs slug={season.slug} t={t} />
        <div className="mt-6">
          <EmptyState>{screen.state === "no-board" ? t.board.emptyNoBoard : t.board.emptyNoCells}</EmptyState>
        </div>
      </PageContainer>
    );
  }

  return (
    <PageContainer>
      <PageHeader
        kicker={kicker}
        title={t.board.pageTitle}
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
      <BoardLiveRefresh seasonId={season.id} />
      <div className="mt-6">
        <BoardView key={`${screen.boardId}:${screen.props.initialPosition ?? ""}`} {...screen.props} />
      </div>
      <ul className="mt-8 flex flex-wrap gap-x-5 gap-y-2">
        {(Object.keys(CELL_THEME) as Array<keyof typeof CELL_THEME>)
          .filter((type) => type !== "normal")
          .map((type) => (
            <li key={type} className="flex items-center gap-2">
              <span className={`inline-block size-3 ${CELL_THEME[type].dot}`} aria-hidden />
              <span className="font-mono text-xs uppercase tracking-widest text-dim">
                {t.core.cellTypes[type]}
              </span>
            </li>
          ))}
      </ul>
    </PageContainer>
  );
}
