import type { Metadata } from "next";
import Link from "next/link";
import { ArrowRightIcon, BookOpenIcon, MapIcon } from "@heroicons/react/24/outline";

import { LoginForm } from "@/components/auth/LoginForm";
import { PageContainer } from "@/components/ui/PageContainer";
import { format } from "@/lib/i18n/format";
import { getT } from "@/lib/i18n/server";
import { getActiveSeason } from "@/lib/modules/season/repository/seasons";

export async function generateMetadata(): Promise<Metadata> {
  const { t } = await getT();
  return { title: t.core.auth.loginMetaTitle };
}

export default async function LoginPage() {
  const [{ t }, season] = await Promise.all([getT(), getActiveSeason()]);
  return (
    <PageContainer>
      <div className="grid items-start gap-6 lg:grid-cols-5">
        <div className="lg:col-span-3">
          <LoginForm />
        </div>
        <section className="hud-card p-5 sm:p-6 lg:col-span-2">
          <h2 className="font-display text-xl uppercase tracking-wide text-amber">{t.core.auth.heroTitleLogin}</h2>
          <p className="mt-2 text-base leading-snug text-zinc-300">{t.core.auth.heroTextLogin}</p>
          <p className="mt-4 border-t border-dim/30 pt-3 text-base">
            {season ? format(t.core.common.seasonKicker, { season: season.title }) : t.core.dashboard.noActiveSeason}
          </p>
          <div className="mt-2 flex flex-wrap gap-x-4">
            {season ? (
              <>
                <Link href="/rules" className="inline-flex min-h-11 items-center gap-2 text-amber hover:underline">
                  <BookOpenIcon className="size-4" aria-hidden />{t.seasons.overview.viewRules}
                </Link>
                <Link href="/board" className="inline-flex min-h-11 items-center gap-2 hover:text-amber">
                  <MapIcon className="size-4" aria-hidden />{t.seasons.overview.viewBoard}
                </Link>
              </>
            ) : (
              <Link href="/seasons" className="inline-flex min-h-11 items-center gap-2 text-amber hover:underline">
                {t.core.nav.seasons}<ArrowRightIcon className="size-4" aria-hidden />
              </Link>
            )}
          </div>
        </section>
      </div>
    </PageContainer>
  );
}
