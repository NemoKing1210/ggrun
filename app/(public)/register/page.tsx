import type { Metadata } from "next";
import Link from "next/link";
import { ArrowRightIcon } from "@heroicons/react/24/outline";

import { RegisterForm } from "@/components/auth/RegisterForm";
import { PageContainer } from "@/components/ui/PageContainer";
import { format } from "@/lib/i18n/format";
import { getT } from "@/lib/i18n/server";
import { getActiveSeason } from "@/lib/modules/season/repository/seasons";
import { getSiteSettings } from "@/lib/modules/site-settings/repository/site-settings";

export async function generateMetadata(): Promise<Metadata> {
  const { t } = await getT();
  return { title: t.core.auth.registerMetaTitle };
}

export default async function RegisterPage({ searchParams }: { searchParams: Promise<{ invite?: string }> }) {
  const [{ t }, settings, season, { invite }] = await Promise.all([
    getT(), getSiteSettings(), getActiveSeason(), searchParams,
  ]);
  const auth = t.core.auth;
  const steps = [auth.step1, auth.step2, auth.step3];

  return (
    <PageContainer>
      <div className="grid items-start gap-6 lg:grid-cols-5">
        <div className="lg:col-span-3">
          <RegisterForm invite={invite} registrationEnabled={settings.registrationEnabled} maintenanceMode={settings.maintenanceMode} />
        </div>
        <section className="hud-card p-5 sm:p-6 lg:col-span-2">
          <h2 className="font-display text-xl uppercase tracking-wide text-amber">{auth.heroTitleRegister}</h2>
          <p className="mt-2 text-base leading-snug text-zinc-300">{auth.heroTextRegister}</p>
          <ol className="mt-4 grid gap-2">
            {steps.map((step, index) => (
              <li key={step} className="flex items-start gap-3 border border-dim/20 bg-background/40 p-3 text-base leading-snug">
                <span aria-hidden className="ammo-counter inline-flex size-6 shrink-0 items-center justify-center bg-amber text-sm text-black">
                  {index + 1}
                </span>
                {step}
              </li>
            ))}
          </ol>
          {season ? (
            <Link href={`/seasons/${season.slug}/rules`} className="mt-4 flex min-h-11 items-center gap-3 border-t border-dim/30 pt-3 hover:text-amber">
              <div>
                <p className="text-sm text-dim">{format(t.core.common.seasonKicker, { season: season.title })}</p>
                <p className="font-display uppercase tracking-wide text-amber">{t.seasons.overview.viewRules}</p>
              </div>
              <ArrowRightIcon className="ml-auto size-4 shrink-0" aria-hidden />
            </Link>
          ) : <p className="mt-4 text-base text-dim">{t.core.dashboard.noActiveSeason}</p>}
        </section>
      </div>
    </PageContainer>
  );
}
