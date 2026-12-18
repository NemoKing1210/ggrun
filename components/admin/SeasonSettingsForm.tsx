"use client";

import { startTransition, useActionState, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  AdjustmentsHorizontalIcon,
  ArrowPathIcon,
  ArrowRightIcon,
  BoltIcon,
  CheckCircleIcon,
  CheckIcon,
  ChevronDownIcon,
  CircleStackIcon,
  ExclamationTriangleIcon,
  EyeIcon,
  FireIcon,
  GlobeAltIcon,
  HeartIcon,
  MapIcon,
  PuzzlePieceIcon,
  RocketLaunchIcon,
  ShieldCheckIcon,
  SparklesIcon,
  SquaresPlusIcon,
  StarIcon,
  TrophyIcon,
  TvIcon,
} from "@heroicons/react/24/outline";
import { updateSeasonSettingsAction } from "@/lib/modules/season/actions/seasons";
import { Switch } from "@/components/ui/Switch";
import { Input } from "@/components/ui/Input";
import { Select } from "@/components/ui/Select";
import { Textarea } from "@/components/ui/Textarea";
import { Badge } from "@/components/ui/Badge";
import { Chip } from "@/components/ui/Chip";
import { Field } from "@/components/ui/Field";
import { Range } from "@/components/ui/Range";
import { useI18n } from "@/lib/i18n/client";
import { motion, AnimatePresence } from "framer-motion";
import { format } from "@/lib/i18n/format";
import { DebugError } from "@/components/ui/DebugError";
import { useActionToast } from "@/components/ui/toast";
import type { SeasonCatalogEntry, SeasonConfig } from "@/lib/engine/types";
import { GAME_POOL_TEMPLATES } from "@/lib/modules/catalog/pool/templates";
import {
  BOARD_DISTRIBUTIONS,
  ESRB,
  GAME_PROVIDERS,
  GENRES,
  ORDERINGS,
  PLATFORMS,
  TAGS,
} from "@/lib/modules/catalog/pool/constants";
import { f2gFilterSupport } from "@/lib/modules/catalog/pool/freetogame-taxonomy";
import { DEFAULT_SEASON_CONFIG } from "@/lib/engine";
import { resolveBoardTheme } from "@/lib/engine/config/board-theme";
import { routeFromTemplate } from "@/lib/engine/board/route";
import { plannedBypassRanges } from "@/lib/engine/board/bypass";
import { courseForks } from "@/lib/engine/board/forks";
import { chapterLayoutChanged } from "@/lib/engine/board/milestones";
import { expeditionChanged } from "@/lib/engine/board/expedition";
import { BoardRouteEditor } from "./BoardRouteEditor";
import { IeeStage, type EventOption, type IeeStageCatalog } from "@/components/admin/IeeStage";
import {
  applyTemplate as applyTemplateToConfig,
  captureTemplateSnapshot,
  editedStages,
  nextPendingStage,
  resetStage as resetStageOfConfig,
  revertTemplate as revertTemplateFromConfig,
  SEASON_STAGES,
  stageProgress,
  type SeasonStage,
  type TemplateSnapshot,
} from "@/lib/modules/catalog/pool/season-setup";

/** A genre or tag value as the editor labels it; the value itself when unknown. */
const CATEGORY_LABEL = new Map<string, string>([...GENRES, ...TAGS].map((o) => [o.value, o.label]));
const categoryLabel = (value: string) => CATEGORY_LABEL.get(value) ?? value;

const TEMPLATE_ICONS: Record<string, React.ComponentType<{ className?: string }>> = {
  EyeIcon,
  PuzzlePieceIcon,
  ShieldCheckIcon,
  BoltIcon,
  SparklesIcon,
  TvIcon,
  MapIcon,
  RocketLaunchIcon,
  StarIcon,
  FireIcon,
  HeartIcon,
  TrophyIcon,
};
type Props = {
  seasonId: string;
  initialConfig: SeasonConfig;
  initialRulesMd: string | null;
  seasonTitle?: string;
  seasonStatus?: string;
  availableProviders?: Array<{ id: string; label: string }>;
  /** Active event templates, offered as the season's event pool. */
  eventOptions?: EventOption[];
  /** The library the IEE stage attaches from, prepared on the server. */
  ieeCatalog: IeeStageCatalog;
  /** The season's catalog rows as stored — which entries it plays, tuned. */
  initialCatalog: SeasonCatalogEntry[];
  /** The stage to open on (`?stage=` — the library's "attach to a season" opens `iee`). */
  initialStage?: SeasonStage;
  /** A pack the IEE stage filters to on arrival. */
  initialPack?: string;
};

export default function SeasonSettingsForm({ seasonId, initialConfig, initialRulesMd, seasonStatus, availableProviders = [], eventOptions = [], ieeCatalog, initialCatalog, initialStage, initialPack }: Props) {
  const { t } = useI18n();
  const [activeTab, setActiveTab] = useState<SeasonStage>(initialStage ?? "templates");
  const [cfg, setCfg] = useState<SeasonConfig>(initialConfig);
  // The season's catalog is not config (spec §4.2), but the IEE stage edits it
  // with the config and both are saved together.
  const [catalogRows, setCatalogRows] = useState<SeasonCatalogEntry[]>(initialCatalog);
  const [poolAdvancedOpen, setPoolAdvancedOpen] = useState(false);
  const [rulesMd, setRulesMd] = useState(initialRulesMd ?? "");
  const [rulesMode, setRulesMode] = useState<SeasonConfig["rules"]["mode"]>(initialConfig.rules.mode);
  const templates = GAME_POOL_TEMPLATES;
  const [state, formAction, pending] = useActionState(updateSeasonSettingsAction, {});
  useActionToast(state);

  // Setup wizard. A season that is already live counts as fully configured, so
  // editing an existing season never starts from an empty progress bar.
  const [confirmedStages, setConfirmedStages] = useState<SeasonStage[]>(() =>
    seasonStatus && seasonStatus !== "draft" ? [...SEASON_STAGES] : [],
  );
  const [resetArmed, setResetArmed] = useState<SeasonStage | null>(null);
  // Stages the admin actually edited on, so a template pick is credited to the
  // templates tab rather than to every stage its filters happen to touch.
  const [touchedStages, setTouchedStages] = useState<SeasonStage[]>([]);
  // What the template-owned fields looked like before the first template was
  // picked, so deselecting restores them instead of stranding the preset.
  const [tplSnapshot, setTplSnapshot] = useState<TemplateSnapshot | null>(null);
  const confirmRef = useRef<SeasonStage | null>(null);
  // What the submit in flight will commit once the server accepts it: the
  // stage it confirms, the tab to open next (null = the wizard is done) and the
  // config that becomes the new baseline. The wizard used to do all of that the
  // moment the button was pressed, so a save the server refused — an API source
  // with no provider, say — looked successful: the stage ticked, the next tab
  // opened, and nothing had been written. A reload then showed the old config
  // as if the form had switched it back by itself.
  const pendingSaveRef = useRef<{
    stage: SeasonStage | null;
    next: SeasonStage | null;
    snapshot: { config: SeasonConfig; rulesMd: string; catalog: SeasonCatalogEntry[] };
  } | null>(null);
  // The external provider last chosen, so flipping the source to "catalog" and
  // back does not throw the admin's explicit choice away.
  const [lastProvider, setLastProvider] = useState<SeasonConfig["gamePool"]["provider"] | null>(
    initialConfig.gamePool.provider !== "internal" ? initialConfig.gamePool.provider : null,
  );
  // Set when a save was stopped for want of a provider, so the pool tab can
  // say so loudly rather than as a passing note.
  const [providerMissing, setProviderMissing] = useState(false);
  const router = useRouter();
  // What the season looked like when loaded, refreshed on every save. Stages
  // are "changed" relative to this, so the bar goes quiet again once saved.
  const [baseline, setBaseline] = useState<{ config: SeasonConfig; rulesMd: string; catalog: SeasonCatalogEntry[] }>({
    config: initialConfig,
    rulesMd: initialRulesMd ?? "",
    catalog: initialCatalog,
  });
  const storageKey = `ggrun:season-setup:${seasonId}`;
  // Initial setup has nothing to compare against — every stage would read as
  // "changed" — so the edited state only exists when revisiting a saved season.
  const isNewSeason = !seasonStatus || seasonStatus === "draft";

  const markTouched = () =>
    setTouchedStages((prev) => (prev.includes(activeTab) ? prev : [...prev, activeTab]));
  const updateCfg: typeof setCfg = (updater) => {
    markTouched();
    setCfg(updater);
  };
  const updateCatalog = (next: SeasonCatalogEntry[]) => {
    markTouched();
    setCatalogRows(next);
  };
  const updateRulesMd = (value: string) => {
    markTouched();
    setRulesMd(value);
  };
  const updateRulesMode = (mode: SeasonConfig["rules"]["mode"]) => {
    markTouched();
    setRulesMode(mode);
  };

  useEffect(() => {
    try {
      const raw = window.localStorage.getItem(storageKey);
      if (!raw) return;
      const parsed: unknown = JSON.parse(raw);
      if (!Array.isArray(parsed)) return;
      const valid = parsed.filter((s): s is SeasonStage => SEASON_STAGES.includes(s as SeasonStage));
      if (valid.length > 0) setConfirmedStages(valid);
    } catch {
      /* private mode / disabled storage — the bar just starts from its seed */
    }
  }, [storageKey]);

  useEffect(() => {
    try {
      window.localStorage.setItem(storageKey, JSON.stringify(confirmedStages));
    } catch {
      /* ignore */
    }
  }, [storageKey, confirmedStages]);

  const dirtyStages = isNewSeason
    ? []
    : editedStages(baseline, { config: cfg, rulesMd, catalog: catalogRows }, touchedStages);
  // Commit the wizard's progress only once the server has accepted the save.
  // A refused save leaves the admin on the stage they were on, with the toast
  // saying why.
  useEffect(() => {
    const pendingSave = pendingSaveRef.current;
    if (!pendingSave) return;
    if (!state?.ok && !state?.error) return;
    pendingSaveRef.current = null;
    if (state.error) return;
    setBaseline(pendingSave.snapshot);
    setTouchedStages([]);
    const { stage, next } = pendingSave;
    if (!stage) return;
    setConfirmedStages((prev) => (prev.includes(stage) ? prev : [...prev, stage]));
    setResetArmed(null);
    if (next) setActiveTab(next);
    else router.push("/admin/seasons");
  }, [state, router]);

  const stageConfirmed = confirmedStages.includes(activeTab);
  const progressPct = Math.round(stageProgress(confirmedStages) * 100);
  const isLastPendingStage = nextPendingStage(activeTab, confirmedStages) === null;
  const boardTotalSpecials = cfg.board.bonusCount + cfg.board.penaltyCount + cfg.board.teleportCount + cfg.board.eventCount;
  const boardNormal = Math.max(0, cfg.board.size - boardTotalSpecials - (cfg.board.loop ? 1 : 2));
  const boardValid = boardTotalSpecials <= cfg.board.size - (cfg.board.loop ? 1 : 2);
  const movedChapters = !isNewSeason && chapterLayoutChanged(initialConfig, cfg);
  const movedSites = !isNewSeason && expeditionChanged(initialConfig, cfg);
  const bypassRanges = plannedBypassRanges(cfg);
  const forked = !!cfg.board.crossroads;
  const forksLocked = !isNewSeason && initialConfig.board.crossroads;
  const forks = courseForks({ ...cfg.board, crossroads: true });
  const canAddForks = !cfg.board.bypasses && forks.length > 0;
  const setBoard = (patch: Partial<SeasonConfig["board"]>) =>
    updateCfg((c) => {
      const board = { ...c.board, ...patch };
      if (patch.bypasses === false) delete board.bypasses;
      if (patch.crossroads === false) delete board.crossroads;
      return { ...c, board };
    });
  const setDice = (patch: Partial<SeasonConfig["dice"]>) =>
    updateCfg((c) => ({ ...c, dice: { ...c.dice, ...patch } }));
  const setPoints = (patch: Partial<SeasonConfig["points"]>) =>
    updateCfg((c) => ({ ...c, points: { ...c.points, ...patch } }));
  const setRerolls = (patch: Partial<SeasonConfig["rerolls"]>) =>
    updateCfg((c) => {
      const rerolls = { ...c.rerolls, ...patch };
      if (patch.technicalReplacements === false) delete rerolls.technicalReplacements;
      return { ...c, rerolls };
    });
  const setModeration = (patch: Partial<SeasonConfig["moderation"]>) =>
    updateCfg((c) => ({ ...c, moderation: { ...(c.moderation ?? { completionRequireApproval: false }), ...patch } }));
  const setGamePool = (patch: Partial<SeasonConfig["gamePool"]>) =>
    updateCfg((c) => ({ ...c, gamePool: { ...c.gamePool, ...patch } }));
  const setFilters = (patch: Partial<SeasonConfig["gamePool"]["filters"]>) =>
    updateCfg((c) => ({ ...c, gamePool: { ...c.gamePool, filters: { ...c.gamePool.filters, ...patch } } }));
  const setCatalog = (patch: Partial<SeasonConfig["gamePool"]["catalog"]>) =>
    updateCfg((c) => ({ ...c, gamePool: { ...c.gamePool, catalog: { ...c.gamePool.catalog, ...patch } } }));

  /**
   * Template cards toggle: picking one applies it, clicking the active one
   * deselects it. Deselecting restores every field the template wrote — not
   * just `templateId` — so no orphan genres, tags or board counts survive.
   */
  const onTemplateClick = (id: string) => {
    const tpl = templates.find((x) => x.id === id);
    if (!tpl) return;
    if (cfg.gamePool.templateId === tpl.id) {
      clearTemplate();
      return;
    }
    if (!cfg.gamePool.templateId) setTplSnapshot(captureTemplateSnapshot(cfg));
    updateCfg((c) => applyTemplateToConfig(c, tpl));
  };

  const clearTemplate = () => {
    updateCfg((c) => revertTemplateFromConfig(c, tplSnapshot));
    setTplSnapshot(null);
  };

  /** Preserve the course and commitments that a live season can no longer change. */
  const resetCurrentStage = (c: SeasonConfig) => {
    const reset = resetStageOfConfig(c, activeTab);
    if (activeTab === "board" && c.board.route) reset.board = { ...reset.board, route: routeFromTemplate("trail") };
    if (activeTab === "board" && forksLocked) {
      reset.board = { ...reset.board, size: initialConfig.board.size, loop: initialConfig.board.loop, crossroads: true };
    }
    if (!isNewSeason && activeTab === "iee") {
      if (initialConfig.iee.routeChapters) reset.iee = { ...reset.iee, routeChapters: true };
      if (initialConfig.iee.expedition) reset.iee = { ...reset.iee, expedition: initialConfig.iee.expedition };
    }
    return reset;
  };

  /** First click arms the reset, the second confirms it. */
  const handleResetStage = () => {
    if (resetArmed !== activeTab) {
      setResetArmed(activeTab);
      return;
    }
    updateCfg(resetCurrentStage);
    if (activeTab === "templates") setTplSnapshot(null);
    if (activeTab === "iee") updateCatalog([]);
    if (activeTab === "rules") {
      updateRulesMd("");
      updateRulesMode(DEFAULT_SEASON_CONFIG.rules.mode);
    }
    setConfirmedStages((prev) => prev.filter((s) => s !== activeTab));
    setResetArmed(null);
  };

  const handleSubmit = (formData: FormData) => {
    // Set by the stage-confirm button just before it submits the form.
    const stage = confirmRef.current;
    confirmRef.current = null;
    // The server refuses an API or hybrid source with no provider, and every
    // stage saves the whole config — so say so here, on the tab where it is
    // fixed, instead of letting any stage's save bounce off the server.
    if (cfg.gamePool.source !== "catalog" && cfg.gamePool.provider === "internal") {
      setProviderMissing(true);
      setActiveTab("pool");
      setResetArmed(null);
      return;
    }
    pendingSaveRef.current = {
      stage,
      next: stage ? nextPendingStage(stage, confirmedStages) : null,
      snapshot: { config: cfg, rulesMd, catalog: catalogRows },
    };
    formData.set("structured", "1");
    formData.set("seasonId", seasonId);
    formData.set("rulesMd", rulesMd);
    formData.set("rulesMode", rulesMode);
    formData.set("dice_sides", String(cfg.dice.sides));
    formData.set("dice_passDiceCount", String(cfg.dice.passDiceCount));
    formData.set("dice_dropDiceCount", String(cfg.dice.dropDiceCount));
    formData.set("dice_dropStreakMultiplier", cfg.dice.dropStreakMultiplier ? "true" : "false");
    formData.set("points_startingBalance", String(cfg.points.startingBalance));
    formData.set("points_bonusAddsToRollOnPass", cfg.points.bonusAddsToRollOnPass ? "true" : "false");
    formData.set("points_resetBalanceAfterUse", cfg.points.resetBalanceAfterUse ? "true" : "false");
    formData.set("board_size", String(cfg.board.size));
    formData.set("board_loop", cfg.board.loop ? "true" : "false");
    formData.set("board_bypasses", cfg.board.bypasses ? "true" : "false");
    formData.set("board_crossroads", forked ? "true" : "false");
    formData.set("board_bonusCount", String(cfg.board.bonusCount));
    formData.set("board_penaltyCount", String(cfg.board.penaltyCount));
    formData.set("board_teleportCount", String(cfg.board.teleportCount));
    formData.set("board_eventCount", String(cfg.board.eventCount));
    formData.set("board_distribution", cfg.board.distribution);
    formData.set("board_regenerateOnSave", cfg.board.regenerateOnSave ? "true" : "false");
    formData.set("board_perCellGenre", (cfg.board.perCellGenre ?? false) ? "true" : "false");
    formData.set("board_visualTheme", cfg.board.visualTheme);
    if (cfg.board.route) formData.set("board_route", JSON.stringify(cfg.board.route));
    formData.set("rerolls_allowed", cfg.rerolls.allowed ? "true" : "false");
    formData.set("rerolls_limitPerGame", String(cfg.rerolls.limitPerGame));
    formData.set("rerolls_requireApproval", cfg.rerolls.requireApproval ? "true" : "false");
    formData.set("rerolls_technicalReplacements", cfg.rerolls.technicalReplacements ? "true" : "false");
    formData.set("moderation_completionRequireApproval", cfg.moderation.completionRequireApproval ? "true" : "false");
    formData.set("gamePool_source", cfg.gamePool.source);
    formData.set("gamePool_provider", cfg.gamePool.provider);
    formData.set("gamePool_templateId", cfg.gamePool.templateId ?? "");
    formData.set("gamePool_maxCandidates", String(cfg.gamePool.maxCandidates));
    formData.set("gamePool_cacheTtlHours", String(cfg.gamePool.cacheTtlHours));
    formData.set("gamePool_autoFetchOnRoll", cfg.gamePool.autoFetchOnRoll ? "true" : "false");
    formData.set("catalog_allowManualAdd", cfg.gamePool.catalog.allowManualAdd ? "true" : "false");
    formData.set("genres", JSON.stringify(cfg.gamePool.filters.genres));
    formData.set("platforms", JSON.stringify(cfg.gamePool.filters.platforms));
    formData.set("tags", JSON.stringify(cfg.gamePool.filters.tags));
    formData.set("esrb", JSON.stringify(cfg.gamePool.filters.esrb));
    formData.set("filters_metacriticMin", cfg.gamePool.filters.metacriticMin?.toString() ?? "");
    formData.set("filters_metacriticMax", cfg.gamePool.filters.metacriticMax?.toString() ?? "");
    formData.set("filters_ratingMin", cfg.gamePool.filters.ratingMin?.toString() ?? "");
    formData.set("filters_ratingMax", cfg.gamePool.filters.ratingMax?.toString() ?? "");
    formData.set("filters_yearMin", cfg.gamePool.filters.yearMin?.toString() ?? "");
    formData.set("filters_yearMax", cfg.gamePool.filters.yearMax?.toString() ?? "");
    formData.set("filters_players", cfg.gamePool.filters.players);
    formData.set("filters_onlyWithCover", cfg.gamePool.filters.onlyWithCover ? "true" : "false");
    formData.set("filters_ordering", cfg.gamePool.filters.ordering);
    formData.set("filters_searchQuery", cfg.gamePool.filters.searchQuery ?? "");
    // Always sent, "" for none: a missing field would let the server derive one
    // from the template, undoing a host who cleared it on purpose.
    formData.set("filters_primaryTag", cfg.gamePool.filters.primaryTag ?? "");
    formData.set("filters_ordering", cfg.gamePool.filters.ordering);
    // `tagLimits` is keyed by tag and the catalog is a list of rows, so neither
    // flattens into named inputs at compile time. The controls are all visual;
    // this is only the wire format.
    formData.set("iee", JSON.stringify(cfg.iee));
    formData.set("ieeCatalog", JSON.stringify(catalogRows));
    formAction(formData);
  };

  /**
   * Submitted through onSubmit rather than `<form action>` on purpose. React 19
   * resets a form after an action passed as `action` completes, and a reset
   * puts every <select> back on its first option in the DOM while the state
   * behind it is unchanged. Here that first option used to be "Internal
   * (catalog)": save an API season and the provider dropdown visibly jumped
   * back to Internal, even though FreeToGame was what had been saved. Every
   * control in this form is controlled, so there is nothing a reset could
   * usefully clear.
   */
  const onFormSubmit = (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const formData = new FormData(e.currentTarget);
    startTransition(() => handleSubmit(formData));
  };

  const TabButton = ({ id, label }: { id: typeof activeTab; label: string }) => (
    <button
      type="button"
      onClick={() => {
        setActiveTab(id);
        setResetArmed(null);
      }}
      aria-current={activeTab === id ? "page" : undefined}
      className={`px-4 py-2 text-sm font-display uppercase tracking-wider border-b-2 transition ${
        // Bright amber is the selection — the tab you are on. Stages already
        // passed are the pale ones, in the progress bar below.
        activeTab === id ? "border-amber bg-amber text-black" : "border-transparent text-zinc-400 hover:text-amber"
      }`}
    >
      {label}
    </button>
  );

  return (
    <form onSubmit={onFormSubmit} className="flex flex-col gap-6">
      <div className="hud-card overflow-hidden p-0">
        <div className="flex flex-wrap border-b border-zinc-800 bg-[#0f0f0f]">
          <TabButton id="templates" label={t.admin.settings.tabs.templates} />
          <TabButton id="dice" label={t.admin.settings.tabs.dice} />
          <TabButton id="board" label={t.admin.settings.tabs.board} />
          <TabButton id="pool" label={t.admin.settings.tabs.pool} />
          <TabButton id="iee" label={t.admin.settings.tabs.iee} />
          <TabButton id="rules" label={t.admin.settings.tabs.rules} />
        </div>

        <div className="border-b border-zinc-800 bg-[#0f0f0f] px-4 py-3">
          <div className="mb-2 flex items-center justify-between gap-3">
            <span className="font-display text-[10px] uppercase tracking-[0.2em] text-zinc-500">
              {t.admin.settings.setupProgressLabel}
            </span>
            <span className="ammo-counter text-xs text-amber">
              {confirmedStages.length}/{SEASON_STAGES.length} · {progressPct}%
            </span>
          </div>
          <div className="flex gap-1" role="group" aria-label={t.admin.settings.setupProgressLabel}>
            {SEASON_STAGES.map((s) => {
              const done = confirmedStages.includes(s);
              const current = activeTab === s;
              const changed = dirtyStages.includes(s);
              const stateLabel = changed
                ? t.admin.settings.stageStateChanged
                : current
                  ? t.admin.settings.stageStateCurrent
                  : done
                    ? t.admin.settings.stageStateSaved
                    : t.admin.settings.stageStatePending;
              return (
                <button
                  key={s}
                  type="button"
                  onClick={() => {
                    setActiveTab(s);
                    setResetArmed(null);
                  }}
                  aria-label={t.admin.settings.tabs[s]}
                  aria-current={current ? "step" : undefined}
                  title={`${t.admin.settings.tabs[s]} — ${stateLabel}`}
                  data-stage-state={current ? (changed ? "current-changed" : "current") : changed ? "changed" : done ? "done" : "pending"}
                  className={`h-2 flex-1 transition [clip-path:polygon(3px_0,100%_0,100%_calc(100%-3px),calc(100%-3px)_100%,0_100%,0_3px)] ${
                    // Bright amber marks the stage you are on, as it does the
                    // tab above; stages already confirmed are pale. Unsaved
                    // edits are hazard-striped — bright on the current stage,
                    // pale elsewhere — so they stay visible in both.
                    current
                      ? changed
                        ? "bg-[repeating-linear-gradient(-45deg,var(--hud-amber)_0_6px,#8a6000_6px_12px)]"
                        : "bg-amber"
                      : changed
                        ? "bg-[repeating-linear-gradient(-45deg,rgba(242,169,0,0.55)_0_6px,#27261f_6px_12px)] hover:brightness-125"
                        : done
                          ? "bg-amber/35 hover:bg-amber/50"
                          : "bg-zinc-800 hover:bg-zinc-700"
                  }`}
                />
              );
            })}
          </div>
        </div>

        <div className="p-5">
          {activeTab === "templates" && (
            <div className="flex flex-col gap-4">
              <div className="flex items-center justify-between">
                <h3 className="font-display text-lg uppercase tracking-wider">{t.admin.settings.templatesHeading}</h3>
                {cfg.gamePool.templateId && (
                  <button type="button" onClick={clearTemplate} className="inline-flex items-center gap-1 text-xs text-amber underline underline-offset-4">
                    {t.admin.settings.clearTemplate}
                    <ArrowRightIcon className="h-3 w-3" aria-hidden />
                  </button>
                )}
              </div>
              <p className="text-sm text-zinc-400">{t.admin.settings.templatesHint}</p>
              <p className="text-xs text-zinc-500">{t.admin.settings.templatesToggleHint}</p>
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
                {templates.map((tpl) => {
                  const Icon = TEMPLATE_ICONS[tpl.heroIcon];
                  return (
                  <button
                    key={tpl.id}
                    type="button"
                    onClick={() => onTemplateClick(tpl.id)}
                    className={`hud-lift text-left p-4 border-2 group [clip-path:polygon(6px_0,100%_0,100%_calc(100%-6px),calc(100%-6px)_100%,0_100%,0_6px)] ${
                      cfg.gamePool.templateId === tpl.id
                        ? "border-amber bg-amber/10 shadow-[0_0_12px_rgba(251,191,36,0.25)]"
                        : "border-zinc-800 bg-[#151515] hover:border-amber/40 hover:bg-[#1c1c1c]"
                    }`}
                  >
                    <div className="flex items-center gap-2 mb-1">
                      {Icon ? <Icon className="h-5 w-5 shrink-0 text-amber" aria-hidden /> : null}
                      <span className="font-display uppercase tracking-wider text-sm">{tpl.label}</span>
                      {cfg.gamePool.templateId === tpl.id && <Badge variant="amber" size="sm" className="ml-auto">{t.admin.settings.activeBadge}</Badge>}
                    </div>
                    <p className="text-xs text-zinc-400 leading-relaxed">{tpl.description}</p>
                    {tpl.filters.primaryTag ? (
                      <p className="mt-2 font-mono text-[11px] uppercase tracking-widest text-amber">
                        {format(t.admin.settings.templatePrimaryLabel, { tag: categoryLabel(tpl.filters.primaryTag) })}
                      </p>
                    ) : null}
                    <div className="mt-2 flex gap-1.5 flex-wrap">
                      {(tpl.filters.genres ?? []).slice(0, 3).map((g) => (
                        <Badge key={g} variant="neutral" size="sm">{g}</Badge>
                      ))}
                      {(tpl.filters.tags ?? []).slice(0, 3).map((tg) => (
                        <Badge key={tg} variant="amber" size="sm">{tg}</Badge>
                      ))}
                    </div>
                  </button>
                  );
                })}
              </div>
            </div>
          )}

          {activeTab === "dice" && (
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
              <p className="font-mono text-xs text-dim lg:col-span-2">{t.admin.settings.diceHint}</p>
              <section className="hud-card p-4 bg-[#0f0f0f] border-zinc-800">
                <h4 className="font-display uppercase tracking-wider text-amber mb-3">{t.admin.settings.diceHeading}</h4>
                <div className="flex flex-col gap-4">
                  <Field label={t.admin.settings.sidesPerDieLabel} hint={t.admin.settings.sidesPerDieHint}>
                    <Range min={2} max={20} value={cfg.dice.sides} onChange={(e) => setDice({ sides: Number(e.target.value) })} />
                    <div className="flex justify-between text-xs text-zinc-500">
                      <span>2</span>
                      <span className="text-amber font-bold text-sm">d{cfg.dice.sides}</span>
                      <span>20</span>
                    </div>
                  </Field>
                  <div className="grid grid-cols-2 gap-3">
                    <Field label={t.admin.settings.diceOnPassLabel} hint={t.admin.settings.diceOnPassHint}>
                      <Input type="number" min={0} max={5} value={cfg.dice.passDiceCount} onChange={(e) => setDice({ passDiceCount: Number(e.target.value) })} />
                    </Field>
                    <Field label={t.admin.settings.diceOnDropLabel} hint={t.admin.settings.diceOnDropHint}>
                      <Input type="number" min={0} max={5} value={cfg.dice.dropDiceCount} onChange={(e) => setDice({ dropDiceCount: Number(e.target.value) })} />
                    </Field>
                  </div>
                  <Switch
                    checked={cfg.dice.dropStreakMultiplier}
                    onChange={(v) => setDice({ dropStreakMultiplier: v })}
                    label={t.admin.settings.streakMultiplierLabel}
                    description={t.admin.settings.streakMultiplierDescription}
                  />
                  <div className="hud-card p-3 bg-black/30 text-xs text-zinc-400">
                    {format(t.admin.settings.movementInfo, {
                      balance: cfg.points.bonusAddsToRollOnPass ? t.admin.settings.movementBalance : "",
                      streak: cfg.dice.dropStreakMultiplier ? t.admin.settings.movementStreak : "",
                    })}
                  </div>
                </div>
              </section>

              <section className="hud-card p-4 bg-[#0f0f0f] border-zinc-800">
                <h4 className="font-display uppercase tracking-wider text-amber mb-3">{t.admin.settings.pointsHeading}</h4>
                <div className="flex flex-col gap-4">
                  <Field label={t.admin.settings.startingBalanceLabel} hint={t.admin.settings.startingBalanceHint}>
                    <Input type="number" min={0} value={cfg.points.startingBalance} onChange={(e) => setPoints({ startingBalance: Number(e.target.value) })} />
                  </Field>
                  <Switch
                    checked={cfg.points.bonusAddsToRollOnPass}
                    onChange={(v) => setPoints({ bonusAddsToRollOnPass: v })}
                    label={t.admin.settings.bonusOnPassLabel}
                    description={t.admin.settings.bonusOnPassDescription}
                  />
                  <Switch
                    checked={cfg.points.resetBalanceAfterUse}
                    onChange={(v) => setPoints({ resetBalanceAfterUse: v })}
                    label={t.admin.settings.resetBalanceLabel}
                    description={t.admin.settings.resetBalanceDescription}
                  />
                  <div className="h-px bg-zinc-800 my-1" />
                  <Switch
                    checked={cfg.rerolls.allowed}
                    onChange={(v) => setRerolls({ allowed: v })}
                    label={t.admin.settings.allowRerollsLabel}
                    description={t.admin.settings.allowRerollsDescription}
                  />
                  <Field label={t.admin.settings.rerollsLimitLabel} hint={t.admin.settings.rerollsLimitHint}>
                    <Input type="number" min={0} max={5} value={cfg.rerolls.limitPerGame} onChange={(e) => setRerolls({ limitPerGame: Number(e.target.value) })} disabled={!cfg.rerolls.allowed} />
                  </Field>
                  <Switch
                    checked={!(cfg.rerolls.requireApproval ?? true)}
                    onChange={(v) => setRerolls({ requireApproval: !v })}
                    label={t.admin.settings.rerollWithoutApprovalLabel}
                    description={t.admin.settings.rerollWithoutApprovalDescription}
                  />
                  <div className="space-y-2 border-y border-dim/20 py-3">
                    <Switch
                      checked={!!cfg.rerolls.technicalReplacements}
                      onChange={(v) => setRerolls({ technicalReplacements: v })}
                      label={t.admin.settings.technicalReplacementsLabel}
                    />
                    <p className="text-sm leading-snug text-zinc-300">{t.admin.settings.technicalReplacementsDescription}</p>
                  </div>
                  <Switch
                    checked={!(cfg.moderation?.completionRequireApproval ?? false)}
                    onChange={(v) => setModeration({ completionRequireApproval: !v })}
                    label={t.admin.settings.completionWithoutApprovalLabel}
                    description={t.admin.settings.completionWithoutApprovalDescription}
                  />
                </div>
              </section>
            </div>
          )}

          {activeTab === "board" && (
            <div className="flex flex-col gap-5">
              <p className="font-mono text-xs text-dim">{t.admin.settings.boardHint}</p>
              <BoardRouteEditor route={cfg.board.route} boardSize={cfg.board.size} visualTheme={cfg.board.visualTheme}
                automaticTheme={resolveBoardTheme({ ...cfg, board: { ...cfg.board, visualTheme: "auto" } })}
                onRouteChange={(route) => setBoard({ route })} onThemeChange={(visualTheme) => setBoard({ visualTheme })} />
              <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
                <Field label={t.admin.settings.boardSizeLabel} hint={t.admin.settings.boardSizeHint}>
                  <Range min={forked ? 11 : 10} max={200} disabled={forksLocked}
                    value={cfg.board.size} onChange={(e) => setBoard({ size: Number(e.target.value) })} />
                  <span className="text-amber font-mono text-center text-lg block">{cfg.board.size}</span>
                </Field>
                <Field label={t.admin.settings.distributionLabel} hint={t.admin.settings.distributionHint}>
                  <Select value={cfg.board.distribution} onChange={(e) => setBoard({ distribution: e.target.value as SeasonConfig["board"]["distribution"] })}>
                    {BOARD_DISTRIBUTIONS.map((o) => (
                      <option key={o.value} value={o.value}>
                        {o.label}
                      </option>
                    ))}
                  </Select>
                </Field>
                <div className="mt-6">
                  <Switch
                    checked={cfg.board.loop}
                    disabled={forked}
                    onChange={(v) => setBoard({ loop: v })}
                    label={t.admin.settings.loopLabel}
                    description={t.admin.settings.loopDescription}
                  />
                </div>
              </div>

              <div className="hud-card space-y-2 p-4">
                <Switch
                  checked={forked}
                  disabled={!isNewSeason || (!forked && !canAddForks)}
                  onChange={(v) => setBoard({ crossroads: v })}
                  label={t.admin.settings.forksLabel}
                />
                <p className="text-sm leading-snug text-zinc-300">
                  {!isNewSeason ? t.admin.settings.forksLocked
                    : !canAddForks ? t.admin.settings.forksUnavailable : t.admin.settings.forksHint}
                </p>
                {isNewSeason && forked !== !!baseline.config.board.crossroads && cfg.board.distribution !== "manual" && (
                  <p role="alert" className="text-sm text-amber">{t.admin.settings.forksRegenerate}</p>
                )}
                {forked && (
                  <>
                    {!isNewSeason && <p className="text-sm leading-snug text-zinc-300">{t.admin.settings.forksHint}</p>}
                    {cfg.board.distribution !== "manual" && Math.min(cfg.board.bonusCount, cfg.board.penaltyCount) < forks.length && (
                      <p className="text-sm text-amber">{t.admin.settings.forksEffects}</p>
                    )}
                    <details className="border-t border-dim/30">
                      <summary className="cursor-pointer py-2 text-sm text-amber">
                        {format(t.admin.settings.forksPreview, { count: forks.length })}
                      </summary>
                      <table className="w-full table-fixed text-center text-sm [overflow-wrap:anywhere]">
                        <thead className="text-dim">
                          <tr>
                            <th scope="col">{t.admin.settings.forkStart}</th>
                            <th scope="col">{t.admin.settings.forkMain}</th>
                            <th scope="col">{t.admin.settings.forkShort}</th>
                            <th scope="col">{t.admin.settings.forkEnd}</th>
                          </tr>
                        </thead>
                        <tbody className="font-mono text-xs">
                          {forks.map(({ start, mainEnd, end }) => (
                            <tr key={start} className="border-t border-dim/15">
                              <th scope="row" className="py-1">{start}</th>
                              <td className="text-emerald-300">{start + 1}–{mainEnd}</td>
                              <td className="text-orange-300">{mainEnd + 1}–{end - 1}</td>
                              <td>{end}</td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </details>
                  </>
                )}
              </div>

              <div className="hud-card space-y-2 p-4">
                <Switch
                  checked={!!cfg.board.bypasses}
                  disabled={cfg.board.loop || forked}
                  onChange={(v) => setBoard({ bypasses: v })}
                  label={t.admin.settings.bypassesLabel}
                />
                <p className="text-sm leading-snug text-zinc-300">
                  {forked ? t.admin.settings.forksExclusive
                    : cfg.board.loop ? t.admin.settings.bypassesLoop : t.admin.settings.bypassesDescription}
                </p>
                {!cfg.board.loop && cfg.board.bypasses && (
                  <div className="space-y-2 border-l-2 border-amber/60 pl-3 text-sm leading-snug text-zinc-300">
                    <p>{t.admin.settings.bypassesSetup}</p>
                    {cfg.board.distribution !== "manual" && (
                      <>
                        <p>{t.admin.settings.bypassesRegenerate}</p>
                        <p className="text-amber [overflow-wrap:anywhere]" aria-live="polite">
                          {bypassRanges.length ? format(t.admin.settings.bypassesRanges, {
                            ranges: bypassRanges.map(({ first, last }) => `${first}–${last}`).join(" · "),
                          }) : t.admin.settings.bypassesUnavailable}
                        </p>
                        {!!bypassRanges.length && !cfg.points.bonusAddsToRollOnPass && <p>{t.admin.settings.bypassesSteps}</p>}
                      </>
                    )}
                  </div>
                )}
              </div>

              <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
                {[
                  { key: "bonusCount", label: t.admin.settings.bonusCellsLabel, variant: "emerald" as const },
                  { key: "penaltyCount", label: t.admin.settings.penaltyCellsLabel, variant: "danger" as const },
                  { key: "teleportCount", label: t.admin.settings.teleportsLabel, variant: "violet" as const },
                  { key: "eventCount", label: t.admin.settings.eventCellsLabel, variant: "sky" as const },
                ].map((f) => (
                  <Field key={f.key} label={f.label}>
                    <Input
                      type="number"
                      min={0}
                      max={Math.min(cfg.board.size, 100)}
                      value={cfg.board[f.key as keyof SeasonConfig["board"]] as number}
                      onChange={(e) => setBoard({ [f.key]: Number(e.target.value) } as never)}
                    />
                    <div className="h-1.5 bg-zinc-800 overflow-hidden [clip-path:polygon(2px_0,100%_0,100%_calc(100%-2px),calc(100%-2px)_100%,0_100%,0_2px)]">
                      <div
                        className={`h-full ${f.variant === "emerald" ? "bg-emerald-500" : f.variant === "danger" ? "bg-red-500" : f.variant === "violet" ? "bg-violet-500" : "bg-sky-500"}`}
                        style={{
                          width: `${Math.min(100, ((cfg.board[f.key as keyof SeasonConfig["board"]] as number) / cfg.board.size) * 100)}%`,
                        }}
                      />
                    </div>
                  </Field>
                ))}
              </div>

              {!boardValid && (
                <div className="hud-card p-3 bg-red-950/30 border-red-800 text-sm text-red-300">
                  {format(t.admin.settings.capacityWarning, {
                    count: boardTotalSpecials,
                    capacity: cfg.board.size - (cfg.board.loop ? 1 : 2),
                  })}
                </div>
              )}

              <div className="hud-card p-3 bg-black/20 text-xs">
                <div className="flex gap-1.5 mb-1 flex-wrap">
                  <Badge variant="neutral" size="sm">{t.admin.settings.badgeStart}</Badge>
                  <Badge variant="emerald" size="sm">{format(t.admin.settings.badgeBonus, { count: cfg.board.bonusCount })}</Badge>
                  <Badge variant="danger" size="sm">{format(t.admin.settings.badgePenalty, { count: cfg.board.penaltyCount })}</Badge>
                  <Badge variant="violet" size="sm">{format(t.admin.settings.badgeTeleport, { count: cfg.board.teleportCount })}</Badge>
                  <Badge variant="sky" size="sm">{format(t.admin.settings.badgeEvent, { count: cfg.board.eventCount })}</Badge>
                  <Badge variant="dim" size="sm">{format(t.admin.settings.badgeNormal, { count: boardNormal })}</Badge>
                  {!cfg.board.loop && <Badge variant="amber" size="sm">{t.admin.settings.badgeFinish}</Badge>}
                </div>
                <div className="h-2 overflow-hidden flex [clip-path:polygon(3px_0,100%_0,100%_calc(100%-3px),calc(100%-3px)_100%,0_100%,0_3px)]">
                  <div style={{ flex: cfg.board.loop ? 1 : 1 }} className="bg-zinc-600" />
                  {cfg.board.bonusCount > 0 && <div style={{ flex: cfg.board.bonusCount }} className="bg-emerald-500" />}
                  {cfg.board.penaltyCount > 0 && <div style={{ flex: cfg.board.penaltyCount }} className="bg-red-500" />}
                  {cfg.board.teleportCount > 0 && <div style={{ flex: cfg.board.teleportCount }} className="bg-violet-500" />}
                  {cfg.board.eventCount > 0 && <div style={{ flex: cfg.board.eventCount }} className="bg-sky-500" />}
                  <div style={{ flex: boardNormal }} className="bg-zinc-800" />
                  {!cfg.board.loop && <div style={{ flex: 1 }} className="bg-amber" />}
                </div>
                <div className="mt-3 flex flex-col gap-3">
                  <Switch
                    checked={cfg.board.perCellGenre ?? false}
                    onChange={(v) => setBoard({ perCellGenre: v })}
                    label={t.admin.settings.perCellGenreLabel}
                    description={t.admin.settings.perCellGenreDescription}
                  />
                  {(cfg.board.perCellGenre ?? false) && (
                    <div className="flex items-center gap-2 border border-amber/20 bg-amber/10 px-3 py-2 [clip-path:polygon(4px_0,100%_0,100%_calc(100%-4px),calc(100%-4px)_100%,0_100%,0_4px)]">
                      <SparklesIcon className="h-4 w-4 shrink-0 text-amber" aria-hidden />
                      <p className="text-xs leading-relaxed text-amber">
                        {t.admin.settings.perCellGenreActiveHint} <Link href={`/admin/seasons/${seasonId}/board`} className="underline decoration-amber/50 underline-offset-4 hover:text-amber font-medium">{t.admin.settings.perCellGenreGoToBoard}</Link>
                      </p>
                    </div>
                  )}
                  <Switch
                    checked={cfg.board.regenerateOnSave}
                    onChange={(v) => setBoard({ regenerateOnSave: v })}
                    label={t.admin.settings.regenerateLabel}
                    description={t.admin.settings.regenerateDescription}
                    variant="danger"
                  />
                </div>
                {cfg.board.regenerateOnSave && (
                  <p className="text-xs text-danger/90 mt-2 border border-danger/30 bg-danger/10 p-2 [clip-path:polygon(4px_0,100%_0,100%_calc(100%-4px),calc(100%-4px)_100%,0_100%,0_4px)] inline-flex items-center gap-1.5">
                    <ExclamationTriangleIcon className="h-4 w-4 shrink-0" aria-hidden />
                    {t.admin.settings.regenerateWarning}
                  </p>
                )}
              </div>
            </div>
          )}
          {activeTab === "iee" && (
            <IeeStage
              cfg={cfg}
              chaptersLocked={!isNewSeason}
              onChange={updateCfg}
              events={eventOptions}
              catalog={ieeCatalog}
              rows={catalogRows}
              onRowsChange={updateCatalog}
              initialPack={initialPack}
            />
          )}

          {activeTab === "rules" && (
            <div className="hud-card p-4 bg-[#0f0f0f] border-zinc-800 flex flex-col gap-4">
<div className="flex flex-wrap items-center justify-between gap-3">
          <h3 className="font-display uppercase tracking-wider text-amber">{t.admin.settings.rulesLabel}</h3>
          <Badge variant={rulesMode === "auto" ? "amber" : "dim"}>{rulesMode === "auto" ? t.admin.settings.rulesAutoBadge : t.admin.settings.rulesManualBadge}</Badge>
        </div>

        <div className="mt-3 flex flex-col gap-2">
          <span className="font-display uppercase tracking-widest text-[11px] text-zinc-400">{t.admin.settings.rulesModeLabel}</span>
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              onClick={() => updateRulesMode("auto")}
              className={`border px-3 py-1.5 font-display text-xs uppercase tracking-widest transition [clip-path:polygon(4px_0,100%_0,100%_calc(100%-4px),calc(100%-4px)_100%,0_100%,0_4px)] ${rulesMode === "auto" ? "border-amber bg-amber text-black" : "border-dim/20 bg-raised text-dim hover:border-amber/40"}`}
            >
              {t.admin.settings.rulesModeAuto}
            </button>
            <button
              type="button"
              onClick={() => updateRulesMode("manual")}
              className={`border px-3 py-1.5 font-display text-xs uppercase tracking-widest transition [clip-path:polygon(4px_0,100%_0,100%_calc(100%-4px),calc(100%-4px)_100%,0_100%,0_4px)] ${rulesMode === "manual" ? "border-amber bg-amber text-black" : "border-dim/20 bg-raised text-dim hover:border-amber/40"}`}
            >
              {t.admin.settings.rulesModeManual}
            </button>
          </div>
          <p className="font-mono text-xs text-dim">{rulesMode === "auto" ? t.admin.settings.rulesModeHintAuto : t.admin.settings.rulesModeHintManual}</p>
        </div>

        {rulesMode === "manual" ? (
          <div className="mt-4">
            <p className="mb-2 font-mono text-xs text-dim">{t.admin.settings.rulesManualHint}</p>
            <Textarea value={rulesMd} onChange={(e) => updateRulesMd(e.target.value)} rows={10} placeholder={t.admin.settings.rulesPlaceholder} />
          </div>
        ) : (
          <div className="mt-4">
            <div className="mb-2 flex items-center justify-between">
              <p className="font-display text-xs uppercase tracking-widest text-amber">{t.admin.settings.rulesAutoPreviewTitle}</p>
              <span className="font-mono text-[11px] text-dim">{t.admin.settings.rulesAutoBadge}</span>
            </div>
            <p className="mb-3 font-mono text-xs text-dim">{t.admin.settings.rulesAutoPreviewHint}</p>
            <div className="max-h-[520px] overflow-auto border border-dim/15 bg-raised p-3">
              {/* lightweight live preview without importing heavy AutoRulesView to avoid client bundling of server-only deps */}
              <div className="space-y-3 text-xs leading-relaxed">
                <div className="border border-amber/20 bg-amber/5 p-2 font-mono text-dim">
                  {t.rules.heroSubtitle}
                </div>
                <div>
                  <strong className="font-display uppercase tracking-wide text-amber">{t.rules.sections.dice}</strong>
                  <p className="text-zinc-300">
                    {format(t.rules.diceDetails, {
                      sides: String(cfg.dice.sides),
                      pass: String(cfg.dice.passDiceCount),
                      drop: String(cfg.dice.dropDiceCount),
                      streak: cfg.dice.dropStreakMultiplier ? t.rules.streakOn : t.rules.streakOff,
                    })}
                  </p>
                </div>
                <div>
                  <strong className="font-display uppercase tracking-wide text-amber">{t.rules.sections.points}</strong>
                  <p className="text-zinc-300">
                    {format(t.rules.pointsDetails, {
                      balance: String(cfg.points.startingBalance),
                      bonus: !cfg.points.bonusAddsToRollOnPass
                        ? t.rules.bonusOff
                        : cfg.points.resetBalanceAfterUse
                          ? t.rules.bonusSpent
                          : t.rules.bonusKept,
                    })}
                    {" · "}
                    {cfg.rerolls.allowed ? format(t.rules.rerollsOn, { limit: String(cfg.rerolls.limitPerGame) }) : t.rules.rerollsOff}
                  </p>
                </div>
                <div>
                  <strong className="font-display uppercase tracking-wide text-amber">{t.rules.sections.board}</strong>
                  <p className="text-zinc-300">{cfg.board.size} cells · {cfg.board.distribution} · loop {cfg.board.loop ? "yes" : "no"} · bonus {cfg.board.bonusCount} penalty {cfg.board.penaltyCount} teleport {cfg.board.teleportCount} event {cfg.board.eventCount}</p>
                </div>
                <div>
                  <strong className="font-display uppercase tracking-wide text-amber">{t.rules.sections.pool}</strong>
                  <p className="text-zinc-300">{cfg.gamePool.source} via {cfg.gamePool.provider} · {cfg.gamePool.filters.ordering} · {cfg.gamePool.maxCandidates} candidates</p>
                  {cfg.gamePool.filters.genres.length || cfg.gamePool.filters.tags.length ? <p className="text-dim">filters: {[...cfg.gamePool.filters.genres, ...cfg.gamePool.filters.tags].join(", ")}</p> : null}
                </div>
                <div className="border-t border-dim/15 pt-2 font-mono text-[11px] uppercase tracking-widest text-dim">Preview updates live — full HUD preview on /rules</div>
              </div>
            </div>
          </div>
        )}
            </div>
          )}

          {activeTab === "pool" && (() => {
            const providerConfiguredIds = new Set(availableProviders.map((p) => p.id));
            const hasAnyProvider = availableProviders.length > 0;
            const needsProvider = cfg.gamePool.source !== "catalog";
            // "internal" is how the config spells "no provider". It used to count
            // as configured here, so an API source with nothing chosen showed
            // "Internal (catalog) ✓" and a green "provider ready — internal".
            const providerChosen = cfg.gamePool.provider !== "internal";
            const selectedProviderConfigured = providerConfiguredIds.has(cfg.gamePool.provider);
            const showProviderMissing = needsProvider && !providerChosen;
            const showProviderWarning = needsProvider && providerChosen && !selectedProviderConfigured;
            const sourceOptions: Array<{ value: SeasonConfig["gamePool"]["source"]; label: string; desc: string; icon: React.ComponentType<{ className?: string }> }> = [
              { value: "catalog", label: t.admin.settings.sourceCatalogLabel, desc: t.admin.settings.sourceCatalogDesc, icon: CircleStackIcon },
              { value: "api", label: t.admin.settings.sourceApiLabel, desc: t.admin.settings.sourceApiDesc, icon: GlobeAltIcon },
              { value: "hybrid", label: t.admin.settings.sourceHybridLabel, desc: t.admin.settings.sourceHybridDesc, icon: SquaresPlusIcon },
            ];
            // The provider is the admin's explicit choice and is never picked on
            // their behalf. This used to auto-pick one — but only from a
            // hard-coded rawg/igdb/steam list, while FreeToGame is always first
            // among the available ones, so the pick never happened and the
            // source quietly stayed on "internal". Switching back restores the
            // last choice; with none, the select waits for one.
            const handleSource = (src: SeasonConfig["gamePool"]["source"]) => {
              if (src === "catalog") {
                if (providerChosen) setLastProvider(cfg.gamePool.provider);
                setGamePool({ source: src, provider: "internal" });
              } else {
                setGamePool({ source: src, provider: providerChosen ? cfg.gamePool.provider : (lastProvider ?? "internal") });
              }
            };
            const handleProvider = (provider: SeasonConfig["gamePool"]["provider"]) => {
              if (provider !== "internal") {
                setLastProvider(provider);
                setProviderMissing(false);
              }
              setGamePool({ provider });
            };
            return (
            <div className="flex flex-col gap-6">
              {/* Source switch — prominent segmented control */}
              <div>
                <div className="mb-2 flex items-center justify-between">
                  <span className="font-display text-[11px] uppercase tracking-widest text-amber">{t.admin.settings.sourceLabel} · game source</span>
                  <span className="font-mono text-[10px] uppercase tracking-widest text-dim">{cfg.gamePool.source} → {showProviderMissing ? "—" : cfg.gamePool.provider}</span>
                </div>
                <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
                  {sourceOptions.map((opt) => {
                    const active = cfg.gamePool.source === opt.value;
                    const Icon = opt.icon;
                    return (
                      <button
                        key={opt.value}
                        type="button"
                        onClick={() => handleSource(opt.value)}
                        aria-pressed={active}
                        className={`relative text-left p-3 flex gap-3 items-start transition duration-150 [clip-path:polygon(6px_0,100%_0,100%_calc(100%-6px),calc(100%-6px)_100%,0_100%,0_6px)] ${active ? "border-2 border-amber bg-amber text-black shadow-[0_0_22px_rgba(251,191,36,0.50),inset_0_1px_0_rgba(255,255,255,0.38),inset_0_-3px_0_rgba(0,0,0,0.30)]" : "border border-zinc-700 bg-[#161616] text-zinc-200 hover:border-zinc-500 hover:bg-[#1e1e1c] hover:brightness-[1.04] opacity-[0.92] hover:opacity-100"}`}
                      >
                        {active && <span className="pointer-events-none absolute right-2 top-2 inline-flex size-5 items-center justify-center rounded-full bg-black text-amber border border-black/20" aria-hidden><CheckCircleIcon className="size-3.5" /></span>}
                        <span className={`inline-flex size-8 shrink-0 items-center justify-center border [clip-path:polygon(4px_0,100%_0,100%_calc(100%-4px),calc(100%-4px)_100%,0_100%,0_4px)] ${active ? "bg-black text-amber border-black/30 shadow-[inset_0_1px_0_rgba(255,255,255,0.12)]" : "bg-[#232323] text-zinc-400 border-zinc-700"}`}><Icon className="size-4" aria-hidden /></span>
                        <span className="min-w-0 pr-6">
                          <span className={`font-display text-sm uppercase tracking-wider ${active ? "text-black font-bold" : "text-zinc-100"}`}>{opt.label}</span>
                          {active && <span className="ml-2 inline-flex items-center border border-black/20 bg-black px-1.5 py-0.5 font-display text-[10px] leading-none uppercase tracking-widest text-amber [clip-path:polygon(3px_0,100%_0,100%_calc(100%-3px),calc(100%-3px)_100%,0_100%,0_3px)]">{t.admin.settings.sourceActiveBadge}</span>}
                          <span className={`mt-0.5 block text-xs leading-snug ${active ? "text-black/70" : "text-zinc-500"}`}>{opt.desc}</span>
                        </span>
                      </button>
                    );
                  })}
                </div>
                <p className="mt-2 font-mono text-xs text-dim">{t.admin.settings.poolHint}</p>
              </div>

              {/* Provider row — only when API is involved */}
              <div className={`hud-card p-4 [clip-path:polygon(6px_0,100%_0,100%_calc(100%-6px),calc(100%-6px)_100%,0_100%,0_6px)] ${needsProvider ? "bg-[#0f0f0f] border-zinc-800" : "bg-[#0f0f0f]/60 border-zinc-800 opacity-80"}`}>
                <div className="grid grid-cols-1 gap-4 lg:grid-cols-[1.2fr_1fr]">
                  <Field label={t.admin.settings.providerLabel} hint={t.admin.settings.providerHint}>
                    <Select value={cfg.gamePool.provider} onChange={(e) => handleProvider(e.target.value as SeasonConfig["gamePool"]["provider"])} disabled={!needsProvider}>
                      {needsProvider ? (
                        <>
                          {/* Not a provider: the empty state an API source starts in until one is chosen. */}
                          <option value="internal" disabled>{t.admin.settings.providerPlaceholder}</option>
                          {GAME_PROVIDERS.filter((o) => o.value !== "internal").map((o) => {
                            const configured = providerConfiguredIds.has(o.value);
                            return (
                              <option key={o.value} value={o.value}>
                                {o.label}{configured ? " ✓" : " · not configured"}
                              </option>
                            );
                          })}
                        </>
                      ) : (
                        GAME_PROVIDERS.filter((o) => o.value === "internal").map((o) => (
                          <option key={o.value} value={o.value}>{o.label}</option>
                        ))
                      )}
                    </Select>
                    <div className="mt-1.5 flex flex-wrap items-center gap-1.5">
                      {GAME_PROVIDERS.map((o) => {
                        // Catalog mode shows only "internal"; API/hybrid shows only real providers.
                        if (needsProvider === (o.value === "internal")) return null;
                        const configured = o.value === "internal" || providerConfiguredIds.has(o.value);
                        const isSelected = cfg.gamePool.provider === o.value;
                        return (
                          <span key={o.value} className={`inline-flex items-center gap-1 border px-2 py-0.5 font-mono text-[10px] uppercase tracking-widest [clip-path:polygon(3px_0,100%_0,100%_calc(100%-3px),calc(100%-3px)_100%,0_100%,0_3px)] ${isSelected ? "border-amber bg-amber/10 text-amber" : configured ? "border-emerald-800 bg-emerald-950/30 text-emerald-300" : "border-red-900 bg-red-950/30 text-red-300"}`}>
                            <span className={`size-1.5 rounded-full ${configured ? "bg-emerald-500" : "bg-red-500"}`} aria-hidden />{o.label}
                          </span>
                        );
                      })}
                    </div>
                  </Field>
                  <Field label={t.admin.settings.orderingLabel} hint={t.admin.settings.orderingHint}>
                    <Select value={cfg.gamePool.filters.ordering} onChange={(e) => setFilters({ ordering: e.target.value })}>
                      {ORDERINGS.map((o) => (
                        <option key={o.value} value={o.value}>
                          {o.label}
                        </option>
                      ))}
                    </Select>
                    <p className="mt-1 font-mono text-[11px] text-dim">Ordering affects API & catalog picks equally</p>
                  </Field>
                </div>
                {!needsProvider && (
                  <p className="mt-3 flex items-center gap-1.5 border border-dim/15 bg-raised px-3 py-2 font-mono text-xs text-dim [clip-path:polygon(4px_0,100%_0,100%_calc(100%-4px),calc(100%-4px)_100%,0_100%,0_4px)]"><CircleStackIcon className="size-3.5 text-amber" aria-hidden /> {t.admin.settings.catalogOnlyNote}</p>
                )}
                {showProviderMissing && (
                  <div role={providerMissing ? "alert" : undefined} className={`mt-3 flex items-start gap-2 border p-3 [clip-path:polygon(4px_0,100%_0,100%_calc(100%-4px),calc(100%-4px)_100%,0_100%,0_4px)] ${providerMissing ? "border-danger/40 bg-danger/10" : "border-amber/30 bg-amber/10"}`}>
                    <ExclamationTriangleIcon className={`size-4 shrink-0 ${providerMissing ? "text-red-300" : "text-amber"}`} aria-hidden />
                    <p className={`text-sm font-medium ${providerMissing ? "text-red-300" : "text-amber"}`}>{t.admin.settings.providerRequired}</p>
                  </div>
                )}
                {showProviderWarning && (
                  <div className="mt-3 flex items-start gap-2 border border-amber/30 bg-amber/10 p-3 [clip-path:polygon(4px_0,100%_0,100%_calc(100%-4px),calc(100%-4px)_100%,0_100%,0_4px)]">
                    <ExclamationTriangleIcon className="size-4 shrink-0 text-amber" aria-hidden />
                    <div className="min-w-0">
                      <p className="text-sm font-medium text-amber">{format(t.admin.settings.providerNotConfiguredShort, { provider: cfg.gamePool.provider })}</p>
                      <p className="mt-0.5 text-xs leading-relaxed text-zinc-400">{t.admin.settings.providerKeyNote} · <Link href="/admin/settings" className="underline decoration-amber/50 underline-offset-4 hover:text-amber">Settings → Integrations</Link></p>
                    </div>
                  </div>
                )}
                {needsProvider && providerChosen && selectedProviderConfigured && (
                  <p className="mt-3 inline-flex items-center gap-1.5 font-mono text-xs text-emerald-300"><CheckCircleIcon className="size-3.5" aria-hidden /> {t.admin.settings.providerReady} — {availableProviders.find((p) => p.id === cfg.gamePool.provider)?.label ?? cfg.gamePool.provider}</p>
                )}
                {needsProvider && cfg.gamePool.provider === "freetogame" && (() => {
                  // FreeToGame has its own category vocabulary; say which of the
                  // season's filter values it cannot tell apart, and when no game
                  // can match at all, before a player finds out from a failed roll.
                  const support = f2gFilterSupport(cfg.gamePool.filters);
                  const labelOf = (list: ReadonlyArray<{ value: string; label: string }>, v: string) => list.find((o) => o.value === v)?.label ?? v;
                  const ignored = [
                    ...support.ignoredGenres.map((g) => labelOf(GENRES, g)),
                    ...support.ignoredTags.map((tg) => labelOf(TAGS, tg)),
                  ];
                  const blockedText =
                    support.blocked === "primary" ? format(t.admin.settings.f2gBlockedPrimary, { tag: categoryLabel(cfg.gamePool.filters.primaryTag ?? "") })
                    : support.blocked === "genres" ? t.admin.settings.f2gBlockedGenres
                    : support.blocked === "tags" ? t.admin.settings.f2gBlockedTags
                    : support.blocked === "platforms" ? t.admin.settings.f2gBlockedPlatforms
                    : null;
                  if (!blockedText && ignored.length === 0) return null;
                  return (
                    <div className="mt-3 flex flex-col gap-2">
                      {blockedText && (
                        <div role="alert" className="flex items-start gap-2 border border-danger/40 bg-danger/10 p-3 [clip-path:polygon(4px_0,100%_0,100%_calc(100%-4px),calc(100%-4px)_100%,0_100%,0_4px)]">
                          <ExclamationTriangleIcon className="size-4 shrink-0 text-red-300" aria-hidden />
                          <p className="text-sm font-medium text-red-300">{blockedText}</p>
                        </div>
                      )}
                      {!blockedText && ignored.length > 0 && (
                        <div className="flex items-start gap-2 border border-amber/30 bg-amber/10 p-3 [clip-path:polygon(4px_0,100%_0,100%_calc(100%-4px),calc(100%-4px)_100%,0_100%,0_4px)]">
                          <ExclamationTriangleIcon className="size-4 shrink-0 text-amber" aria-hidden />
                          <p className="text-sm text-amber">{format(t.admin.settings.f2gIgnored, { list: ignored.join(", ") })}</p>
                        </div>
                      )}
                    </div>
                  );
                })()}
                {needsProvider && !hasAnyProvider && (
                  <div className="mt-3 border border-danger/30 bg-danger/10 p-3 [clip-path:polygon(4px_0,100%_0,100%_calc(100%-4px),calc(100%-4px)_100%,0_100%,0_4px)]">
                    <p className="text-sm font-medium text-red-300">{t.admin.settings.noProvidersConfiguredShort}</p>
                    <p className="mt-1 text-xs leading-relaxed text-zinc-400">{t.admin.settings.noProvidersConfiguredHint}</p>
                    <Link href="/admin/settings" className="hud-btn hud-btn-primary mt-2 inline-flex !py-1.5 !px-3 text-xs">Go to Settings</Link>
                  </div>
                )}
              </div>

              {/* Primary tag — the one requirement; everything below only ranks while it is set */}
              <div className="hud-card bg-[#0f0f0f] border-zinc-800 p-4 [clip-path:polygon(6px_0,100%_0,100%_calc(100%-6px),calc(100%-6px)_100%,0_100%,0_6px)]">
                <Field label={t.admin.settings.primaryTagLabel} hint={t.admin.settings.primaryTagHint}>
                  <Select
                    value={cfg.gamePool.filters.primaryTag ?? ""}
                    onChange={(e) => setFilters({ primaryTag: e.target.value || null })}
                  >
                    <option value="">{t.admin.settings.primaryTagNone}</option>
                    <optgroup label={t.admin.settings.primaryTagGenres}>
                      {GENRES.map((g) => (
                        <option key={g.value} value={g.value}>{g.label}</option>
                      ))}
                    </optgroup>
                    <optgroup label={t.admin.settings.primaryTagTags}>
                      {TAGS.map((tg) => (
                        <option key={tg.value} value={tg.value}>{tg.label}</option>
                      ))}
                    </optgroup>
                  </Select>
                </Field>
                <p className="mt-2 font-mono text-xs leading-relaxed text-dim">
                  {cfg.gamePool.filters.primaryTag ? t.admin.settings.primaryTagSoftNote : t.admin.settings.primaryTagOffNote}
                </p>
              </div>

              {/* Advanced filters — collapsible (less important) */}
              {(() => {
                const activeCount =
                  cfg.gamePool.filters.genres.length +
                  cfg.gamePool.filters.platforms.length +
                  cfg.gamePool.filters.tags.length +
                  cfg.gamePool.filters.esrb.length +
                  (cfg.gamePool.filters.searchQuery ? 1 : 0) +
                  (cfg.gamePool.filters.metacriticMin !== null ? 1 : 0) +
                  (cfg.gamePool.filters.metacriticMax !== null ? 1 : 0) +
                  (cfg.gamePool.filters.ratingMin !== null ? 1 : 0) +
                  (cfg.gamePool.filters.ratingMax !== null ? 1 : 0) +
                  (cfg.gamePool.filters.yearMin !== null ? 1 : 0) +
                  (cfg.gamePool.filters.yearMax !== null ? 1 : 0) +
                  (cfg.gamePool.filters.players !== "any" ? 1 : 0) +
                  (cfg.gamePool.filters.onlyWithCover ? 1 : 0) +
                  (cfg.gamePool.autoFetchOnRoll ? 1 : 0);
                return (
                  <div className="hud-card overflow-hidden border-zinc-800 [clip-path:polygon(6px_0,100%_0,100%_calc(100%-6px),calc(100%-6px)_100%,0_100%,0_6px)]">
                    <button
                      type="button"
                      onClick={() => setPoolAdvancedOpen((v) => !v)}
                      aria-expanded={poolAdvancedOpen}
                      className="flex w-full items-center justify-between gap-4 bg-[#0f0f0f] px-4 py-3.5 text-left transition hover:bg-[#151515]"
                    >
                      <span className="flex min-w-0 items-center gap-3">
                        <span className="inline-flex size-8 shrink-0 items-center justify-center border border-amber/30 bg-amber/12 text-amber shadow-[0_0_10px_rgba(251,191,36,0.15)] [clip-path:polygon(4px_0,100%_0,100%_calc(100%-4px),calc(100%-4px)_100%,0_100%,0_4px)]">
                          <AdjustmentsHorizontalIcon className="size-4" aria-hidden />
                        </span>
                        <span className="flex min-w-0 flex-col gap-0.5 text-left">
                          <span className="flex flex-wrap items-center gap-2">
                            <span className="font-display text-[13px] font-bold uppercase tracking-widest leading-none text-zinc-100">{t.admin.settings.advancedFiltersTitle}</span>
                            {activeCount > 0 && <Badge variant="amber" size="sm" className="shrink-0">{format(t.admin.settings.filtersCountLabel, { count: String(activeCount) })}</Badge>}
                          </span>
                          <span className="max-w-[52ch] font-sans text-xs leading-snug text-zinc-400">{t.admin.settings.advancedFiltersHint}</span>
                        </span>
                      </span>
                      <span className="flex shrink-0 items-center gap-2.5">
                        <span className={`hidden font-mono text-xs uppercase tracking-widest transition sm:inline ${poolAdvancedOpen ? "text-amber" : "text-zinc-400"}`}>{poolAdvancedOpen ? t.admin.settings.hideFilters : t.admin.settings.showFilters}</span>
                        <span className={`inline-flex size-7 items-center justify-center border shadow-sm [clip-path:polygon(4px_0,100%_0,100%_calc(100%-4px),calc(100%-4px)_100%,0_100%,0_4px)] transition ${poolAdvancedOpen ? "border-amber bg-amber text-black shadow-[0_0_12px_rgba(251,191,36,0.45)]" : "border-zinc-600 bg-[#1e1e1e] text-zinc-300 hover:border-zinc-500 hover:text-amber"}`}>
                          <ChevronDownIcon className={`size-4 transition duration-200 ${poolAdvancedOpen ? "rotate-180" : ""}`} aria-hidden />
                        </span>
                      </span>
                    </button>
                    <AnimatePresence initial={false}>
                      {poolAdvancedOpen && (
                        <motion.div
                          key="advanced-filters"
                          initial={{ height: 0, opacity: 0 }}
                          animate={{ height: "auto", opacity: 1 }}
                          exit={{ height: 0, opacity: 0 }}
                          transition={{ duration: 0.32, ease: [0.4, 0, 0.2, 1] }}
                          className="overflow-hidden border-t border-zinc-800"
                        >
                          <div className="bg-[#0f0f0f]/60 p-4 flex flex-col gap-6">
              <div className="flex flex-col gap-2">
                <span className="font-display uppercase tracking-widest text-[11px] text-zinc-400">{t.admin.settings.filterGenres}</span>
                <div className="flex flex-wrap gap-1.5">
                  {GENRES.map((g) => (
                    <Chip key={g.value} active={cfg.gamePool.filters.genres.includes(g.value)} onClick={() => setFilters({ genres: cfg.gamePool.filters.genres.includes(g.value) ? cfg.gamePool.filters.genres.filter((x) => x !== g.value) : [...cfg.gamePool.filters.genres, g.value] })}>
                      {g.label}
                    </Chip>
                  ))}
                </div>
              </div>

              <div className="flex flex-col gap-2">
                <span className="font-display uppercase tracking-widest text-[11px] text-zinc-400">{t.admin.settings.filterPlatforms}</span>
                <div className="flex flex-wrap gap-1.5">
                  {PLATFORMS.map((p) => (
                    <Chip key={p.value} active={cfg.gamePool.filters.platforms.includes(p.value)} onClick={() => setFilters({ platforms: cfg.gamePool.filters.platforms.includes(p.value) ? cfg.gamePool.filters.platforms.filter((x) => x !== p.value) : [...cfg.gamePool.filters.platforms, p.value] })}>
                      {p.label}
                    </Chip>
                  ))}
                </div>
              </div>

              <div className="flex flex-col gap-2">
                <span className="font-display uppercase tracking-widest text-[11px] text-zinc-400">{t.admin.settings.filterTags}</span>
                <div className="flex flex-wrap gap-1.5">
                  {TAGS.map((tg) => (
                    <Chip key={tg.value} active={cfg.gamePool.filters.tags.includes(tg.value)} onClick={() => setFilters({ tags: cfg.gamePool.filters.tags.includes(tg.value) ? cfg.gamePool.filters.tags.filter((x) => x !== tg.value) : [...cfg.gamePool.filters.tags, tg.value] })}>
                      {tg.label}
                    </Chip>
                  ))}
                </div>
              </div>

              <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
                <Field label={t.admin.settings.metaMinLabel} hint={t.admin.settings.metacriticHint}>
                  <Input type="number" placeholder="—" min={0} max={100} value={cfg.gamePool.filters.metacriticMin ?? ""} onChange={(e) => setFilters({ metacriticMin: e.target.value === "" ? null : Number(e.target.value) })} />
                </Field>
                <Field label={t.admin.settings.metaMaxLabel}>
                  <Input type="number" placeholder="—" min={0} max={100} value={cfg.gamePool.filters.metacriticMax ?? ""} onChange={(e) => setFilters({ metacriticMax: e.target.value === "" ? null : Number(e.target.value) })} />
                </Field>
                <Field label={t.admin.settings.ratingMinLabel} hint={t.admin.settings.ratingHint}>
                  <Input type="number" step={0.1} placeholder="—" min={0} max={5} value={cfg.gamePool.filters.ratingMin ?? ""} onChange={(e) => setFilters({ ratingMin: e.target.value === "" ? null : Number(e.target.value) })} />
                </Field>
                <Field label={t.admin.settings.ratingMaxLabel}>
                  <Input type="number" step={0.1} placeholder="—" min={0} max={5} value={cfg.gamePool.filters.ratingMax ?? ""} onChange={(e) => setFilters({ ratingMax: e.target.value === "" ? null : Number(e.target.value) })} />
                </Field>
              </div>

              <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
                <Field label={t.admin.settings.yearMinLabel} hint={t.admin.settings.yearHint}>
                  <Input type="number" placeholder="—" value={cfg.gamePool.filters.yearMin ?? ""} onChange={(e) => setFilters({ yearMin: e.target.value === "" ? null : Number(e.target.value) })} />
                </Field>
                <Field label={t.admin.settings.yearMaxLabel}>
                  <Input type="number" placeholder="—" value={cfg.gamePool.filters.yearMax ?? ""} onChange={(e) => setFilters({ yearMax: e.target.value === "" ? null : Number(e.target.value) })} />
                </Field>
                <Field label={t.admin.settings.playersLabel} hint={t.admin.settings.playersHint}>
                  <Select value={cfg.gamePool.filters.players} onChange={(e) => setFilters({ players: e.target.value as SeasonConfig["gamePool"]["filters"]["players"] })}>
                    <option value="any">{t.admin.settings.playersAny}</option>
                    <option value="single">{t.admin.settings.playersSingle}</option>
                    <option value="multi">{t.admin.settings.playersMulti}</option>
                    <option value="coop">{t.admin.settings.playersCoop}</option>
                  </Select>
                </Field>
                <Field label={t.admin.settings.searchQueryLabel} hint={t.admin.settings.searchQueryHint}>
                  <Input type="text" placeholder="e.g. elden ring" value={cfg.gamePool.filters.searchQuery ?? ""} onChange={(e) => setFilters({ searchQuery: e.target.value || null })} />
                </Field>
              </div>

              <div className="flex flex-col gap-2">
                <span className="font-display uppercase tracking-widest text-[11px] text-zinc-400">{t.admin.settings.filterEsrb}</span>
                <div className="flex flex-wrap gap-1.5">
                  {ESRB.map((e) => (
                    <Chip key={e.value} active={cfg.gamePool.filters.esrb.includes(e.value)} onClick={() => setFilters({ esrb: cfg.gamePool.filters.esrb.includes(e.value) ? cfg.gamePool.filters.esrb.filter((x) => x !== e.value) : [...cfg.gamePool.filters.esrb, e.value] })}>
                      {e.label}
                    </Chip>
                  ))}
                </div>
              </div>

              <div className="grid grid-cols-1 lg:grid-cols-2 gap-4 hud-card p-3 bg-black/20">
                <Switch checked={cfg.gamePool.filters.onlyWithCover} onChange={(v) => setFilters({ onlyWithCover: v })} label={t.admin.settings.onlyWithCoverLabel} description={t.admin.settings.onlyWithCoverDescription} />
                <Switch checked={cfg.gamePool.autoFetchOnRoll} onChange={(v) => setGamePool({ autoFetchOnRoll: v })} label={t.admin.settings.autoFetchLabel} description={t.admin.settings.autoFetchDescription} />
                <Switch checked={cfg.gamePool.catalog.allowManualAdd} onChange={(v) => setCatalog({ allowManualAdd: v })} label={t.admin.settings.manualAddLabel} description={t.admin.settings.manualAddDescription} />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <Field label={t.admin.settings.maxCandidatesLabel} hint={t.admin.settings.maxCandidatesHint}>
                  <Input type="number" min={1} max={100} value={cfg.gamePool.maxCandidates} onChange={(e) => setGamePool({ maxCandidates: Number(e.target.value) })} />
                </Field>
                <Field label={t.admin.settings.cacheTtlLabel} hint={t.admin.settings.cacheTtlHint}>
                  <Input type="number" min={0} max={720} value={cfg.gamePool.cacheTtlHours} onChange={(e) => setGamePool({ cacheTtlHours: Number(e.target.value) })} />
                </Field>
              </div>
                          </div>
                        </motion.div>
                      )}
                    </AnimatePresence>
                  </div>
                );
              })()}
            </div>
            );
          })()}
        </div>

        {(movedChapters || movedSites) && (
          <div role="alert" className="flex flex-wrap items-center justify-between gap-3 border-t border-amber/30 bg-amber/5 px-5 py-3 text-sm">
            <p className="min-w-0 flex-[1_1_18rem]">{movedChapters ? t.core.errors.adminChaptersLocked : t.core.errors.adminExpeditionLocked}</p>
            <button type="button" className="hud-btn min-h-11" onClick={() => {
              const { size, loop, route } = initialConfig.board;
              setBoard({ size, loop, ...(movedChapters && { route }) });
            }}>{movedChapters ? t.admin.settings.restoreChapters : t.admin.settings.restoreExpedition}</button>
          </div>
        )}
        <div className="flex flex-wrap items-center justify-between gap-3 border-t border-zinc-800 bg-[#0f0f0f] px-5 py-3">
          <div className="flex flex-wrap items-center gap-3">
            <button
              type="button"
              onClick={handleResetStage}
              className={`inline-flex items-center gap-1.5 font-display text-xs uppercase tracking-wider transition ${
                resetArmed === activeTab ? "text-red-400" : "text-zinc-400 hover:text-amber"
              }`}
            >
              <ArrowPathIcon className="h-4 w-4" aria-hidden />
              {resetArmed === activeTab ? t.admin.settings.resetStageArmed : t.admin.settings.resetStage}
            </button>
            {stageConfirmed && (
              <span className="inline-flex items-center gap-1 text-xs text-emerald-400">
                <CheckIcon className="h-4 w-4" aria-hidden />
                {t.admin.settings.stageConfirmedBadge}
              </span>
            )}
          </div>
          <div className="flex items-center gap-3">
            <span className="hidden text-xs text-zinc-500 lg:block">{t.admin.settings.resetStageHint}</span>
            <button
              type="submit"
              onClick={() => {
                confirmRef.current = activeTab;
              }}
              disabled={pending || !boardValid || movedChapters || movedSites}
              className="hud-btn hud-btn-primary px-5 py-2 disabled:opacity-50"
            >
              {isLastPendingStage ? t.admin.settings.finishSetup : t.admin.settings.confirmStage}
            </button>
          </div>
        </div>
      </div>

      

      {state?.error && <DebugError debug={state?.debug} title="season settings" />}
      {state?.ok && <div className="hud-card p-3 bg-emerald-950/30 border-emerald-800 text-sm text-emerald-300 [clip-path:polygon(4px_0,100%_0,100%_calc(100%-4px),calc(100%-4px)_100%,0_100%,0_4px)]">{state.ok}</div>}

      <div className="flex gap-3 justify-end">
        <button type="submit" disabled={pending || !boardValid || movedChapters || movedSites} className="hud-btn hud-btn-primary px-6 py-2 disabled:opacity-50">
          {pending ? t.admin.settings.savingButton : t.admin.settings.saveButton}
        </button>
      </div>

      <p className="text-xs text-zinc-500 text-center">{t.admin.settings.changesNote}</p>
    </form>
  );
}
