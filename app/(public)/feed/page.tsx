import { FeedScreen, type FeedSearch } from "@/components/feed/FeedScreen";
import { SeasonMissing } from "@/components/ui/season-missing";
import { getT } from "@/lib/i18n/server";
import { getActiveSeason } from "@/lib/modules/season/repository/seasons";

export async function generateMetadata() {
  const { t } = await getT();
  return { title: t.feed.metaTitle };
}

export default async function FeedPage({ searchParams }: { searchParams: Promise<FeedSearch> }) {
  const season = await getActiveSeason();
  return season ? <FeedScreen season={season} query={await searchParams} /> : <SeasonMissing />;
}
