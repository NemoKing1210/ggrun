"use client";

import { useMemo, useState, type ReactNode } from "react";
import {
  AdjustmentsHorizontalIcon,
  ArrowPathIcon,
  ChartBarIcon,
  ChevronDownIcon,
  ExclamationTriangleIcon,
  LinkIcon,
  PlusIcon,
  Squares2X2Icon,
} from "@heroicons/react/24/outline";

import { BiomeIcon } from "@/components/board/adventure/BiomeIcon";
import { landscapes } from "@/components/board/adventure/layout";
import { Badge } from "@/components/ui/Badge";
import { Chip } from "@/components/ui/Chip";
import { Field } from "@/components/ui/Field";
import { Input } from "@/components/ui/Input";
import { Range } from "@/components/ui/Range";
import { Select } from "@/components/ui/Select";
import { Switch } from "@/components/ui/Switch";
import { useI18n } from "@/lib/i18n/client";
import {
  EXPEDITION_KINDS,
  expeditionKeys,
  expeditionLocations,
  expeditionPositions,
  type ExpeditionKind,
} from "@/lib/engine/board/expedition";
import { milestonePositions, routeChapters, type RouteChapter } from "@/lib/engine/board/milestones";
import { challengeTrack, milestonePair } from "@/lib/engine/board/milestone-pair";
import { tacticalStopsEnabled } from "@/lib/engine/board/tactical-stops";
import { format } from "@/lib/i18n/format";
import {
  CHALLENGE_TRACKS,
  catalogPickInputs,
  dropTable,
  matchesCatalogFilter,
  poolPolarity,
  RARITY_TIER,
  RARITY_WEIGHT,
  simulateSpins,
  sliceKey,
  spinGaps,
  type CatalogSubject,
  type ChallengeTrack,
  type EntryView,
  type IeeConfig,
  type IeePlayerSnapshot,
  type PickInput,
  type Polarity,
  type Rarity,
  type SeasonCatalogEntry,
  type SeasonConfig,
} from "@/lib/engine";
import {
  attachEntry,
  detachEntry,
  indexOptions,
  isHandout,
  pinRevision,
  requiredBy,
  tuneEntry,
} from "@/lib/modules/iee/catalog/edit";
import { revisionDiff } from "@/lib/modules/iee/catalog/diff";
import type { LibraryOption, RevisionOption } from "@/lib/modules/iee/catalog/views";
import { RevisionDiffView } from "@/components/admin/RevisionDiff";
import { Modal } from "@/components/ui/Modal";
import { EntryDescription } from "@/components/iee/EntryDescription";
import { IeeIcon } from "@/components/iee/IeeIcon";
import { IeeFilterBar, type ChipGroup } from "@/components/admin/IeeFilterBar";
import { suggestedChallengeTrack } from "./challenge-ideas";

const RARITIES: Rarity[] = ["common", "rare", "epic", "legendary"];

export type EventOption = { key: string; title: string };

/**
 * What the stage needs from the library, prepared on the server: every entry
 * the season may attach (and whatever it already attaches), each revision
 * compiled into its view — the stage has no compiler.
 */
export interface IeeStageCatalog {
  options: readonly LibraryOption[];
}

/** One line of the stage: a library entry, attached or not. */
type StageRow = {
  option: LibraryOption;
  /** The season's catalog row; null while the entry is not attached. */
  row: SeasonCatalogEntry | null;
  /** The pinned revision, or the latest for an entry not attached. */
  revision: RevisionOption;
  view: EntryView;
  latest: RevisionOption;
  /** The wheel it drops from: the row's pool, else the entry's character. */
  polarity: Polarity;
  /** Attached entries that hand this one out. */
  requiredBy: string[];
  name: string;
  description: string;
};

/** A neutral mid-season player, so the preview is not skewed by one participant. */
const PREVIEW_PLAYER: IeePlayerSnapshot = {
  seasonPlayerId: "preview",
  position: 20,
  balancePoints: 0,
  rollSeq: 10,
  moveCount: 10,
  rank: 2,
  status: "active",
};

const PREVIEW_PLAYERS = 4;
const SIMULATION_DRAWS = 1000;

function subjectOf(view: EntryView): CatalogSubject {
  return {
    entryId: view.entryId,
    revisionId: view.revisionId,
    kind: view.kind,
    key: view.key,
    character: view.character,
    rarity: view.rarity,
    tags: view.tags,
    stacking: view.stacking,
  };
}

const nullableNumber = (value: string): number | null => (value.trim() === "" ? null : Math.max(0, Number(value) || 0));

export function IeeStage({
  cfg,
  onChange,
  events,
  catalog,
  rows: catalogRows,
  onRowsChange,
  initialPack,
  chaptersLocked = false,
}: {
  cfg: SeasonConfig;
  onChange: (next: SeasonConfig) => void;
  events: EventOption[];
  catalog: IeeStageCatalog;
  /** The season's catalog as the wizard is editing it. */
  rows: readonly SeasonCatalogEntry[];
  onRowsChange: (next: SeasonCatalogEntry[]) => void;
  /** A pack to filter to on arrival — the library's "attach to a season". */
  initialPack?: string;
  /** Launch locks checkpoint placement and team event settings. */
  chaptersLocked?: boolean;
}) {
  const { t, locale } = useI18n();
  const s = t.iee.stage;
  const [advanced, setAdvanced] = useState<string | null>(null);
  // One filter over both pools rather than one per section: an admin looking
  // for an entry does not know, or care, which polarity it sits under.
  const [query, setQuery] = useState("");
  const [armed, setArmed] = useState("all");
  const [kind, setKind] = useState("all");
  const [pack, setPack] = useState(() =>
    initialPack && catalog.options.some((option) => option.pack.id === initialPack) ? initialPack : "all",
  );
  // A switch to another revision waits here until the admin has seen what it changes.
  const [switching, setSwitching] = useState<{ entryId: string; revisionId: string } | null>(null);
  const iee = cfg.iee;
  const setIee = (patch: Partial<IeeConfig>) => onChange({ ...cfg, iee: { ...iee, ...patch } });

  const index = useMemo(() => indexOptions(catalog.options), [catalog.options]);

  // Items first, then effects, each by name — the order the stage has always used.
  const rows: StageRow[] = useMemo(() => {
    const byEntry = new Map(catalogRows.map((r) => [r.entryId, r]));
    const out: StageRow[] = [];
    for (const option of catalog.options) {
      const row = byEntry.get(option.entryId) ?? null;
      const latest = option.revisions.find((r) => r.revisionId === option.latestRevisionId);
      const pinned = row ? option.revisions.find((r) => r.revisionId === row.revisionId) : latest;
      const revision = pinned?.view ? pinned : latest?.view ? latest : null;
      if (!revision?.view || !latest) continue;
      out.push({
        option,
        row,
        revision,
        view: revision.view,
        latest,
        polarity: row ? poolPolarity(row.pool) : revision.view.polarity,
        requiredBy: row ? requiredBy(catalogRows, index, option.entryId) : [],
        name: revision.view.name[locale],
        description: revision.view.ruleText[locale],
      });
    }
    return out.sort((a, b) =>
      a.option.kind === b.option.kind ? a.name.localeCompare(b.name, locale) : a.option.kind === "item" ? -1 : 1,
    );
  }, [catalog.options, catalogRows, index, locale]);

  const nameOf = (entryId: string) => rows.find((r) => r.option.entryId === entryId)?.name ?? entryId;

  /** Builds the picker input the preview and the simulator both use. */
  const pickInput = (polarity: Polarity, rng: () => number): PickInput => {
    const { candidates, entries } = catalogPickInputs(
      rows.filter((r) => r.row !== null).map((r) => ({ subject: subjectOf(r.view), row: r.row! })),
    );
    return {
      polarity,
      config: iee,
      catalog: candidates,
      entries,
      catalogDefaults: {},
      player: PREVIEW_PLAYER,
      counters: { perSeason: {}, perPlayer: {}, lastDropRollSeq: {} },
      activeEffectKeys: [],
      heldItemCount: 0,
      seasonRollSeq: 10,
      playerCount: PREVIEW_PLAYERS,
      rng,
    };
  };

  const table = (polarity: Polarity) => dropTable(pickInput(polarity, () => 0));

  const runSimulation = (polarity: Polarity) => {
    // Math.random here on purpose: the point is to see real spread, and the
    // engine takes the generator as an argument precisely so this is possible.
    const { rng: _rng, ...wheel } = pickInput(polarity, Math.random);
    return simulateSpins(wheel, SIMULATION_DRAWS, Math.random);
  };

  /**
   * Every entry the library offers, attached and switched on at one weight —
   * but a handout: it plays when an item hands it out, never off a wheel, and
   * comes in disabled with what hands it out.
   */
  const attachAll = (weight: number) => {
    let next: SeasonCatalogEntry[] = [];
    for (const option of catalog.options.filter((o) => o.available && !isHandout(o))) {
      next = attachEntry(next, index, option.entryId, { weight });
    }
    return next;
  };

  const applyPreset = (preset: "off" | "light" | "standard" | "chaos") => {
    if (preset === "off") return setIee({ enabled: false });
    if (preset === "light") {
      onRowsChange(attachAll(RARITY_WEIGHT.rare));
      return setIee({
        enabled: true,
        allowTargetingOthers: false,
        pvpProtectionMoves: 3,
        nothingWeight: 200,
        catchUp: { enabled: false, maxMultiplier: 1.5 },
      });
    }
    if (preset === "standard") {
      onRowsChange(attachAll(RARITY_WEIGHT.common));
      return setIee({
        enabled: true,
        allowTargetingOthers: true,
        pvpProtectionMoves: 3,
        nothingWeight: 50,
        catchUp: { enabled: false, maxMultiplier: 1.5 },
      });
    }
    onRowsChange(attachAll(RARITY_WEIGHT.common));
    return setIee({
      enabled: true,
      allowTargetingOthers: true,
      pvpProtectionMoves: 0,
      nothingWeight: 0,
      catchUp: { enabled: true, maxMultiplier: 2 },
    });
  };

  const visibleRows = useMemo(
    () =>
      rows.filter(
        (row) =>
          (kind === "all" || row.option.kind === kind) &&
          (armed !== "grant" || row.row?.enabled === false) &&
          (pack === "all" || row.option.pack.id === pack) &&
          matchesCatalogFilter(
            {
              key: row.option.key,
              name: row.name,
              description: row.description,
              polarity: row.polarity,
              rarity: row.row?.rarity ?? row.view.rarity,
              armed: Boolean(row.row?.enabled),
            },
            { query, armed: armed === "on" || armed === "off" ? armed : "all" },
          ),
      ),
    [rows, query, armed, pack, kind],
  );

  const packs = useMemo(() => {
    const seen = new Map<string, LibraryOption["pack"]>();
    for (const o of catalog.options) seen.set(o.pack.id, o.pack);
    return [...seen.values()];
  }, [catalog.options]);

  const filterGroups: ChipGroup[] = [
    {
      id: "kind",
      label: t.iee.admin.filters.kind,
      value: kind,
      onChange: setKind,
      options: [
        { value: "item", label: t.iee.admin.tabs.items },
        { value: "effect", label: t.iee.admin.tabs.effects },
      ],
    },
    {
      id: "armed",
      label: s.filterArmed,
      value: armed,
      onChange: setArmed,
      options: [
        { value: "on", label: t.iee.admin.filters.armedOn },
        { value: "off", label: t.iee.admin.filters.armedOff },
        { value: "grant", label: s.grantedOnly },
      ],
    },
    ...(packs.length > 1
      ? [
          {
            id: "pack",
            label: s.filterPack,
            value: pack,
            onChange: setPack,
            options: packs.map((p) => ({ value: p.id, label: p.name[locale] })),
          },
        ]
      : []),
  ];

  const setOn = (entryId: string, on: boolean) =>
    onRowsChange(on ? attachEntry(catalogRows, index, entryId) : detachEntry(catalogRows, index, entryId));

  const bulk = (selection: StageRow[], on: boolean) => {
    let next = [...catalogRows];
    for (const row of selection) {
      if (on && !row.row?.enabled && row.option.available) next = attachEntry(next, index, row.option.entryId);
      else if (!on && row.row?.enabled) next = detachEntry(next, index, row.option.entryId);
    }
    onRowsChange(next);
  };

  // Adding a pack or search result preserves current revisions and tuning.
  // As with presets, handouts follow the entries that grant them.
  const additions = visibleRows.filter((r) => !r.row?.enabled && r.option.available && !isHandout(r.option));
  const filtered = query.trim() !== "" || filterGroups.some((group) => group.value !== "all");
  const enabled = rows.filter((r) => r.row?.enabled);
  const enabledItems = enabled.filter((r) => r.option.kind === "item").length;
  const grants = rows.filter((r) => r.row?.enabled === false).length;

  const tags = useMemo(
    () => [...new Set(rows.flatMap((r) => r.view.tags))].sort(),
    [rows],
  );

  return (
    <div
      className="flex min-w-0 flex-col gap-3"
      onKeyDown={(event) => {
        // Search is live. Enter must not submit the enclosing season form.
        if (event.key === "Enter" && event.target instanceof HTMLInputElement && event.target.type === "search") {
          event.preventDefault();
        }
      }}
    >
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h3 className="font-display text-lg uppercase tracking-wider">{s.heading}</h3>
        <Switch checked={iee.enabled} onChange={(v) => setIee({ enabled: v })} label={s.enable} />
      </div>

      {!iee.enabled ? (
        <p className="border border-line bg-background p-3 text-sm text-dim">{s.masterOff}</p>
      ) : (
        <>
          <p className="text-sm leading-relaxed text-zinc-300">{s.hint}</p>
          <div className="flex flex-wrap items-center gap-x-4 gap-y-2" role="status">
            <span className="font-display text-sm uppercase tracking-wider text-amber">{s.selection}</span>
            <span className="text-sm">
              {format(s.selectionCounts, {
                items: String(enabledItems),
                effects: String(enabled.length - enabledItems),
                grants: String(grants),
              })}
            </span>
          </div>
          <Fold label={s.presets.heading} icon={<Squares2X2Icon className="size-4" aria-hidden />}>
            <Presets onApply={applyPreset} />
          </Fold>
          <Fold label={s.rules} icon={<AdjustmentsHorizontalIcon className="size-4" aria-hidden />}>
            <SeasonRules iee={iee} setIee={setIee} tags={tags} />
          </Fold>

          <IeeFilterBar
            query={query}
            onQuery={setQuery}
            groups={filterGroups}
            shown={visibleRows.length}
            total={rows.length}
            onReset={() => {
              setQuery("");
              setArmed("all");
              setKind("all");
              setPack("all");
            }}
          />

          <div className="-mt-3 flex flex-wrap items-center gap-3">
            <button
              type="button"
              className="hud-btn hud-btn-primary inline-flex items-center gap-2 text-sm"
              disabled={additions.length === 0}
              onClick={() => bulk(additions, true)}
            >
              <PlusIcon className="size-4" aria-hidden />
              {format(filtered ? s.addMatches : s.addLibrary, { count: String(additions.length) })}
            </button>
            <p className="min-w-0 flex-1 basis-52 text-sm text-dim">{s.addHint}</p>
          </div>

          <div className="grid items-start gap-3 lg:grid-cols-2">
            {(["positive", "negative"] as const).map((polarity) => {
              const matches = visibleRows.filter((r) => r.polarity === polarity);
              return (
                <PoolSection
                  key={polarity}
                  polarity={polarity}
                  rows={matches}
                  allRows={rows.filter((r) => r.polarity === polarity)}
                  filtered={filtered}
                  listKey={JSON.stringify([query, kind, armed, pack])}
                  iee={iee}
                  showPacks={packs.length > 1}
                  nameOf={nameOf}
                  onToggle={setOn}
                  onPin={(entryId, revisionId) => onRowsChange(pinRevision(catalogRows, index, entryId, revisionId))}
                  onAskPin={(entryId, revisionId) => setSwitching({ entryId, revisionId })}
                  onTune={(entryId, patch) => onRowsChange(tuneEntry(catalogRows, entryId, patch))}
                  advanced={advanced}
                  setAdvanced={setAdvanced}
                  onBulk={(on) => bulk(matches, on)}
                  table={table(polarity)}
                  onSimulate={() => runSimulation(polarity)}
                />
              );
            })}
          </div>

          <EventPool
            events={events}
            config={cfg}
            setIee={setIee}
            chaptersLocked={chaptersLocked}
          />
        </>
      )}

      <SwitchRevisionModal
        request={switching}
        rows={rows}
        onCancel={() => setSwitching(null)}
        onConfirm={(entryId, revisionId) => {
          onRowsChange(pinRevision(catalogRows, index, entryId, revisionId));
          setSwitching(null);
        }}
      />
    </div>
  );
}

function Fold({ label, icon, children }: { label: string; icon: ReactNode; children: ReactNode }) {
  return (
    <details className="group/fold min-w-0 border border-line bg-background">
      <summary className="flex cursor-pointer list-none items-center gap-2 p-3 font-display text-sm uppercase tracking-wider text-amber hover:bg-raised">
        {icon}
        {label}
        <ChevronDownIcon className="ml-auto size-4 shrink-0 transition-transform group-open/fold:rotate-180" aria-hidden />
      </summary>
      <div className="border-t border-line p-3">{children}</div>
    </details>
  );
}

function SeasonRules({
  iee,
  setIee,
  tags,
}: {
  iee: IeeConfig;
  setIee: (patch: Partial<IeeConfig>) => void;
  tags: readonly string[];
}) {
  const { t } = useI18n();
  const s = t.iee.stage;
  return (
    <div className="flex flex-col gap-4">
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label={s.inventorySize} hint={s.inventorySizeHint}>
          <Input
            type="number"
            min={0}
            max={100}
            value={iee.inventorySize}
            onChange={(e) => setIee({ inventorySize: Number(e.target.value) || 0 })}
          />
        </Field>
        <Field label={s.nothingWeight} hint={s.nothingWeightHint}>
          <Input
            type="number"
            min={0}
            max={10000}
            value={iee.nothingWeight}
            onChange={(e) => setIee({ nothingWeight: Number(e.target.value) || 0 })}
          />
        </Field>
      </div>

      <div className="flex flex-col gap-3">
        <Switch
          checked={iee.allowTargetingOthers}
          onChange={(v) => setIee({ allowTargetingOthers: v })}
          label={s.allowTargeting}
          description={s.allowTargetingHint}
          variant={iee.allowTargetingOthers ? "danger" : "default"}
        />
        {iee.allowTargetingOthers && (
          <Field label={s.pvpProtection} hint={s.pvpProtectionHint} className="max-w-xs">
            <Input
              type="number"
              min={0}
              max={100}
              value={iee.pvpProtectionMoves}
              onChange={(e) => setIee({ pvpProtectionMoves: Number(e.target.value) || 0 })}
            />
          </Field>
        )}
        <Switch
          checked={iee.revealDropsInFeed}
          onChange={(v) => setIee({ revealDropsInFeed: v })}
          label={s.revealDrops}
          description={s.revealDropsHint}
        />
        <Switch
          checked={iee.catchUp.enabled}
          onChange={(v) => setIee({ catchUp: { ...iee.catchUp, enabled: v } })}
          label={s.catchUp}
          description={s.catchUpHint}
          variant="military"
        />
        {iee.catchUp.enabled && (
          <Field label={s.catchUpMax} className="max-w-xs">
            <Range
              min={1}
              max={5}
              step={0.1}
              value={iee.catchUp.maxMultiplier}
              onChange={(e) =>
                setIee({ catchUp: { ...iee.catchUp, maxMultiplier: Number(e.target.value) } })
              }
            />
            <span className="ammo-counter text-xs text-amber">
              ×{iee.catchUp.maxMultiplier.toFixed(1)}
            </span>
          </Field>
        )}
      </div>

      <Limits iee={iee} setIee={setIee} tags={tags} />
    </div>
  );
}

/**
 * The explicit switch to another revision (spec §4.2): what changes, then
 * the choice. The season keeps the old revision until the admin confirms.
 */
function SwitchRevisionModal({
  request,
  rows,
  onCancel,
  onConfirm,
}: {
  request: { entryId: string; revisionId: string } | null;
  rows: readonly StageRow[];
  onCancel: () => void;
  onConfirm: (entryId: string, revisionId: string) => void;
}) {
  const { t } = useI18n();
  const d = t.iee.stage.diff;
  const row = request ? rows.find((r) => r.option.entryId === request.entryId) : undefined;
  const target = row?.option.revisions.find((r) => r.revisionId === request?.revisionId);
  const diff = row && target ? revisionDiff(row.revision, target) : null;
  return (
    <Modal open={request !== null && row !== undefined && target !== undefined} onClose={onCancel} panelClassName="max-w-2xl">
      {row && target && (
        <>
          <h3 className="font-display text-lg uppercase tracking-widest">
            {format(d.confirmTitle, { name: row.name, number: String(target.number) })}
          </h3>
          <div className="hazard-tape mt-3 opacity-60" aria-hidden />
          <p className="mt-3 font-display text-[11px] uppercase tracking-widest text-amber">{d.title}</p>
          <div className="mt-2">{diff ? <RevisionDiffView diff={diff} /> : null}</div>
          <p className="mt-3 text-xs leading-relaxed text-zinc-500">{d.keepNote}</p>
          <div className="mt-4 flex justify-end gap-2">
            <button type="button" className="hud-btn text-xs" onClick={onCancel}>
              {format(d.cancel, { number: String(row.revision.number) })}
            </button>
            <button
              type="button"
              className="hud-btn hud-btn-primary text-xs"
              onClick={() => onConfirm(row.option.entryId, target.revisionId)}
            >
              {d.confirm}
            </button>
          </div>
        </>
      )}
    </Modal>
  );
}

function Presets({ onApply }: { onApply: (p: "off" | "light" | "standard" | "chaos") => void }) {
  const { t } = useI18n();
  const p = t.iee.stage.presets;
  const cards: Array<{ id: "off" | "light" | "standard" | "chaos"; label: string; hint: string }> = [
    { id: "off", label: p.off, hint: p.offHint },
    { id: "light", label: p.light, hint: p.lightHint },
    { id: "standard", label: p.standard, hint: p.standardHint },
    { id: "chaos", label: p.chaos, hint: p.chaosHint },
  ];
  return (
    <div>
      <p className="mb-2 text-sm text-dim">{p.hint}</p>
      <div className="grid gap-2 sm:grid-cols-4">
        {cards.map((c) => (
          <button
            key={c.id}
            type="button"
            onClick={() => onApply(c.id)}
            className="hud-lift border border-[#3d3d34] bg-[#1a1a1a] p-3 text-left transition hover:border-amber/50 [clip-path:polygon(6px_0,100%_0,100%_calc(100%-6px),calc(100%-6px)_100%,0_100%,0_6px)]"
          >
            <span className="block font-display text-sm uppercase tracking-wider text-amber">
              {c.label}
            </span>
            <span className="mt-1 block text-xs leading-relaxed text-zinc-400">{c.hint}</span>
          </button>
        ))}
      </div>
    </div>
  );
}

/** Season-wide limits (spec §4.5). Empty means no limit. */
function Limits({
  iee,
  setIee,
  tags,
}: {
  iee: IeeConfig;
  setIee: (patch: Partial<IeeConfig>) => void;
  tags: readonly string[];
}) {
  const { t } = useI18n();
  const l = t.iee.stage.limits;
  const toggleTag = (tag: string) =>
    setIee({
      disabledTags: iee.disabledTags.includes(tag)
        ? iee.disabledTags.filter((x) => x !== tag)
        : [...iee.disabledTags, tag].sort(),
    });
  const setTagLimit = (tag: string, value: string) => {
    const next = { ...iee.tagLimits };
    const n = nullableNumber(value);
    if (n === null) delete next[tag];
    else next[tag] = n;
    setIee({ tagLimits: next });
  };

  return (
    <div className="hud-card p-4">
      <h4 className="font-display text-sm uppercase tracking-widest text-amber">{l.heading}</h4>
      <p className="mt-1 mb-3 text-xs text-dim">{l.hint}</p>
      <div className="grid gap-3 sm:grid-cols-3">
        <Field label={l.maxActiveEffects} hint={l.maxActiveEffectsHint}>
          <Input
            type="number"
            min={0}
            max={100}
            value={iee.maxActiveEffectsPerPlayer ?? ""}
            onChange={(e) => setIee({ maxActiveEffectsPerPlayer: nullableNumber(e.target.value) })}
          />
        </Field>
        <Field label={l.powerCeiling} hint={l.powerCeilingHint}>
          <Input
            type="number"
            min={0}
            max={1000}
            value={iee.powerCeiling ?? ""}
            onChange={(e) => setIee({ powerCeiling: nullableNumber(e.target.value) })}
          />
        </Field>
        <Field label={l.boardObjects} hint={l.boardObjectsHint}>
          <Input
            type="number"
            min={0}
            max={20}
            value={iee.boardObjectsPerPlayer}
            onChange={(e) => setIee({ boardObjectsPerPlayer: Number(e.target.value) || 0 })}
          />
        </Field>
      </div>
      {tags.length > 0 && (
        <div className="mt-4 grid gap-3 sm:grid-cols-2">
          <div>
            <p className="font-display text-[11px] uppercase tracking-widest text-zinc-400">{l.disabledTags}</p>
            <p className="mb-2 text-xs text-dim">{l.disabledTagsHint}</p>
            <div className="flex flex-wrap gap-1.5">
              {tags.map((tag) => (
                <Chip key={tag} active={iee.disabledTags.includes(tag)} onClick={() => toggleTag(tag)}>
                  {tag}
                </Chip>
              ))}
            </div>
          </div>
          <div>
            <p className="font-display text-[11px] uppercase tracking-widest text-zinc-400">{l.tagLimits}</p>
            <p className="mb-2 text-xs text-dim">{l.tagLimitsHint}</p>
            <div className="grid grid-cols-2 gap-2">
              {tags.map((tag) => (
                <label key={tag} className="flex items-center gap-2 font-mono text-[11px] text-zinc-300">
                  <span className="w-20 truncate">{tag}</span>
                  <Input
                    type="number"
                    min={0}
                    max={100}
                    aria-label={format(l.tagLimitLabel, { tag })}
                    value={iee.tagLimits[tag] ?? ""}
                    onChange={(e) => setTagLimit(tag, e.target.value)}
                  />
                </label>
              ))}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

function PoolSection({
  polarity,
  rows,
  allRows,
  filtered,
  listKey,
  iee,
  showPacks,
  nameOf,
  onToggle,
  onPin,
  onAskPin,
  onTune,
  advanced,
  setAdvanced,
  onBulk,
  table,
  onSimulate,
}: {
  polarity: Polarity;
  /** Rows left after the stage filter. */
  rows: StageRow[];
  /** Counts and odds always describe the entire pool, including hidden rows. */
  allRows: StageRow[];
  filtered: boolean;
  listKey: string;
  iee: IeeConfig;
  showPacks: boolean;
  nameOf: (entryId: string) => string;
  onToggle: (entryId: string, on: boolean) => void;
  onPin: (entryId: string, revisionId: string) => void;
  /** Asks before switching to another revision — the select's way. */
  onAskPin: (entryId: string, revisionId: string) => void;
  onTune: (entryId: string, patch: Partial<Omit<SeasonCatalogEntry, "entryId" | "revisionId">>) => void;
  advanced: string | null;
  setAdvanced: (key: string | null) => void;
  onBulk: (on: boolean) => void;
  table: ReturnType<typeof dropTable>;
  onSimulate: () => ReturnType<typeof simulateSpins>;
}) {
  const { t, locale } = useI18n();
  const s = t.iee.stage;
  const label = polarity === "positive" ? s.positivePool : s.negativePool;
  const enabledCount = allRows.filter((r) => r.row?.enabled).length;
  const canEnable = rows.filter((r) => r.option.available && !r.row?.enabled).length;
  const canDisable = rows.filter((r) => r.row?.enabled).length;

  return (
    <section className="hud-card min-w-0 p-3" aria-label={label}>
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
        <h4 className="flex items-center gap-2 font-display text-sm uppercase tracking-widest">
          <span className={`size-2 ${polarity === "positive" ? "bg-military" : "bg-danger"}`} aria-hidden />
          {label}
          <span className="ammo-counter text-amber">{enabledCount}/{allRows.length}</span>
        </h4>
        <div className="flex flex-wrap gap-1.5">
          <button type="button" disabled={!canEnable} onClick={() => onBulk(true)} className="hud-btn !px-2 !py-1 text-xs">
            {filtered ? format(s.enableMatches, { count: String(canEnable) }) : s.enableAll}
          </button>
          <button type="button" disabled={!canDisable} onClick={() => onBulk(false)} className="hud-btn !px-2 !py-1 text-xs">
            {filtered ? format(s.disableMatches, { count: String(canDisable) }) : s.disableAll}
          </button>
        </div>
      </div>

      <div key={listKey} className="grid max-h-[min(60vh,32rem)] grid-cols-1 gap-1.5 overflow-y-auto pr-1">
        {rows.map((item) => {
          const { option, row, view, revision, latest } = item;
          const on = Boolean(row?.enabled);
          const isOpen = advanced === option.entryId;
          const outdated = row !== null && row.revisionId !== option.latestRevisionId;
          const overPower =
            iee.powerCeiling !== null && revision.power !== null && revision.power > iee.powerCeiling;
          const rarity = row?.rarity ?? view.rarity;
          return (
            <div
              key={option.entryId}
              className={`min-w-0 border bg-background p-2.5 [overflow-wrap:anywhere] [clip-path:polygon(4px_0,100%_0,100%_calc(100%-4px),calc(100%-4px)_100%,0_100%,0_4px)] ${on ? "border-amber/40" : "border-line"}`}
            >
              <div className="flex flex-wrap items-center gap-2">
                <IeeIcon
                  glyph={view.glyph}
                  entryKey={option.key}
                  kind={option.kind}
                  art={view.art}
                  className={`size-4 shrink-0 ${on ? "text-amber" : "text-dim"}`}
                />
                <Switch
                  size="sm"
                  checked={on}
                  onChange={(v) => onToggle(option.entryId, v)}
                  label={item.name}
                  disabled={!option.available && !row}
                />
                <Badge variant={option.kind === "item" ? "emerald" : "violet"}>
                  {option.kind === "item" ? t.iee.admin.tabs.items : t.iee.admin.tabs.effects}
                </Badge>
                {showPacks && <Badge variant="dim" className="whitespace-normal">{option.pack.name[locale]}</Badge>}
                {row && option.revisions.length > 1 && (
                  <Badge variant="neutral" className="font-mono">
                    {format(s.revisionNumber, { number: String(revision.number) })}
                  </Badge>
                )}
                {overPower && (
                  <Badge variant="danger" className="whitespace-normal" title={format(s.overPower, { power: revision.power!.toFixed(1), ceiling: String(iee.powerCeiling) })}>
                    <ExclamationTriangleIcon className="mr-1 size-3" aria-hidden />
                    {format(s.overPower, { power: revision.power!.toFixed(1), ceiling: String(iee.powerCeiling) })}
                  </Badge>
                )}
                {on && (
                  <button
                    type="button"
                    onClick={() => setAdvanced(isOpen ? null : option.entryId)}
                    aria-expanded={isOpen}
                    title={item.name}
                    className="hud-btn ml-auto inline-flex items-center gap-1 !px-2 !py-1 text-xs"
                  >
                    {s.advanced}
                    <ChevronDownIcon
                      className={`size-3 transition-transform ${isOpen ? "rotate-180" : ""}`}
                      aria-hidden
                    />
                  </button>
                )}
              </div>
              <EntryDescription tone="dense">{item.description}</EntryDescription>
              {row && !row.enabled && item.requiredBy.length > 0 && (
                <p className="mt-1 inline-flex items-center gap-1 text-sm text-dim">
                  <LinkIcon className="size-3.5 shrink-0" aria-hidden />
                  {format(s.dependencyOf, { names: item.requiredBy.map(nameOf).join(", ") })}
                </p>
              )}
              {row && !row.enabled && item.requiredBy.length === 0 && (
                <p className="mt-1 text-sm text-dim">{s.grantedOnly}</p>
              )}
              {!option.available && row && <p className="mt-1 font-mono text-[11px] text-dim">{s.unavailable}</p>}
              {outdated && latest.view && (
                <div className="mt-2 border-l-2 border-amber/40 pl-2">
                  <p className="mb-1 font-mono text-[11px] uppercase tracking-widest text-amber">
                    {format(s.newerRevision, { number: String(latest.number) })} · {s.diff.title}
                  </p>
                  {(() => {
                    const diff = revisionDiff(revision, latest);
                    return diff ? (
                      <RevisionDiffView diff={diff} />
                    ) : (
                      <EntryDescription tone="dense">{latest.view.ruleText[locale]}</EntryDescription>
                    );
                  })()}
                  <button
                    type="button"
                    onClick={() => onPin(option.entryId, latest.revisionId)}
                    className="hud-btn mt-1 inline-flex items-center gap-1 !px-2 !py-1 text-[11px]"
                  >
                    <ArrowPathIcon className="size-3" aria-hidden />
                    {s.useLatest}
                  </button>
                </div>
              )}

              {row && on && isOpen && (
                <div className="mt-3 grid gap-3 border-t border-line pt-3 sm:grid-cols-2">
                  <div className="col-span-full flex flex-wrap items-center gap-1">
                    <span className="mr-2 font-display text-[11px] uppercase tracking-widest text-dim">{s.rarity}</span>
                    {RARITIES.map((r) => (
                      <Chip
                        key={r}
                        active={rarity === r}
                        onClick={() =>
                          onTune(option.entryId, { rarity: r === view.rarity ? null : r, weight: RARITY_WEIGHT[r] })
                        }
                      >
                        {t.iee.rarity[r]}
                      </Chip>
                    ))}
                  </div>
                  {option.revisions.length > 1 && (
                    <Field label={s.revision} hint={s.revisionHint}>
                      <Select
                        value={row.revisionId}
                        onChange={(e) => onAskPin(option.entryId, e.target.value)}
                      >
                        {option.revisions.map((r) => (
                          <option key={r.revisionId} value={r.revisionId} disabled={!r.view}>
                            {format(r.revisionId === option.latestRevisionId ? s.revisionLatest : s.revisionNumber, {
                              number: String(r.number),
                            })}
                          </option>
                        ))}
                      </Select>
                    </Field>
                  )}
                  <Field label={s.pool} hint={s.poolHint}>
                    <Select
                      value={row.pool}
                      onChange={(e) => onTune(option.entryId, { pool: e.target.value as SeasonCatalogEntry["pool"] })}
                    >
                      <option value="bonus">{s.positivePool}</option>
                      <option value="penalty">{s.negativePool}</option>
                    </Select>
                  </Field>
                  <Field label={s.weight} hint={s.weightHint}>
                    <Input
                      type="number"
                      min={0}
                      max={10000}
                      value={row.weight}
                      onChange={(e) => onTune(option.entryId, { weight: Number(e.target.value) || 0 })}
                    />
                  </Field>
                  <Field label={s.maxPerSeason} hint={s.maxPerSeasonHint}>
                    <Input
                      type="number"
                      min={0}
                      value={row.maxPerSeason ?? ""}
                      onChange={(e) => onTune(option.entryId, { maxPerSeason: nullableNumber(e.target.value) })}
                    />
                  </Field>
                  <Field label={s.maxPerPlayer} hint={s.maxPerPlayerHint}>
                    <Input
                      type="number"
                      min={0}
                      value={row.maxPerPlayer ?? ""}
                      onChange={(e) => onTune(option.entryId, { maxPerPlayer: nullableNumber(e.target.value) })}
                    />
                  </Field>
                  <Field label={s.cooldownRolls} hint={s.cooldownRollsHint}>
                    <Input
                      type="number"
                      min={0}
                      value={row.cooldownRolls}
                      onChange={(e) => onTune(option.entryId, { cooldownRolls: Number(e.target.value) || 0 })}
                    />
                  </Field>
                  <Field label={s.minPosition} hint={s.minPositionHint}>
                    <Input
                      type="number"
                      min={0}
                      value={row.minPosition}
                      onChange={(e) => onTune(option.entryId, { minPosition: Number(e.target.value) || 0 })}
                    />
                  </Field>
                  <Field label={s.unlockAfterMove} hint={s.unlockAfterMoveHint}>
                    <Input
                      type="number"
                      min={0}
                      value={row.unlockAfterMove}
                      onChange={(e) => onTune(option.entryId, { unlockAfterMove: Number(e.target.value) || 0 })}
                    />
                  </Field>
                </div>
              )}
            </div>
          );
        })}
        {rows.length === 0 && (
          <p className="text-sm text-dim">{filtered ? t.iee.admin.filters.empty : s.poolEmpty}</p>
        )}
      </div>

      <div className="mt-3">
        <Fold label={s.preview} icon={<ChartBarIcon className="size-4" aria-hidden />}>
          <DropTable
            key={JSON.stringify(table)}
            label={polarity === "positive" ? s.previewPositive : s.previewNegative}
            table={table}
            onSimulate={onSimulate}
            rows={allRows}
          />
        </Fold>
      </div>
    </section>
  );
}

function DropTable({
  label,
  table,
  onSimulate,
  rows,
}: {
  label: string;
  table: ReturnType<typeof dropTable>;
  onSimulate: () => ReturnType<typeof simulateSpins>;
  rows: StageRow[];
}) {
  const { t, locale } = useI18n();
  const s = t.iee.stage;
  const [sim, setSim] = useState<ReturnType<typeof simulateSpins> | null>(null);
  const total = table.reduce((acc, x) => acc + x.weight, 0);
  if (total <= 0) return <p className="text-sm text-dim">{s.fallbackSlice}</p>;
  const percent = new Intl.NumberFormat(locale, { style: "percent", minimumFractionDigits: 1, maximumFractionDigits: 1 });
  // The odds table used to label its rows with catalog keys ("heavy_boots")
  // while the switches above it showed the same entries by name, so nothing
  // connected the two lists an admin was tuning against each other.
  const byKey = new Map(rows.map((r) => [r.option.key, r]));

  return (
    <div className="grid min-w-0 gap-3">
      <p className="text-sm leading-snug text-zinc-300">
        {format(s.previewHint, { position: PREVIEW_PLAYER.position, moves: PREVIEW_PLAYER.moveCount })}
      </p>
      <p className="text-sm leading-snug text-dim">{s.simulationHint}</p>
      <button type="button" onClick={() => setSim(onSimulate())} className="hud-btn inline-flex min-h-10 items-center justify-center gap-2 justify-self-start !px-3 text-xs">
        <ArrowPathIcon className="size-4 shrink-0" aria-hidden />
        {format(s.simulate, { count: SIMULATION_DRAWS })}
      </button>
      {sim && <SimulatedLine table={table} sim={sim} />}
      <table className="w-full table-fixed text-sm" aria-label={label}>
        <thead>
          <tr className="border-b border-line text-zinc-300">
            <th scope="col" className="pb-1 text-left font-medium">{s.outcome}</th>
            <th scope="col" className="w-16 pb-1 text-right font-medium">{s.chance}</th>
            {sim && <th scope="col" className="w-20 pb-1 text-right font-medium">{s.observed}</th>}
          </tr>
        </thead>
        <tbody>
          {table.map((slice) => {
            const row = slice.key ? byKey.get(slice.key) : undefined;
            const count = sim?.counts[sliceKey(slice)] ?? 0;
            return (
              <tr key={sliceKey(slice)} className="border-b border-line/50 last:border-0">
                <th scope="row" className="py-1.5 text-left font-normal text-zinc-300">
                  <span className="flex items-center gap-1.5" title={slice.key ?? undefined}>
                    {row && (
                      <IeeIcon
                        glyph={row.view.glyph}
                        entryKey={row.option.key}
                        kind={row.option.kind}
                        art={row.view.art}
                        className="size-3.5 shrink-0 text-dim"
                      />
                    )}
                    <span className="min-w-0 [overflow-wrap:anywhere]">{row?.name ?? slice.key ?? s.nothingSlice}</span>
                  </span>
                  <span className="mt-1 block h-1 bg-raised" aria-hidden>
                    <span className="block h-full bg-amber" style={{ width: `${slice.share * 100}%` }} />
                  </span>
                </th>
                <td className="ammo-counter text-right text-amber">{percent.format(slice.share)}</td>
                {sim && (
                  <td className="text-right">
                    <span className="ammo-counter">{percent.format(count / sim.total)}</span>
                    <span className="block text-xs text-dim">{format(s.observedCount, { count, total: sim.total })}</span>
                  </td>
                )}
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}

/** Summarize the difference between the trial frequencies and calculated odds. */
function SimulatedLine({ table, sim }: { table: ReturnType<typeof dropTable>; sim: { counts: Record<string, number>; total: number } }) {
  const { t, locale } = useI18n();
  const s = t.iee.stage;
  const gaps = spinGaps(table, sim);
  const gap = (gaps.worst * 100).toLocaleString(locale, { minimumFractionDigits: 1, maximumFractionDigits: 1 });
  return (
    <p role="status" className="text-sm text-zinc-300">
      {format(s.simulated, { count: String(sim.total) })} ·{" "}
      <span className={gaps.within ? "text-military" : "text-red-400"}>
        {format(gaps.within ? s.simulatedWithin : s.simulatedOff, { gap })}
      </span>
    </p>
  );
}

function TrackBadge({ track }: { track: ChallengeTrack }) {
  const { t } = useI18n();
  return (
    <Badge variant={track === "discovery" ? "sky" : track === "mastery" ? "amber" : "emerald"}>
      {t.iee.challengeTracks[track]}
    </Badge>
  );
}

function ChapterPreview({ chapters }: { chapters: readonly RouteChapter[] }) {
  const { t } = useI18n();
  const label = t.iee.stage.events.chapterTracks;
  return (
    <figure className="min-w-0">
      <figcaption className="mb-1.5 font-display text-sm uppercase tracking-wide text-zinc-300">{label}</figcaption>
      <ol aria-label={label} className="flex flex-wrap gap-2">
        {chapters.map(({ position, theme, slot, track }) => {
          const landscape = landscapes[theme][slot];
          return (
            <li key={position} className="flex min-w-0 flex-[1_1_13rem] flex-wrap items-center gap-x-2 gap-y-1.5 border border-dim/25 bg-black/20 p-2 text-sm">
              <span className="font-mono text-zinc-300">#{position}</span>
              <span className="mr-auto flex min-w-0 items-center gap-1">
                <BiomeIcon landscape={landscape} className="size-5 shrink-0" />
                <span className="[overflow-wrap:anywhere]">{t.board.adventure.landscapes[landscape]}</span>
              </span>
              <TrackBadge track={track} />
            </li>
          );
        })}
      </ol>
    </figure>
  );
}

function ExpeditionSettings({ config, events, locked, onChange }: {
  config: SeasonConfig;
  events: EventOption[];
  locked: boolean;
  onChange: (value: IeeConfig["expedition"]) => void;
}) {
  const { t } = useI18n();
  const s = t.iee.stage.events.expedition;
  const { expedition, events: pool } = config.iee;
  const positions = expeditionPositions(config.board);
  const taken = new Set([...pool, ...expeditionKeys(config)]);
  const hasFree = events.some(({ key }) => !taken.has(key));
  // Allow backspace when editing a number without committing an empty or zero goal.
  const [emptyTarget, setEmptyTarget] = useState(false);
  const choose = (kind: ExpeditionKind, key: string) => {
    const next = { target: 2, ...expedition };
    if (key) next[kind] = key;
    else delete next[kind];
    onChange(next.bridge || next.observatory ? next : undefined);
  };

  return (
    <fieldset className="min-w-0 space-y-3 border border-dim/25 p-3">
      <legend className="px-1 font-display text-sm uppercase tracking-wide text-amber">{s.heading}</legend>
      <p className="text-sm leading-snug text-zinc-300">{positions ? s.unlock : s.board}</p>
      {locked ? <p className="text-sm text-zinc-300">{s.locked}</p> : positions && events.length > 0 && (
        <p className="text-sm leading-snug text-zinc-300">{s.templates}</p>
      )}
      <div className="grid gap-3 sm:grid-cols-2">
        {EXPEDITION_KINDS.map((kind) => {
          const current = expedition?.[kind];
          const retired = current && !events.some(({ key }) => key === current);
          const label = positions ? format(s.at, { name: s[kind], position: positions[kind] }) : s[kind];
          return (
            <Field key={kind} label={label} className="min-w-0">
              <Select value={current ?? ""} aria-label={s[kind]}
                disabled={locked || (!current && (!positions || !hasFree))}
                onChange={(e) => choose(kind, e.target.value)}>
                <option value="">{s.none}</option>
                {retired && <option disabled value={current}>{format(s.retired, { key: current })}</option>}
                {events.filter(({ key }) => key === current || (positions && !taken.has(key))).map(({ key, title }) => (
                  <option key={key} value={key}>{title}</option>
                ))}
              </Select>
              {retired && <span className="text-sm leading-snug text-amber">{s.restore}</span>}
            </Field>
          );
        })}
      </div>
      {expedition && (
        <div className="flex flex-wrap items-end gap-3">
          <Field label={s.target} className="min-w-0 max-w-xs">
            <Input type="number" aria-label={s.target} min={1} max={100} step={1}
              value={emptyTarget ? "" : expedition.target}
              disabled={locked || !positions}
              onBlur={() => setEmptyTarget(false)}
              onChange={(event) => {
                const value = event.currentTarget.valueAsNumber;
                setEmptyTarget(Number.isNaN(value));
                if (!Number.isNaN(value)) onChange({ ...expedition, target: Math.min(100, Math.max(1, Math.trunc(value))) });
              }} />
          </Field>
          <p className="min-w-0 flex-[1_1_18rem] text-sm leading-snug text-zinc-300">{s.goal}</p>
        </div>
      )}
    </fieldset>
  );
}

function EventPool({
  events,
  config,
  setIee,
  chaptersLocked,
}: {
  events: EventOption[];
  config: SeasonConfig;
  setIee: (patch: Partial<IeeConfig>) => void;
  chaptersLocked: boolean;
}) {
  const { t } = useI18n();
  const s = t.iee.stage.events;
  const { events: selected, challengeTracks, challengeOnFirstRoll, milestones, tacticalStops, lighthouse } = config.iee;
  const { firstRollEvent, routeChapters: byBiome = false } = config.iee;
  const canStop = tacticalStopsEnabled({ ...config, iee: { ...config.iee, tacticalStops: true } });
  const onChange = (next: string[]) => {
    const remaining = new Set(next);
    const tracks = Object.entries(challengeTracks ?? {}).filter(([key]) => remaining.has(key));
    setIee({
      events: next,
      challengeTracks: tracks.length ? Object.fromEntries(tracks) : undefined,
      // Removing an explicit opener must never silently start a random timed task.
      ...(firstRollEvent && !remaining.has(firstRollEvent) ? { firstRollEvent: undefined, challengeOnFirstRoll: false } : {}),
    });
  };
  const setTrack = (key: string, value: string) => {
    const next = { ...challengeTracks };
    const track = CHALLENGE_TRACKS.find((item) => item === value);
    if (track) next[key] = track;
    else delete next[key];
    setIee({ challengeTracks: Object.keys(next).length ? next : undefined });
  };
  const fixed = milestonePositions({ ...config, iee: { ...config.iee, milestones: true, routeChapters: false } });
  const chapters = milestones || byBiome
    ? routeChapters({ ...config, iee: { ...config.iee, milestones: true, routeChapters: true } }) : [];
  const firstChapter = byBiome ? chapters[0] : undefined;
  const positions = byBiome ? chapters.map(({ position }) => position) : fixed;
  const noEntrances = format(s.chaptersUnavailable, { step: t.admin.settings.tabs.board });
  const placementHint = !byBiome && fixed.length && !chapters.length ? noEntrances : s.chaptersHint;
  const active = new Map(events.map((event) => [event.key, event]));
  const reserved = expeditionKeys(config);
  const hasTeamEvent = expeditionLocations(config).some(({ key }) => active.has(key));
  const keys = [...new Set(selected)];
  const unavailable = keys.filter((key) => !active.has(key));
  const pool = keys.flatMap((key) => active.get(key) ?? []);
  const missingOpener = challengeOnFirstRoll && !!firstRollEvent && !pool.some(({ key }) => key === firstRollEvent);
  const pinned = challengeOnFirstRoll && !missingOpener && firstRollEvent;
  const required = (milestones ? positions.length : 0) + Number(challengeOnFirstRoll && !missingOpener);
  const checkpointPool = pinned ? pool.filter(({ key }) => key !== pinned) : pool;
  const example = pinned ? s.afterOpener : challengeOnFirstRoll && !firstRollEvent ? s.beforeRandomOpener : s.preview;
  const count = pool.length;
  return (
    <div className="hud-card p-4">
      <h4 className="font-display text-sm uppercase tracking-widest text-amber">{s.heading}</h4>
      <p className="mt-1 mb-3 text-xs text-dim">{s.hint}</p>
      {events.length === 0 ? (
        <p className="text-xs text-dim">{s.empty}</p>
      ) : (
        <>
          <div className="flex flex-wrap gap-1.5">
            {events.map((e) => (
              <Chip
                key={e.key}
                active={selected.includes(e.key)}
                disabled={reserved.includes(e.key) && !selected.includes(e.key)}
                onClick={() =>
                  onChange(
                    selected.includes(e.key)
                      ? selected.filter((k) => k !== e.key)
                      : [...selected, e.key],
                  )
                }
              >
                {e.title}
              </Chip>
            ))}
          </div>
          <p className="mt-2 font-mono text-[11px] text-dim">
            {format(s.selected, { count })}
          </p>
        </>
      )}
      {unavailable.length > 0 && (
        <div className="mt-2 flex flex-wrap gap-1.5">
          {unavailable.map((key) => (
            <Chip key={key} active onClick={() => onChange(selected.filter((item) => item !== key))}>
              {format(s.unavailable, { key })}
            </Chip>
          ))}
        </div>
      )}
      <div className="mt-3 grid gap-3 border-t border-dim/20 pt-3">
        <Switch
          checked={challengeOnFirstRoll}
          disabled={!challengeOnFirstRoll && count === 0}
          onChange={(enabled) => setIee({ challengeOnFirstRoll: enabled })}
          label={s.firstRoll}
          description={s.firstRollHint}
        />
        {challengeOnFirstRoll && (count > 0 || firstRollEvent) && (
          <Field label={s.opener} hint={s.openerHint} className="min-w-0">
            <Select aria-label={s.opener} value={firstRollEvent ?? ""}
              onChange={(e) => setIee({ firstRollEvent: e.target.value || undefined })}>
              <option value="">{s.randomOpener}</option>
              {missingOpener && firstRollEvent && (
                <option disabled value={firstRollEvent}>{format(s.unavailable, { key: firstRollEvent })}</option>
              )}
              {pool.map(({ key, title }) => <option key={key} value={key}>{title}</option>)}
            </Select>
          </Field>
        )}
        {missingOpener && <p className="text-sm text-amber">{t.admin.overview.readiness.missingOpener}</p>}
        <Switch
          checked={milestones}
          disabled={!milestones && (!count || !positions.length)}
          onChange={(enabled) => setIee({ milestones: enabled })}
          label={s.milestones}
          description={positions.length
            ? format(s.milestonesHint, { positions: positions.join(", ") })
            : fixed.length ? noEntrances : s.milestonesUnavailable}
        />
        {/* A route edit can leave a saved chapter setting without any entrances. Keep the opt-out reachable. */}
        {(milestones || (byBiome && !positions.length)) && (
          <div className="min-w-0 space-y-2 border-l-2 border-dim/30 pl-3">
            <Switch
              checked={byBiome}
              disabled={chaptersLocked || (!byBiome && !chapters.length)}
              onChange={(enabled) => setIee({ routeChapters: enabled })}
              label={s.chapters}
            />
            <p className="text-sm leading-snug text-zinc-300">
              {chaptersLocked ? s.chaptersLocked : placementHint}
            </p>
            {milestones && firstChapter && <ChapterPreview chapters={chapters} />}
          </div>
        )}
        {milestones && positions.length > 0 && count > 0 && (
          <fieldset className="min-w-0 space-y-3 border border-dim/25 p-3">
            <legend className="px-1 font-display text-sm uppercase tracking-wide text-amber">{s.tracks}</legend>
            <p className="text-sm leading-snug text-zinc-300">{byBiome ? s.chapterRule : s.trackRule}</p>
            <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
              {pool.map(({ key, title }, index) => {
                const current = challengeTrack(challengeTracks, key);
                const suggestion = suggestedChallengeTrack(key);
                return (
                  <div key={key} className="min-w-0 [overflow-wrap:anywhere]">
                    <Field label={format(s.trackLabel, { index: index + 1, title })}>
                      <Select aria-label={format(s.trackFor, { title })} value={current ?? ""}
                        onChange={(event) => setTrack(key, event.target.value)}>
                        <option value="">{s.noTrack}</option>
                        {CHALLENGE_TRACKS.map((track) => (
                          <option key={track} value={track}>{t.iee.challengeTracks[track]}</option>
                        ))}
                      </Select>
                    </Field>
                    {!current && suggestion && (
                      <button type="button" className="mt-1 min-h-9 text-left text-sm text-amber underline underline-offset-4"
                        onClick={() => setTrack(key, suggestion)}>
                        {format(t.iee.admin.events.ideas.suggest, { track: t.iee.challengeTracks[suggestion] })}
                      </button>
                    )}
                  </div>
                );
              })}
            </div>
            <section aria-label={example} className="border-t border-dim/20 pt-3">
              {firstChapter && (
                <h5 className="font-display text-sm uppercase tracking-wide text-amber">
                  {format(s.chapterExample, {
                    position: firstChapter.position,
                    biome: t.board.adventure.landscapes[landscapes[firstChapter.theme][firstChapter.slot]],
                  })}
                </h5>
              )}
              <p className="mb-2 text-sm text-zinc-300">{example}</p>
              {!checkpointPool.length && <p className="text-sm text-amber">{s.noOptionsLeft}</p>}
              <ol className="grid gap-2 sm:grid-cols-2">
                {milestonePair(checkpointPool, challengeTracks, firstChapter?.track).map(({ key, title }) => {
                  const track = challengeTrack(challengeTracks, key);
                  return (
                    <li key={key} className="flex min-w-0 flex-wrap items-center gap-2 border border-dim/25 bg-black/20 p-2 text-sm [overflow-wrap:anywhere]">
                      {track && <TrackBadge track={track} />}
                      <span>{title}</span>
                    </li>
                  );
                })}
              </ol>
            </section>
          </fieldset>
        )}
        <ExpeditionSettings config={config} events={events} locked={chaptersLocked}
          onChange={(expedition) => setIee({ expedition })} />
        <Switch
          checked={tacticalStops}
          disabled={!tacticalStops && ((!count && !hasTeamEvent) || !canStop)}
          onChange={(enabled) => setIee({ tacticalStops: enabled })}
          label={t.iee.stops.title}
          description={canStop ? t.iee.stops.rule : t.iee.stops.linear}
        />
        <Switch
          checked={lighthouse}
          disabled={!lighthouse && !count && !hasTeamEvent}
          onChange={(enabled) => setIee({ lighthouse: enabled })}
          label={t.iee.stops.lighthouse}
          description={t.iee.stops.lighthouseRule}
        />
        {(required > count || (!count && !hasTeamEvent && (lighthouse || tacticalStops))) && (
          <p className="text-sm text-amber">
            {count === 0
              ? t.admin.overview.readiness.noActiveEvents
              : format(t.admin.overview.readiness.smallMilestonePool, { available: count, required })}
          </p>
        )}
      </div>
    </div>
  );
}

export { RARITY_TIER };
