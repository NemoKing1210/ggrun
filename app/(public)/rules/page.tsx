import Link from "next/link";
import { SeasonRulesContent } from "@/components/rules/SeasonRulesContent";
import { PageContainer } from "@/components/ui/PageContainer";
import { PageHeader } from "@/components/ui/page-header";
import { StatusBadge } from "@/components/ui/status";
import { SeasonMissing } from "@/components/ui/season-missing";
import { getCurrentUser } from "@/lib/infrastructure/auth/session";
import { getActiveSeason } from "@/lib/modules/season/repository/seasons";
import { getT } from "@/lib/i18n/server";
import { format } from "@/lib/i18n/format";

export async function generateMetadata() {
  const { t } = await getT();
  return { title: t.rules.metaTitle };
}

export default async function RulesPage() {
  const [{ t }, season, user] = await Promise.all([getT(), getActiveSeason(), getCurrentUser()]);
  if (!season) return <SeasonMissing />;

  return (
    <PageContainer>
      <PageHeader
        kicker={`${t.rules.kicker} • ${format(t.core.common.seasonKicker, { season: season.title })}`}
        title={t.rules.pageTitle}
        right={
          <StatusBadge
            kind="season"
            status={season.status}
            label={t.core.seasonStatuses[season.status]}
          />
        }
      />
      <div className="mb-4 flex flex-wrap gap-x-4 gap-y-1">
        <Link href={user ? "/dashboard" : "/register"} className="hud-btn inline-flex min-h-11 items-center gap-2">
          {user ? t.core.nav.dashboard : t.core.auth.heroTitleRegister}
        </Link>
        <Link href="/board" className="inline-flex min-h-11 items-center text-amber hover:underline">{t.rules.viewBoard}</Link>
        <Link href="/leaderboard" className="inline-flex min-h-11 items-center hover:text-amber">{t.rules.viewLeaderboard}</Link>
      </div>
      <SeasonRulesContent season={season} />
    </PageContainer>
  );
}
