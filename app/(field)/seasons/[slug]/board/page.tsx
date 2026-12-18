import { BoardBar } from "@/components/board/BoardBar";
import { notFound } from "next/navigation";

import { CELL_THEME } from "@/components/board/cell-theme";
import { BoardView } from "@/components/board/board-view";
import { getBoardScreen, getBoardViewer } from "@/components/board/get-board-screen";
import { BoardLiveRefresh } from "@/components/board/board-live-refresh";
import { LiveBadge } from "@/components/realtime/season-live";
import { SeasonTabs } from "@/components/seasons/SeasonTabs";
import { PageContainer } from "@/components/ui/PageContainer";
import { EmptyState } from "@/components/ui/page-header";
import { StatusBadge } from "@/components/ui/status";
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

  const screen = await getBoardScreen(season, (await searchParams).cell);
  if (screen.state !== "ready") {
    return (
      <>
        <BoardBar title={season.title} seasonSlug={season.slug} character={{ viewer: await getBoardViewer() }} />
        <PageContainer>
          <EmptyState>{screen.state === "no-board" ? t.board.emptyNoBoard : t.board.emptyNoCells}</EmptyState>
        </PageContainer>
      </>
    );
  }

  return (
    <PageContainer className="board-page">
      <BoardLiveRefresh seasonId={season.id} />
      <BoardView key={`${screen.boardId}:${screen.props.initialPosition ?? ""}`} {...screen.props}
        seasonSlug={season.slug}
        seasonTitle={season.title}
        seasonStatus={<StatusBadge kind="season" status={season.status} label={t.core.seasonStatuses[season.status]} />}
        seasonNav={<>
          <LiveBadge seasonId={season.id} labels={{
            online: t.feed.live, offline: t.feed.offline, syncing: t.feed.updating, watching: t.feed.watching,
          }} />
          <SeasonTabs slug={season.slug} t={t} />
        </>}
      />
      <ul className="board-context mt-8 flex flex-wrap gap-x-5 gap-y-2">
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
