import { LeaderboardScreen } from "@/components/leaderboard/LeaderboardScreen";
import { SeasonMissing } from "@/components/ui/season-missing";
import { getT } from "@/lib/i18n/server";
import { getActiveSeason } from "@/lib/modules/season/repository/seasons";

export async function generateMetadata() {
  const { t } = await getT();
  return { title: t.leaderboard.metaTitle };
}

export default async function LeaderboardPage() {
  const season = await getActiveSeason();
  return season ? <LeaderboardScreen season={season} /> : <SeasonMissing />;
}
