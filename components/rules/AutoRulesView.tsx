import type { SeasonConfig } from "@/lib/engine/types";
import { DIFFICULTY_STEPS, difficultyChallengeEnabled } from "@/lib/engine/board/difficulty-challenge";
import { milestonePositions, routeChapters } from "@/lib/engine/board/milestones";
import { expeditionLocations } from "@/lib/engine/board/expedition";
import { landscapes } from "@/components/board/adventure/layout";
import { BiomeIcon } from "@/components/board/adventure/BiomeIcon";
import { tacticalStopsEnabled } from "@/lib/engine/board/tactical-stops";
import type { Dictionary } from "@/lib/i18n/dictionaries";
import type { Locale } from "@/lib/i18n/config";
import { RuleCatalog } from "./RuleCatalog";
import { ArrowPathIcon, CheckCircleIcon, XCircleIcon } from "@heroicons/react/24/outline";
import type { Season } from "@/db/schema";
import { Badge } from "@/components/ui/Badge";
import { format } from "@/lib/i18n/format";
import { canReroll, RARITY_WEIGHT, type EntryView, type Rarity, type SeasonPoolSlot } from "@/lib/engine";
import { GENRES, TAGS } from "@/lib/modules/catalog/pool/constants";

type Props = {
  season: Season;
  config: SeasonConfig;
  t: Dictionary;
  locale: Locale;
  /**
   * The season's entries as the client sees them, under its tuning — so the
   * rules print the numbers this season plays, not the catalog's defaults.
   */
  entries: Readonly<Record<string, EntryView>>;
  /** How each attached entry drops in this season, by key (its catalog row). */
  pool: Readonly<Record<string, SeasonPoolSlot>>;
};

export function AutoRulesView({ season, config, t, locale, entries, pool }: Props) {
  const rt = t.rules;
  const boardSize = config.board.size;
  const special = config.board.bonusCount + config.board.penaltyCount + config.board.teleportCount + config.board.eventCount;
  const normal = Math.max(0, boardSize - special - (config.board.loop ? 1 : 2));
  const loopHint = config.board.loop ? rt.loopHintActive : rt.loopHintLinear;
  const diceStreak = config.dice.dropStreakMultiplier ? rt.streakOn : rt.streakOff;
  // Points ride on the move both ways — further forward on a pass, further
  // back on a drop (`resolveMovement`); the setting's name is historic.
  const pointsMove = config.points.bonusAddsToRollOnPass;
  const pointsRule = !pointsMove ? rt.bonusOff : config.points.resetBalanceAfterUse ? rt.bonusSpent : rt.bonusKept;

  const { filters } = config.gamePool;
  const primaryTag = filters.primaryTag;
  const filterChips = [
    ...filters.genres, ...filters.tags, ...filters.platforms, ...filters.esrb,
  ];
  if (filters.searchQuery) filterChips.push(`“${filters.searchQuery}”`);
  if (filters.onlyWithCover) filterChips.push(t.admin.settings.onlyWithCoverLabel);
  if (filters.metacriticMin !== null || filters.metacriticMax !== null) {
    filterChips.push(`Metacritic ${filters.metacriticMin ?? "…"}–${filters.metacriticMax ?? "…"}`);
  }
  if (filters.ratingMin !== null || filters.ratingMax !== null) {
    filterChips.push(`${t.admin.catalog.ratingLabel} ${filters.ratingMin ?? "…"}–${filters.ratingMax ?? "…"}`);
  }
  if (filters.yearMin !== null || filters.yearMax !== null) {
    filterChips.push(`${filters.yearMin ?? "…"}–${filters.yearMax ?? "…"}`);
  }

  // --- items, effects and challenges -------------------------------------
  // The rules page is generated from the same catalog the engine runs on, so
  // it cannot describe a season that is not the one being played. Entries
  // attached only because another hands them out do not drop: not listed.
  const iee = config.iee;
  const milestones = milestonePositions(config);
  const chapters = routeChapters(config);
  const sites = expeditionLocations(config);
  const ieeRows = Object.entries(pool)
    .filter(([, entry]) => entry.enabled)
    .flatMap(([key, entry]) => {
      const view = entries[key];
      if (!view) return [];
      // Rarity is a presentation shortcut over `weight` (§9.3): read it back
      // from the tuned weight rather than the entry's default, or a season
      // that made a legendary common would advertise the wrong odds.
      let rarity: Rarity = "common";
      let best = Infinity;
      for (const r of ["common", "rare", "epic", "legendary"] as Rarity[]) {
        const delta = Math.abs(RARITY_WEIGHT[r] - entry.weight);
        if (delta < best) [best, rarity] = [delta, r];
      }
      return [
        {
          key,
          kind: view.kind,
          name: view.name[locale],
          description: view.ruleText[locale],
          glyph: view.glyph,
          art: view.art,
          polarity: entry.polarity,
          rarity,
        },
      ];
    });

  const showIee = iee.enabled && ieeRows.length > 0;
  const opening = iee.enabled && iee.challengeOnFirstRoll && iee.events.length > 0;
  const showTasks = difficultyChallengeEnabled(config) || milestones.length > 0 || sites.length > 0
    || tacticalStopsEnabled(config) || (iee.enabled && iee.lighthouse);
  const allowReroll = canReroll(0, config);
  const d = t.core.dashboard;
  const section = "hud-card px-4 open:pb-4 sm:px-5 sm:open:pb-5";
  const heading = "min-h-12 cursor-pointer py-3 font-display text-base uppercase tracking-wide text-amber";

  return (
    <div className="space-y-3">
      <section className="hud-card p-4 sm:p-5">
        <h2 className="font-display text-xl uppercase tracking-wide text-amber">{rt.sections.flow}</h2>
        <p className="mt-1 text-base leading-snug text-zinc-200">{rt.draw}</p>
        {opening && <p className="mt-2 border-l-2 border-amber pl-3 text-base leading-snug">{rt.ieeFirstRoll}</p>}
        <div className="my-4 grid gap-3 md:grid-cols-3">
          <div className="border border-military/50 bg-military/5 p-3">
            <h3 className="flex items-center gap-2 font-display uppercase tracking-wide">
              <CheckCircleIcon className="size-5 text-emerald-400" aria-hidden />{d.passedButton}
            </h3>
            <p className="mt-1 text-base leading-snug text-zinc-200">{rt.pass}</p>
          </div>
          <div className="border border-danger/50 bg-danger/5 p-3">
            <h3 className="flex items-center gap-2 font-display uppercase tracking-wide">
              <XCircleIcon className="size-5 text-red-400" aria-hidden />{d.dropButton}
            </h3>
            <p className="mt-1 text-base leading-snug text-zinc-200">{rt.drop}</p>
          </div>
          <div className="border border-dim/30 bg-background/40 p-3">
            <h3 className="flex items-center gap-2 font-display uppercase tracking-wide">
              <ArrowPathIcon className="size-5 text-amber" aria-hidden />{d.rerollButton}
            </h3>
            {allowReroll ? (
              <>
                <p className="mt-1 text-base leading-snug text-zinc-200">{rt.swap}{config.rerolls.requireApproval && ` ${rt.swapApproval}`}</p>
                <p className="mt-1 text-base text-amber">{format(rt.rerollsOn, { limit: config.rerolls.limitPerGame })}</p>
              </>
            ) : <p className="mt-1 text-base text-zinc-300">{rt.rerollsOff}</p>}
          </div>
        </div>
        {config.moderation.completionRequireApproval && <p className="mb-1 text-base text-amber">{rt.moderation}</p>}
        <p className="text-base leading-snug text-zinc-300">{rt.movement}</p>
        {config.rerolls.technicalReplacements && (
          <div className="mt-3 border-l-2 border-amber/60 pl-3">
            <h3 className="font-display text-sm uppercase tracking-wide text-amber">{rt.technicalReplacements}</h3>
            <p className="mt-1 text-base leading-snug text-zinc-300">{rt.technicalReplacementsRule}</p>
          </div>
        )}
      </section>

      <h2 className="pt-2 font-display text-lg uppercase tracking-wide">{rt.tocTitle}</h2>
      <details className={section}>
        <summary className={heading}>{rt.sections.dice} · {rt.sections.points}</summary>
        <div className="grid gap-4 lg:grid-cols-2">
          <div>
            <p className="text-base leading-snug">
              {format(rt.diceDetails, { sides: config.dice.sides, pass: config.dice.passDiceCount, drop: config.dice.dropDiceCount, streak: diceStreak })}
            </p>
            <div className="mt-3 grid grid-cols-2 gap-2 font-mono text-sm text-dim">
              <span className="border border-dim/15 bg-raised px-2 py-1 text-center">
                {format(rt.formulaPass, { points: pointsMove ? rt.formulaPointsPass : "" })}
              </span>
              <span className="border border-dim/15 bg-raised px-2 py-1 text-center">
                {format(rt.formulaDrop, {
                  streak: config.dice.dropStreakMultiplier ? rt.formulaStreak : "",
                  points: pointsMove ? rt.formulaPointsDrop : "",
                })}
              </span>
            </div>
            <p className="mt-3 text-base leading-snug text-zinc-300">
              {config.dice.dropStreakMultiplier ? rt.dropStreakOn : rt.dropStreakOff}
              {pointsMove ? ` ${rt.pointsBothWays}` : ""}
            </p>
          </div>
          <div>
            <div className="flex flex-wrap gap-2">
              <Badge variant="neutral">{format(rt.startBadge, { balance: String(config.points.startingBalance) })}</Badge>
              <Badge variant={pointsMove ? "amber" : "dim"}>{pointsMove ? rt.pointsBadgeOn : rt.pointsBadgeOff}</Badge>
              {pointsMove ? (
                <Badge variant={config.points.resetBalanceAfterUse ? "danger" : "dim"}>
                  {config.points.resetBalanceAfterUse ? rt.spentBadge : rt.keptBadge}
                </Badge>
              ) : null}
            </div>
            <p className="mt-3 text-base leading-snug text-zinc-300">
              {format(rt.pointsDetails, { balance: String(config.points.startingBalance), bonus: pointsRule })}
            </p>
          </div>
        </div>
      </details>

      <details className={section}>
        <summary className={heading}>{rt.sections.board} · {season.title}</summary>
        <p className="text-base leading-snug">{loopHint} {rt.cellsText}</p>
        <div className="mt-3 flex flex-wrap gap-1.5">
          <Badge variant="neutral">{t.core.cellTypes.start} · 0</Badge>
          <Badge variant="emerald">{t.core.cellTypes.bonus} ×{config.board.bonusCount}</Badge>
          <Badge variant="danger">{t.core.cellTypes.penalty} ×{config.board.penaltyCount}</Badge>
          <Badge variant="violet">{t.core.cellTypes.teleport} ×{config.board.teleportCount}</Badge>
          <Badge variant="sky">{t.core.cellTypes.event} ×{config.board.eventCount}</Badge>
          <Badge variant="dim">{t.core.cellTypes.normal} ×{normal}</Badge>
          {!config.board.loop && <Badge variant="amber">{t.core.cellTypes.finish} · {boardSize - 1}</Badge>}
        </div>
        <div className="mt-3 h-2 overflow-hidden flex [clip-path:polygon(3px_0,100%_0,100%_calc(100%-3px),calc(100%-3px)_100%,0_100%,0_3px)] border border-dim/15">
          <div className="bg-zinc-600" style={{ flex: 1 }} />
          {config.board.bonusCount > 0 && <div className="bg-emerald-500" style={{ flex: config.board.bonusCount }} />}
          {config.board.penaltyCount > 0 && <div className="bg-red-500" style={{ flex: config.board.penaltyCount }} />}
          {config.board.teleportCount > 0 && <div className="bg-violet-500" style={{ flex: config.board.teleportCount }} />}
          {config.board.eventCount > 0 && <div className="bg-sky-500" style={{ flex: config.board.eventCount }} />}
          <div className="bg-zinc-800" style={{ flex: normal }} />
          {!config.board.loop && <div className="bg-amber" style={{ flex: 1 }} />}
        </div>
        {config.board.crossroads && !config.board.loop && (
          <div className="mt-4 space-y-1 border-l-2 border-amber pl-3 text-base">
            <h4 className="font-display text-sm uppercase tracking-wide text-amber">{t.board.forks.route}</h4>
            <p>{t.board.forks.details}</p>
            <p>{t.board.forks.rules}</p>
            {tacticalStopsEnabled(config) && <p>{t.board.forks.exclusive}</p>}
          </div>
        )}
        {config.board.bypasses && !config.board.crossroads && !config.board.loop && (
          <div className="mt-4 space-y-1.5 border-l-2 border-amber/60 pl-3 text-base leading-snug text-zinc-300">
            <h4 className="font-display text-sm uppercase tracking-wide text-amber">{rt.bypasses}</h4>
            <p>{rt.bypassesRule}</p>
            <p>{rt.bypassesWhen}</p>
            {tacticalStopsEnabled(config) && <p>{rt.bypassesStop}</p>}
          </div>
        )}
      </details>

      <details className={section}>
        <summary className={heading}>{rt.sections.pool}</summary>
        {primaryTag && (
          <p className="text-base text-zinc-200">
            {format(rt.primaryTagRule, { tag: [...GENRES, ...TAGS].find((o) => o.value === primaryTag)?.label ?? primaryTag })}
          </p>
        )}
        {filterChips.length > 0 ? (
          <div className="mt-2">
            <p className="font-mono text-[11px] uppercase tracking-widest text-dim">{rt.filtersLabel}</p>
            <div className="mt-1.5 flex flex-wrap gap-1.5">
              {[...new Set(filterChips)].map((chip) => <Badge key={chip} variant="neutral">{chip}</Badge>)}
            </div>
          </div>
        ) : !primaryTag && <p className="text-base text-zinc-300">{rt.noFilters}</p>}
        <details className="mt-2 border-t border-dim/20">
          <summary className="cursor-pointer py-3 text-base text-amber">{rt.technicalDetails}</summary>
          <p className="text-base leading-snug text-zinc-300">
            {format(rt.poolDetails, {
              source: config.gamePool.source,
              provider: config.gamePool.provider,
              ordering: config.gamePool.filters.ordering,
              candidates: String(config.gamePool.maxCandidates),
              cache: String(config.gamePool.cacheTtlHours),
            })}
          </p>
        </details>
      </details>

      {showTasks ? (
        <details className={section}>
          <summary className={heading}>{rt.tasks}</summary>
          {difficultyChallengeEnabled(config) && (
            <section className="mt-4 grid gap-2 border-l-2 border-amber pl-3 text-base text-zinc-200">
              <h3 className="font-display uppercase tracking-wide text-amber">{t.core.common.maxDifficulty}</h3>
              <p>{format(rt.difficultyStake, { steps: DIFFICULTY_STEPS })}</p>
              <h3 className="mt-1 font-display uppercase tracking-wide text-amber">{rt.metaWheel}</h3>
              <p>{rt.metaWheelRule}</p>
            </section>
          )}
          {milestones.length > 0 && (
            <p className="mt-3 border-l-2 border-amber pl-3 text-base leading-snug text-zinc-200">
              {format(rt.ieeMilestones, { positions: milestones.join(", ") })}
            </p>
          )}
          {chapters.length > 0 && (
            <div className="mt-3 space-y-2 border-l-2 border-amber pl-3 text-base text-zinc-200">
              <p>{rt.ieeChapters}</p>
              <p>{t.board.milestones.stampRule}</p>
              <ol className="flex flex-wrap gap-2">
                {chapters.map(({ theme, position, slot, track }) => {
                  const landscape = landscapes[theme][slot];
                  return (
                    <li key={position} className="flex items-center gap-2 border border-dim/30 bg-background px-3 py-2">
                      <BiomeIcon landscape={landscape} className="size-5 shrink-0" />
                      {format(rt.ieeChapter, {
                        position, name: t.board.adventure.landscapes[landscape], category: t.iee.challengeTracks[track],
                      })}
                    </li>
                  );
                })}
              </ol>
            </div>
          )}
          {sites.length > 0 && (
            <div className="mt-3 space-y-2 border-l-2 border-amber pl-3 text-base text-zinc-200">
              <h4 className="font-display text-sm uppercase tracking-wide text-amber">{t.board.expedition.heading}</h4>
              <ul className="flex flex-wrap gap-2">
                {sites.map(({ kind, position }) => (
                  <li key={kind} className="border border-dim/30 bg-background px-3 py-2">
                    {format(rt.expeditionSite, { position, name: t.board.expedition[kind].name })}
                  </li>
                ))}
              </ul>
              <p>{format(rt.expeditionRule, { target: sites[0].target })}</p>
            </div>
          )}
          {tacticalStopsEnabled(config) && (
            <p className="mt-3 border-l-2 border-amber pl-3 text-base leading-snug text-zinc-200">
              {t.iee.stops.rule}
            </p>
          )}
          {iee.enabled && iee.lighthouse && (
            <p className="mt-3 border-l-2 border-amber pl-3 text-base leading-snug text-zinc-200">
              {t.iee.stops.lighthouseRule}
            </p>
          )}
        </details>
      ) : null}

      {showIee ? (
        <details className={section}>
          <summary className={heading}>{rt.sections.iee} · {ieeRows.length}</summary>
          <p className="text-base leading-snug text-zinc-300">{rt.ieeText}</p>

          <div className="mt-3 flex flex-wrap gap-2 text-base leading-snug">
            <span className="border border-dim/20 bg-raised px-2 py-1 text-zinc-300">
              {format(rt.ieeInventory, {
                count: iee.inventorySize === 0 ? rt.ieeUnlimited : String(iee.inventorySize),
              })}
            </span>
            <span className="border border-dim/20 bg-raised px-2 py-1 text-dim">
              {iee.nothingWeight === 0 ? rt.ieeAlwaysDrops : rt.ieeSometimesNothing}
            </span>
            <span
              className={`border px-2 py-1 ${
                iee.allowTargetingOthers
                  ? "border-danger/40 bg-danger/10 text-danger"
                  : "border-dim/20 bg-raised text-dim"
              }`}
            >
              {iee.allowTargetingOthers ? rt.ieePvpOn : rt.ieePvpOff}
            </span>
            {iee.allowTargetingOthers && iee.pvpProtectionMoves > 0 ? (
              <span className="border border-dim/20 bg-raised px-2 py-1 text-dim">
                {format(rt.ieeProtection, { moves: String(iee.pvpProtectionMoves) })}
              </span>
            ) : null}
            {iee.events.length > 0 ? (
              <span className="border border-dim/20 bg-raised px-2 py-1 text-dim">
                {format(rt.ieeChallenges, { count: String(iee.events.length) })}
              </span>
            ) : null}
          </div>

          {/* §9.5: catch-up weighting is disclosed or it is not used. Hidden
              rubber-banding is worse than none. */}
          {iee.catchUp.enabled ? (
            <p className="mt-3 border border-amber/40 bg-amber/10 p-3 text-base leading-snug text-amber">
              {format(rt.ieeCatchUp, { max: iee.catchUp.maxMultiplier.toFixed(1) })}
            </p>
          ) : null}
          <RuleCatalog rows={ieeRows} />
        </details>
      ) : null}
    </div>
  );
}
