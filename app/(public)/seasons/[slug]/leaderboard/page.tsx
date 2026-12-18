import { notFound } from "next/navigation";

import { LeaderboardScreen } from "@/components/leaderboard/LeaderboardScreen";
import { getT } from "@/lib/i18n/server";
import { getSeasonBySlug } from "@/lib/modules/season/repository/seasons";

type Props = { params: Promise<{ slug: string }> };

export async function generateMetadata({ params }: Props) {
  const { slug } = await params;
  const { t } = await getT();
  const season = await getSeasonBySlug(slug);
  if (!season || season.status === "draft") return { title: t.seasons.detail.notFound };
  return { title: `${season.title} · ${t.leaderboard.metaTitle}` };
}

export default async function SeasonLeaderboardPage({ params }: Props) {
  const { slug } = await params;
  const season = await getSeasonBySlug(slug);
  if (!season || season.status === "draft") notFound();
  return <LeaderboardScreen season={season} showSeasonNav />;
}
