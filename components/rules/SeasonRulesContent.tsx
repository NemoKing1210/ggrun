import type { Season } from "@/db/schema";
import { DEFAULT_SEASON_CONFIG, SeasonConfigSchema } from "@/lib/engine";
import { getT } from "@/lib/i18n/server";
import { getSeasonRegistry } from "@/lib/modules/iee/registry";

import { AutoRulesView } from "./AutoRulesView";
import { Markdown } from "./markdown";

export async function SeasonRulesContent({ season }: { season: Season }) {
  const { t, locale } = await getT();
  const parsed = SeasonConfigSchema.safeParse(season.config);
  const config = parsed.success ? parsed.data : DEFAULT_SEASON_CONFIG;

  if (config.rules.mode === "manual") {
    if (!season.rulesMd?.trim()) {
      return (
        <div className="hud-card p-6 text-center">
          <p className="font-display text-lg uppercase tracking-wide text-amber">{t.rules.empty}</p>
          <p className="mt-2 text-base text-zinc-300">{t.rules.emptyHint}</p>
        </div>
      );
    }
    return (
      <article className="hud-card p-5 sm:p-8">
        <p className="mb-4 border-l-2 border-amber pl-3 text-base text-zinc-300">{t.rules.manualHint}</p>
        <Markdown source={season.rulesMd} />
      </article>
    );
  }

  const registry = await getSeasonRegistry(season.id);
  return (
    <AutoRulesView
      season={season}
      config={config}
      t={t}
      locale={locale}
      entries={registry.viewsByKey()}
      pool={registry.pool()}
    />
  );
}
