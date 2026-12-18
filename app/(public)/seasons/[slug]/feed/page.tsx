import { notFound } from "next/navigation";

import { FeedScreen, type FeedSearch } from "@/components/feed/FeedScreen";
import { getT } from "@/lib/i18n/server";
import { getSeasonBySlug } from "@/lib/modules/season/repository/seasons";

type Params = Promise<{ slug: string }>;

export async function generateMetadata({ params }: { params: Params }) {
  const { slug } = await params;
  const { t } = await getT();
  const season = await getSeasonBySlug(slug);
  if (!season || season.status === "draft") return { title: t.seasons.detail.notFound };
  return { title: `${season.title} · ${t.feed.metaTitle}` };
}

export default async function SeasonFeedPage({ params, searchParams }: {
  params: Params;
  searchParams: Promise<FeedSearch>;
}) {
  const { slug } = await params;
  const season = await getSeasonBySlug(slug);
  if (!season || season.status === "draft") notFound();
  return <FeedScreen season={season} query={await searchParams} showSeasonNav />;
}
