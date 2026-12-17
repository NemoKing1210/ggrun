// @vitest-environment jsdom
import { useState } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";

import { I18nProvider } from "@/lib/i18n/client";
import { getDictionary } from "@/lib/i18n/dictionaries";
import { format } from "@/lib/i18n/format";
import { routeFromTemplate } from "@/lib/engine/board/route";
import { CORE_DOCS, CORE_ENTRY_IDS } from "@/lib/engine/iee/core-docs";
import {
  DEFAULT_SEASON_CONFIG,
  HANDOUT_TAG,
  matchesCatalogFilter,
  RARITY_WEIGHT,
  type SeasonCatalogEntry,
  type SeasonConfig,
} from "@/lib/engine";
import { coreLibrary, withNewRevision } from "@/lib/modules/iee/catalog/fixtures.test-helpers";
import { libraryOptions, type LibraryOption } from "@/lib/modules/iee/catalog/views";

import { IeeStage, type EventOption } from "./IeeStage";

const t = getDictionary("en");
const s = t.iee.stage;
const f = t.iee.admin.filters;

/** What the season page hands the stage: the library, each revision compiled. */
const OPTIONS = libraryOptions(coreLibrary());

const viewOf = (o: LibraryOption) => o.revisions.find((r) => r.revisionId === o.latestRevisionId)!.view!;
// Items first, then effects, each by name — as the stage lists them.
const rows = [...OPTIONS]
  .map((o) => ({ o, v: viewOf(o) }))
  .sort((a, b) => (a.o.kind === b.o.kind ? a.v.name.en.localeCompare(b.v.name.en, "en") : a.o.kind === "item" ? -1 : 1))
  .map(({ o, v }) => ({ entryId: o.entryId, key: o.key, name: v.name.en, description: v.ruleText.en, polarity: v.polarity, rarity: v.rarity }));
const total = rows.length;
const nameOf = (key: string) => rows.find((r) => r.key === key)!.name;
const positiveIds = rows.filter((r) => r.polarity === "positive").map((r) => r.entryId);
const negativeIds = rows.filter((r) => r.polarity === "negative").map((r) => r.entryId);

/** «Магнит»'s pull and the throw of «Кости судьбы»: tagged `handout` (spec §6.6). */
/** What only an item hands out (spec §6.6): «Притяжение», «Бросок судьбы», «Поиск сокровищ» and wave C's six. */
const HANDOUTS: readonly string[] = CORE_DOCS.filter((d) => d.doc.tags.includes(HANDOUT_TAG)).map((d) => d.entryId);

const counter = (shown: number) => format(f.showing, { shown: String(shown), total: String(total) });

/** A `Field` wraps its input with the label and the hint: match the label's start. */
const fieldLabel = (label: string) => new RegExp(`^${label.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}`);

function makeCfg(iee: Partial<SeasonConfig["iee"]> = {}): SeasonConfig {
  const cfg = structuredClone(DEFAULT_SEASON_CONFIG);
  cfg.iee = { ...cfg.iee, ...iee };
  return cfg;
}

function renderStage(
  cfg: SeasonConfig,
  opts: { events?: EventOption[]; rows?: SeasonCatalogEntry[]; options?: readonly LibraryOption[]; chaptersLocked?: boolean } = {},
) {
  const onChange = vi.fn<(next: SeasonConfig) => void>();
  const onRowsChange = vi.fn<(next: SeasonCatalogEntry[]) => void>();
  function Harness() {
    const [state, setState] = useState<SeasonConfig>(cfg);
    const [catalog, setCatalog] = useState<SeasonCatalogEntry[]>(opts.rows ?? []);
    return (
      <I18nProvider locale="en" t={t}>
        <IeeStage
          cfg={state}
          chaptersLocked={opts.chaptersLocked}
          events={opts.events ?? []}
          catalog={{ options: opts.options ?? OPTIONS }}
          rows={catalog}
          onChange={(next) => {
            onChange(next);
            setState(next);
          }}
          onRowsChange={(next) => {
            onRowsChange(next);
            setCatalog(next);
          }}
        />
      </I18nProvider>
    );
  }
  render(<Harness />);

  const last = (): SeasonConfig => {
    const calls = onChange.mock.calls;
    if (calls.length === 0) throw new Error("IeeStage never called onChange");
    return calls[calls.length - 1]![0];
  };
  const lastRows = (): SeasonCatalogEntry[] => {
    const calls = onRowsChange.mock.calls;
    if (calls.length === 0) throw new Error("IeeStage never called onRowsChange");
    return calls[calls.length - 1]![0];
  };
  const rowOf = (key: keyof typeof CORE_ENTRY_IDS) => lastRows().find((r) => r.entryId === CORE_ENTRY_IDS[key]);
  return { onChange, onRowsChange, last, lastRows, rowOf };
}

describe("IeeStage", () => {
  afterEach(cleanup);

  it("keeps the pools hidden and explains itself while the master switch is off", () => {
    const { last } = renderStage(makeCfg());
    expect(screen.getByText(s.masterOff)).not.toBeNull();
    expect(screen.queryByText(s.presets.heading)).toBeNull();
    expect(screen.queryByText(s.positivePool)).toBeNull();

    fireEvent.click(screen.getByRole("switch", { name: s.enable }));

    expect(last().iee.enabled).toBe(true);
    expect(screen.queryByText(s.masterOff)).toBeNull();
    expect(screen.getByText(s.positivePool)).not.toBeNull();
    expect(screen.getByText(s.negativePool)).not.toBeNull();
    expect(screen.getByText(s.presets.heading)).not.toBeNull();
  });

  it("applies the presets as settings plus the whole library attached at one weight", () => {
    const { last, lastRows } = renderStage(makeCfg({ enabled: true }));
    fireEvent.click(screen.getByText(s.presets.heading));
    // A handout comes in with its item, switched off: it plays when handed out, never off a wheel.
    const dropping = (rs: SeasonCatalogEntry[]) => rs.filter((r) => !HANDOUTS.includes(r.entryId));

    fireEvent.click(screen.getByText(s.presets.light));
    expect(last().iee).toMatchObject({ enabled: true, allowTargetingOthers: false, pvpProtectionMoves: 3, nothingWeight: 200 });
    expect(lastRows()).toHaveLength(total);
    expect(dropping(lastRows()).every((r) => r.enabled && r.weight === RARITY_WEIGHT.rare)).toBe(true);
    expect(HANDOUTS).toHaveLength(9);
    expect(lastRows().filter((r) => HANDOUTS.includes(r.entryId)).map((r) => r.enabled)).toEqual(HANDOUTS.map(() => false));

    fireEvent.click(screen.getByText(s.presets.standard));
    expect(last().iee).toMatchObject({ allowTargetingOthers: true, nothingWeight: 50 });
    expect(dropping(lastRows()).every((r) => r.weight === RARITY_WEIGHT.common)).toBe(true);

    fireEvent.click(screen.getByText(s.presets.chaos));
    expect(last().iee).toMatchObject({ pvpProtectionMoves: 0, nothingWeight: 0, catchUp: { enabled: true, maxMultiplier: 2 } });

    const before = lastRows();
    fireEvent.click(screen.getByText(s.presets.off));
    expect(last().iee.enabled).toBe(false);
    // Turning the subsystem off is not a reset: the catalog stays.
    expect(lastRows()).toBe(before);
    expect(screen.getByText(s.masterOff)).not.toBeNull();
  });

  it("attaches an entry with what it hands out, and detaches both again", () => {
    const { rowOf, lastRows } = renderStage(makeCfg({ enabled: true }));

    fireEvent.click(screen.getByRole("switch", { name: nameOf("hex_scroll") }));
    expect(rowOf("hex_scroll")).toMatchObject({ enabled: true, weight: RARITY_WEIGHT.common, pool: "bonus" });
    // «Свиток порчи» hands out «Болото»: attached, but it does not drop.
    expect(rowOf("swamp")).toMatchObject({ enabled: false });
    expect(screen.getByText(format(s.dependencyOf, { names: nameOf("hex_scroll") }))).not.toBeNull();

    fireEvent.click(screen.getByRole("switch", { name: nameOf("hex_scroll") }));
    expect(lastRows()).toEqual([]);
  });

  it("keeps an entry something hands out attached, disabled, when it is switched off", () => {
    const { rowOf } = renderStage(makeCfg({ enabled: true }));
    fireEvent.click(screen.getByRole("switch", { name: nameOf("hex_scroll") }));
    fireEvent.click(screen.getByRole("switch", { name: nameOf("swamp") }));
    expect(rowOf("swamp")?.enabled).toBe(true);

    fireEvent.click(screen.getByRole("switch", { name: nameOf("swamp") }));
    expect(rowOf("swamp")).toMatchObject({ enabled: false });
    expect(rowOf("hex_scroll")?.enabled).toBe(true);
  });

  it("enables or disables every entry of one pool without touching the other", () => {
    const { lastRows } = renderStage(makeCfg({ enabled: true }));
    const enabled = () => new Set(lastRows().filter((r) => r.enabled).map((r) => r.entryId));

    // first button belongs to the bonus pool, second to the penalty one
    fireEvent.click(screen.getAllByRole("button", { name: s.enableAll })[0]!);
    for (const id of positiveIds) expect(enabled().has(id)).toBe(true);
    for (const id of negativeIds) expect(enabled().has(id)).toBe(false);

    fireEvent.click(screen.getAllByRole("button", { name: s.disableAll })[0]!);
    expect(enabled().size).toBe(0);
    expect(lastRows()).toEqual([]);

    fireEvent.click(screen.getAllByRole("button", { name: s.enableAll })[1]!);
    for (const id of negativeIds) expect(enabled().has(id)).toBe(true);
    for (const id of positiveIds) expect(enabled().has(id)).toBe(false);
  });

  it("filters the rendered rows by query and armed state, and resets", () => {
    renderStage(makeCfg({ enabled: true }));
    const [a, b] = [rows[0]!, rows[1]!];
    fireEvent.click(screen.getByRole("switch", { name: a.name }));

    fireEvent.change(screen.getByLabelText(f.searchPlaceholder), { target: { value: a.key } });
    const expected = rows.filter((r) => matchesCatalogFilter(r, { query: a.key })).length;
    expect(screen.getByText(counter(expected))).not.toBeNull();
    expect(screen.queryByRole("switch", { name: b.name })).toBeNull();

    fireEvent.click(screen.getByRole("button", { name: f.reset }));
    expect(screen.getByText(counter(total))).not.toBeNull();

    fireEvent.click(screen.getByRole("button", { name: f.armedOn }));
    expect(screen.getByText(counter(1))).not.toBeNull();
    expect(screen.getByRole("switch", { name: a.name })).not.toBeNull();

    fireEvent.click(screen.getByRole("button", { name: f.armedOff }));
    expect(screen.getByText(counter(total - 1))).not.toBeNull();
    expect(screen.queryByRole("switch", { name: a.name })).toBeNull();
  });

  it("adds a search result and shows its grant separately without enabling unrelated drops", () => {
    const { lastRows, rowOf } = renderStage(makeCfg({ enabled: true }));
    fireEvent.click(screen.getByRole("button", { name: t.iee.admin.tabs.items }));
    expect(screen.queryByRole("switch", { name: nameOf("swamp") })).toBeNull();
    const search = screen.getByLabelText(f.searchPlaceholder);
    fireEvent.change(search, { target: { value: "hex_scroll" } });
    // Completing a live search must not implicitly save the parent wizard.
    expect(fireEvent.keyDown(search, { key: "Enter" })).toBe(false);
    expect(fireEvent.keyDown(search, { key: "Tab" })).toBe(true);
    fireEvent.click(screen.getByRole("button", { name: format(s.addMatches, { count: "1" }) }));
    expect(lastRows()).toHaveLength(2);
    expect(rowOf("hex_scroll")?.enabled).toBe(true);
    expect(rowOf("swamp")?.enabled).toBe(false);
    expect(screen.getByText(format(s.selectionCounts, { items: "1", effects: "0", grants: "1" }))).not.toBeNull();

    fireEvent.click(screen.getByRole("button", { name: f.reset }));
    fireEvent.click(screen.getByRole("button", { name: s.grantedOnly }));
    expect(screen.getByText(counter(1))).not.toBeNull();
    expect(screen.getByRole("switch", { name: nameOf("swamp") }).getAttribute("aria-checked")).toBe("false");
    expect(screen.getByText(format(s.dependencyOf, { names: nameOf("hex_scroll") }))).not.toBeNull();
    // Filtering the list must not turn a hidden entry's preview label into a raw key.
    fireEvent.click(screen.getAllByText(s.preview)[0]!);
    expect(screen.getByText(nameOf("hex_scroll"))).not.toBeNull();
  });

  it("adds the library across both wheels without resetting a custom weight or enabling handouts", () => {
    const { lastRows, rowOf, onChange } = renderStage(makeCfg({ enabled: true }));
    fireEvent.click(screen.getByRole("switch", { name: nameOf("speed_boots") }));
    fireEvent.click(screen.getByRole("button", { name: s.advanced }));
    fireEvent.change(screen.getByLabelText(fieldLabel(s.weight)), { target: { value: "27" } });
    const before = rowOf("speed_boots");
    fireEvent.click(screen.getByRole("button", {
      name: format(s.addLibrary, { count: String(total - HANDOUTS.length - 1) }),
    }));
    expect(lastRows()).toHaveLength(total);
    expect(rowOf("speed_boots")).toEqual(before);
    expect(rowOf("swamp")?.enabled).toBe(true);
    expect(rowOf("hex_scroll")?.enabled).toBe(true);
    expect(lastRows().filter((r) => !r.enabled).map((r) => r.entryId).sort()).toEqual([...HANDOUTS].sort());
    expect(onChange).not.toHaveBeenCalled();
  });

  it("avoids a misleading simulation for a cell that only awards points", () => {
    renderStage(makeCfg({ enabled: true, nothingWeight: 0 }));
    fireEvent.click(screen.getAllByText(s.preview)[0]!);
    expect(screen.getAllByText(s.fallbackSlice).length).toBeGreaterThan(0);
    expect(screen.queryByRole("button", { name: format(s.simulate, { count: 1000 }) })).toBeNull();
    expect(screen.queryByRole("table", { name: s.previewPositive })).toBeNull();
  });

  it("shows the number of trial awards and their frequency without changing the season", () => {
    const { onChange, onRowsChange } = renderStage(makeCfg({ enabled: true, nothingWeight: 0 }));
    fireEvent.click(screen.getByRole("switch", { name: nameOf("speed_boots") }));
    fireEvent.click(screen.getAllByText(s.preview)[0]!);
    const table = within(screen.getByRole("table", { name: s.previewPositive }));
    expect(screen.getByText(s.simulationHint)).toBeTruthy();
    expect(table.getByRole("columnheader", { name: s.chance })).toBeTruthy();
    expect(table.queryByRole("columnheader", { name: s.observed })).toBeNull();
    expect(table.getByText("100.0%")).toBeTruthy();
    onRowsChange.mockClear();
    fireEvent.click(screen.getByRole("button", { name: format(s.simulate, { count: 1000 }) }));
    expect(table.getByRole("columnheader", { name: s.observed })).toBeTruthy();
    expect(table.getAllByText("100.0%")).toHaveLength(2);
    expect(table.getByText(format(s.observedCount, { count: 1000, total: 1000 }))).toBeTruthy();
    expect(onRowsChange).not.toHaveBeenCalled();
    expect(onChange).not.toHaveBeenCalled();
  });

  it("compares the whole wheel with the model and clears the results when the odds change", () => {
    renderStage(makeCfg({ enabled: true, nothingWeight: 50 }));
    fireEvent.click(screen.getAllByRole("button", { name: s.enableAll })[0]!);
    for (const summary of screen.getAllByText(s.preview)) fireEvent.click(summary);
    const simulate = screen.getAllByRole("button", { name: format(s.simulate, { count: 1000 }) });
    expect(simulate.length).toBe(2);
    // The wizard spins with Math.random; a fixed stream keeps the test from ever drawing a 4σ fluke.
    let x = 7;
    const random = vi.spyOn(Math, "random").mockImplementation(() => {
      x = (x * 1103515245 + 12345) % 2147483648;
      return x / 2147483648;
    });
    fireEvent.click(simulate[0]!);
    random.mockRestore();
    const counts = screen.getAllByText(/^\d+ of 1000$/);
    expect(counts.reduce((sum, el) => sum + parseInt(el.textContent!, 10), 0)).toEqual(1000);
    const otherTable = within(screen.getByRole("table", { name: s.previewNegative }));
    expect(otherTable.queryByRole("columnheader", { name: s.observed })).toBeNull();
    // The line says how far the spins strayed from the table, and that chance explains it.
    const line = screen.getByText((_, el) => el?.tagName === "P" && (el.textContent ?? "").startsWith(format(s.simulated, { count: "1000" })));
    expect(line.textContent).toMatch(new RegExp(format(s.simulatedWithin, { gap: "\\d+\\.\\d" })));
    fireEvent.click(screen.getByRole("switch", { name: nameOf("hex_scroll") }));
    expect(screen.queryByRole("columnheader", { name: s.observed })).toBeNull();
  });

  it("tunes an attached entry: rarity, pool and weight", () => {
    const { rowOf } = renderStage(makeCfg({ enabled: true }));
    fireEvent.click(screen.getByRole("switch", { name: nameOf("speed_boots") }));
    expect(screen.queryByRole("button", { name: t.iee.rarity.epic })).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: s.advanced }));

    fireEvent.click(screen.getByRole("button", { name: t.iee.rarity.epic }));
    expect(rowOf("speed_boots")).toMatchObject({ rarity: "epic", weight: RARITY_WEIGHT.epic });
    // Back to the entry's own rarity: no override left.
    fireEvent.click(screen.getByRole("button", { name: t.iee.rarity.common }));
    expect(rowOf("speed_boots")).toMatchObject({ rarity: null, weight: RARITY_WEIGHT.common });

    fireEvent.change(screen.getByLabelText(fieldLabel(s.weight)), { target: { value: "7" } });
    expect(rowOf("speed_boots")?.weight).toBe(7);
    fireEvent.change(screen.getByLabelText(fieldLabel(s.pool)), { target: { value: "penalty" } });
    expect(rowOf("speed_boots")?.pool).toBe("penalty");
  });

  it("offers a newer revision and switches to it", () => {
    const options = libraryOptions(withNewRevision(coreLibrary(), "tailwind", (doc) => void (doc.params!.steps!.default = 3)));
    const tailwind = options.find((o) => o.key === "tailwind")!;
    const first = tailwind.revisions[0]!.revisionId;
    const row: SeasonCatalogEntry = {
      entryId: tailwind.entryId,
      revisionId: first,
      enabled: true,
      pool: "bonus",
      rarity: null,
      weight: 100,
      maxPerSeason: null,
      maxPerPlayer: null,
      cooldownRolls: 0,
      minPosition: 0,
      unlockAfterMove: 0,
      paramOverrides: {},
      durationOverride: null,
      targetOverride: null,
    };
    const { rowOf } = renderStage(makeCfg({ enabled: true }), { rows: [row], options });

    const offer = `${format(s.newerRevision, { number: "2" })} · ${s.diff.title}`;
    expect(screen.getByText(offer)).not.toBeNull();
    // What changes, old → new, before the switch: the old text stays on the row too.
    expect(screen.getAllByText(tailwind.revisions[0]!.view!.ruleText.en)).toHaveLength(2);
    expect(screen.getByText(tailwind.revisions[1]!.view!.ruleText.en)).not.toBeNull();
    fireEvent.click(screen.getByRole("button", { name: s.useLatest }));
    expect(rowOf("tailwind")?.revisionId).toBe(tailwind.latestRevisionId);
    expect(screen.queryByText(offer)).toBeNull();
  });

  it("asks before the revision picker switches, showing what changes", () => {
    const options = libraryOptions(withNewRevision(coreLibrary(), "tailwind", (doc) => void (doc.params!.steps!.default = 3)));
    const tailwind = options.find((o) => o.key === "tailwind")!;
    const row: SeasonCatalogEntry = {
      entryId: tailwind.entryId,
      revisionId: tailwind.latestRevisionId,
      enabled: true,
      pool: "bonus",
      rarity: null,
      weight: 100,
      maxPerSeason: null,
      maxPerPlayer: null,
      cooldownRolls: 0,
      minPosition: 0,
      unlockAfterMove: 0,
      paramOverrides: {},
      durationOverride: null,
      targetOverride: null,
    };
    const { rowOf, onRowsChange } = renderStage(makeCfg({ enabled: true }), { rows: [row], options });
    fireEvent.click(screen.getByRole("button", { name: new RegExp(s.advanced) }));
    fireEvent.change(screen.getByLabelText(fieldLabel(s.revision)), { target: { value: tailwind.revisions[0]!.revisionId } });

    // Nothing switches until the admin confirms.
    expect(onRowsChange).not.toHaveBeenCalled();
    const title = format(s.diff.confirmTitle, { name: nameOf("tailwind"), number: "1" });
    expect(screen.getByText(title)).not.toBeNull();
    fireEvent.click(screen.getByRole("button", { name: format(s.diff.cancel, { number: "2" }) }));
    expect(onRowsChange).not.toHaveBeenCalled();

    fireEvent.change(screen.getByLabelText(fieldLabel(s.revision)), { target: { value: tailwind.revisions[0]!.revisionId } });
    fireEvent.click(screen.getByRole("button", { name: s.diff.confirm }));
    expect(rowOf("tailwind")?.revisionId).toBe(tailwind.revisions[0]!.revisionId);
  });

  it("flags an attached revision above the season's power ceiling", () => {
    renderStage(makeCfg({ enabled: true, powerCeiling: 0 }));
    fireEvent.click(screen.getByRole("switch", { name: nameOf("momentum") }));
    expect(screen.getAllByText(/is above the season's ceiling of 0/).length).toBeGreaterThan(0);
  });

  it("edits the season-wide limits", () => {
    const { last } = renderStage(makeCfg({ enabled: true }));
    fireEvent.click(screen.getByText(s.rules));
    fireEvent.change(screen.getByLabelText(fieldLabel(s.limits.maxActiveEffects)), { target: { value: "3" } });
    expect(last().iee.maxActiveEffectsPerPlayer).toBe(3);
    fireEvent.change(screen.getByLabelText(fieldLabel(s.limits.maxActiveEffects)), { target: { value: "" } });
    expect(last().iee.maxActiveEffectsPerPlayer).toBeNull();

    fireEvent.click(screen.getByRole("button", { name: "movement" }));
    expect(last().iee.disabledTags).toEqual(["movement"]);
    fireEvent.click(screen.getByRole("button", { name: "movement" }));
    expect(last().iee.disabledTags).toEqual([]);

    fireEvent.change(screen.getByLabelText(format(s.limits.tagLimitLabel, { tag: "dice" })), { target: { value: "1" } });
    expect(last().iee.tagLimits).toEqual({ dice: 1 });
    fireEvent.change(screen.getByLabelText(format(s.limits.tagLimitLabel, { tag: "dice" })), { target: { value: "" } });
    expect(last().iee.tagLimits).toEqual({});
  });

  it("filters by pack once the library holds more than one", () => {
    const extra = coreLibrary()
      .slice(0, 1)
      .map((e) => ({
        ...e,
        entryId: "11111111-1111-4111-8111-111111111111",
        slug: "spooky_scroll",
        pack: { id: "22222222-2222-4222-8222-222222222222", slug: "spooky", names: { ru: "Жуть", en: "Spooky" }, isSystem: false },
        revisions: e.revisions.map((r) => ({ ...r, entryId: "11111111-1111-4111-8111-111111111111", doc: { ...r.doc!, slug: "spooky_scroll" } })),
      }));
    const options = libraryOptions([...coreLibrary(), ...extra]);
    renderStage(makeCfg({ enabled: true }), { options });
    fireEvent.click(screen.getByRole("button", { name: "Spooky" }));
    expect(screen.getByText(format(f.showing, { shown: "1", total: String(total + 1) }))).not.toBeNull();
  });

  it("toggles event keys and keeps the selected count in sync", () => {
    const events: EventOption[] = [
      { key: "evt_alpha", title: "Alpha" },
      { key: "evt_beta", title: "Beta" },
    ];
    const { last } = renderStage(makeCfg({ enabled: true }), { events });
    expect(screen.getByText(format(s.events.selected, { count: "0" }))).not.toBeNull();

    fireEvent.click(screen.getByRole("button", { name: "Alpha" }));
    expect(last().iee.events).toEqual(["evt_alpha"]);
    fireEvent.click(screen.getByRole("button", { name: "Beta" }));
    expect(last().iee.events).toEqual(["evt_alpha", "evt_beta"]);
    fireEvent.click(screen.getByRole("button", { name: "Alpha" }));
    expect(last().iee.events).toEqual(["evt_beta"]);
    expect(screen.getByText(format(s.events.selected, { count: "1" }))).not.toBeNull();
  });

  it("applies a suggested category to an idea copy only on request and keeps prior assignments", () => {
    const config = makeCfg({
      enabled: true, milestones: true, events: ["gg_first_move", "gg_plan_b_2", "my_event"],
      challengeTracks: { gg_first_move: "community" },
    });
    const { onChange, last } = renderStage(config, { events: [
      { key: "gg_first_move", title: "Opening" }, { key: "gg_plan_b_2", title: "Plan B" },
      { key: "my_event", title: "My event" },
    ] });
    const suggestion = (track: string) => format(t.iee.admin.events.ideas.suggest, { track });
    expect(onChange).not.toHaveBeenCalled();
    expect(screen.queryByRole("button", { name: suggestion(t.iee.challengeTracks.discovery) })).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: suggestion(t.iee.challengeTracks.mastery) }));
    expect(last().iee.challengeTracks).toEqual({ gg_first_move: "community", gg_plan_b_2: "mastery" });
    expect(screen.queryByRole("button", { name: suggestion(t.iee.challengeTracks.mastery) })).toBeNull();
  });

  it("previews the checkpoint pair in selection order and clears categories on removal", () => {
    const config = makeCfg({ enabled: true, milestones: true, events: ["photo", "story", "race", "retired"] });
    const { last } = renderStage(config, { events: [
      { key: "race", title: "Race" }, { key: "story", title: "Story" }, { key: "photo", title: "Photo" },
    ] });
    const pair = () => within(screen.getByRole("region", { name: s.events.preview }))
      .getAllByRole("listitem").map((row) => row.textContent);
    const category = (title: string) => screen.getByRole("combobox", { name: format(s.events.trackFor, { title }) });
    expect(pair()).toEqual(["Photo", "Story"]);
    fireEvent.change(category("Photo"), { target: { value: "discovery" } });
    fireEvent.change(category("Story"), { target: { value: "discovery" } });
    fireEvent.change(category("Race"), { target: { value: "mastery" } });
    expect(last().iee.challengeTracks).toEqual({ photo: "discovery", story: "discovery", race: "mastery" });
    expect(last().iee.events).toEqual(config.iee.events);
    expect(pair()).toEqual([`${t.iee.challengeTracks.discovery}Photo`, `${t.iee.challengeTracks.mastery}Race`]);
    fireEvent.change(category("Race"), { target: { value: "" } });
    expect(pair()[1]).toContain("Story");
    fireEvent.click(screen.getByRole("button", { name: "Story" }));
    expect(last().iee.challengeTracks).toEqual({ photo: "discovery" });
    fireEvent.change(category("Photo"), { target: { value: "" } });
    expect(last().iee.challengeTracks).toBeUndefined();
    expect(pair()).toEqual(["Photo", "Race"]);
    fireEvent.click(screen.getByRole("switch", { name: s.events.milestones }));
    expect(screen.queryByText(s.events.trackRule)).toBeNull();
  });

  it("takes a pinned introduction out of the checkpoint preview and switches it off on removal", () => {
    const { last } = renderStage(makeCfg({
      enabled: true, milestones: true, events: ["photo", "story", "race"], challengeOnFirstRoll: true,
    }), { events: [
      { key: "race", title: "Race" }, { key: "story", title: "Story" }, { key: "photo", title: "Photo" },
    ] });
    const select = screen.getByRole("combobox", { name: s.events.opener });
    fireEvent.change(select, { target: { value: "photo" } });
    expect(last().iee.firstRollEvent).toBe("photo");
    const pair = within(screen.getByRole("region", { name: s.events.afterOpener }));
    expect(pair.getAllByRole("listitem").map((row) => row.textContent)).toEqual(["Story", "Race"]);
    fireEvent.click(screen.getByRole("button", { name: "Photo" }));
    expect(last().iee.firstRollEvent).toBeUndefined();
    expect(last().iee.challengeOnFirstRoll).toBe(false);
    expect(screen.queryByRole("combobox", { name: s.events.opener })).toBeNull();
  });

  it("requires a live template to opt in and leaves the opener reversible if the pool empties", () => {
    const { last } = renderStage(makeCfg({ enabled: true, events: ["retired"] }), {
      events: [{ key: "photo", title: "Photo" }],
    });
    const opener = screen.getByRole("switch", { name: s.events.firstRoll });
    expect(opener.hasAttribute("disabled")).toBe(true);
    fireEvent.click(screen.getByRole("button", { name: format(s.events.unavailable, { key: "retired" }) }));
    expect(last().iee.events).toEqual([]);
    fireEvent.click(screen.getByRole("button", { name: "Photo" }));
    fireEvent.click(opener);
    expect(last().iee.challengeOnFirstRoll).toBe(true);
    fireEvent.click(screen.getByRole("button", { name: "Photo" }));
    expect(screen.getByText(t.admin.overview.readiness.noActiveEvents)).not.toBeNull();
    fireEvent.click(opener);
    expect(last().iee.challengeOnFirstRoll).toBe(false);
  });

  it("previews only checkpoints before the finish and counts the opening template", () => {
    const config = makeCfg({ enabled: true, challengeOnFirstRoll: true, events: ["a"] });
    config.board.size = 13;
    const { last } = renderStage(config, { events: [{ key: "a", title: "Alpha" }, { key: "b", title: "Beta" }] });
    expect(screen.getByText(format(s.events.milestonesHint, { positions: "6" }))).toBeTruthy();
    fireEvent.click(screen.getByRole("switch", { name: s.events.milestones }));
    expect(last().iee.milestones).toBe(true);
    const warning = format(t.admin.overview.readiness.smallMilestonePool, { available: 1, required: 2 });
    expect(screen.getByText(warning)).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Beta" }));
    expect(screen.queryByText(warning)).toBeNull();
  });

  it("shows each new region once and prefers its category from the pool left after the opener", () => {
    const config = makeCfg({
      enabled: true, milestones: true, challengeOnFirstRoll: true, firstRollEvent: "intro",
      events: ["intro", "tip", "story", "race"],
      challengeTracks: { intro: "mastery", tip: "community", story: "discovery", race: "mastery" },
    });
    config.board = { ...config.board, route: routeFromTemplate("trail"), size: 36, visualTheme: "fantasy" };
    const { last } = renderStage(config, { options: [], events: [
      { key: "intro", title: "Intro" }, { key: "tip", title: "Tip" },
      { key: "story", title: "Story" }, { key: "race", title: "Race" },
    ] });
    const pair = () => within(screen.getByRole("region", { name: s.events.afterOpener }))
      .getAllByRole("listitem").map((row) => row.textContent);
    const tracks = t.iee.challengeTracks;
    const biome = t.board.adventure.landscapes;
    const toggle = screen.getByRole("switch", { name: s.events.chapters });
    expect(toggle.getAttribute("aria-checked")).toBe("false");
    const ordinary = [tracks.community + "Tip", tracks.discovery + "Story"];
    expect(pair()).toEqual(ordinary);
    fireEvent.click(toggle);
    expect(last().iee.routeChapters).toBe(true);
    expect(last().iee.events).toEqual(config.iee.events);
    const stops = within(screen.getByRole("list", { name: s.events.chapterTracks })).getAllByRole("listitem");
    expect(stops.map((stop) => stop.textContent)).toEqual([
      "#9" + biome.forge + tracks.mastery,
      "#18" + biome.moonmarsh + tracks.discovery,
      "#27" + biome.citadel + tracks.community,
    ]);
    expect(screen.getByText(format(s.events.chapterExample, { position: 9, biome: biome.forge }))).toBeTruthy();
    expect(pair()).toEqual([tracks.mastery + "Race", tracks.community + "Tip"]);
    fireEvent.change(screen.getByRole("combobox", { name: format(s.events.trackFor, { title: "Race" }) }),
      { target: { value: "" } });
    expect(pair()).toEqual(ordinary);
    fireEvent.click(toggle);
    expect(last().iee.routeChapters).toBe(false);
    expect(screen.queryByText(s.events.chapterTracks)).toBeNull();
    expect(screen.getByText(format(s.events.milestonesHint, { positions: "6, 12, 18" }))).toBeTruthy();
  });

  it("lets a draft return to fixed checkpoints when a route edit removed all entrances", () => {
    const config = makeCfg({ enabled: true, routeChapters: true, milestones: false, events: ["a"] });
    config.board.route = { template: "trail", stopsPerSector: 6, biomes: [{ slot: 1, weight: 1 }] };
    const { last } = renderStage(config, { options: [], events: [{ key: "a", title: "Alpha" }] });
    const checkpoints = screen.getByRole("switch", { name: s.events.milestones });
    const placement = () => screen.getByRole("switch", { name: s.events.chapters });
    const guidance = format(s.events.chaptersUnavailable, { step: t.admin.settings.tabs.board });
    expect(checkpoints.hasAttribute("disabled")).toBe(true);
    expect(screen.getByText(guidance)).toBeTruthy();
    fireEvent.click(placement());
    expect(last().iee.routeChapters).toBe(false);
    fireEvent.click(checkpoints);
    expect(last().iee.milestones).toBe(true);
    expect(placement().hasAttribute("disabled")).toBe(true);
    expect(screen.getByText(guidance)).toBeTruthy();
  });

  it("counts only a usable opener and explains when the example precedes a random draw", () => {
    const config = makeCfg({
      enabled: true, milestones: true, routeChapters: true, challengeOnFirstRoll: true,
      firstRollEvent: "retired", events: ["retired", "a", "b"],
    });
    config.board.route = routeFromTemplate("highlands");
    const events = [{ key: "a", title: "Alpha" }, { key: "b", title: "Beta" }];
    renderStage(config, { options: [], events });
    const warning = format(t.admin.overview.readiness.smallMilestonePool, { available: 2, required: 3 });
    expect(screen.getByText(t.admin.overview.readiness.missingOpener)).toBeTruthy();
    expect(screen.queryByText(warning)).toBeNull();
    expect(screen.getByRole("region", { name: s.events.preview })).toBeTruthy();
    fireEvent.change(screen.getByRole("combobox", { name: s.events.opener }), { target: { value: "" } });
    expect(screen.queryByText(t.admin.overview.readiness.missingOpener)).toBeNull();
    expect(screen.getByText(warning)).toBeTruthy();
    expect(screen.getByRole("region", { name: s.events.beforeRandomOpener })).toBeTruthy();
  });

  it.each([false, true])("locks placement after launch when chapters are %s", (routeChapters) => {
    const config = makeCfg({ enabled: true, routeChapters, milestones: true, events: ["a"] });
    const { onChange } = renderStage(config, { options: [], chaptersLocked: true, events: [{ key: "a", title: "Alpha" }] });
    const toggle = screen.getByRole("switch", { name: s.events.chapters });
    expect(toggle.hasAttribute("disabled")).toBe(true);
    expect(toggle.getAttribute("aria-checked")).toBe(String(routeChapters));
    expect(screen.getByText(s.events.chaptersLocked)).toBeTruthy();
    fireEvent.click(toggle);
    expect(onChange).not.toHaveBeenCalled();
  });

  describe("team events", () => {
    const team = s.events.expedition;
    const templates = [
      { key: "photo", title: "Photo" }, { key: "race", title: "Race" }, { key: "story", title: "Story" },
    ];
    const site = (name: string) => screen.getByRole("combobox", { name }) as HTMLSelectElement;
    const keys = (name: string) => Array.from(site(name).options, (option) => option.value);
    const goal = () => screen.getByRole("spinbutton", { name: team.target }) as HTMLInputElement;
    const select = (name: string, value: string) => fireEvent.change(site(name), { target: { value } });

    it("reserves each template for only one source and frees it again when the host clears the site", () => {
      const config = makeCfg({ enabled: true, events: ["story"], firstRollEvent: "story", challengeOnFirstRoll: true });
      config.board.size = 24;
      const { last, onChange } = renderStage(config, { options: [], events: templates });
      expect(onChange).not.toHaveBeenCalled();
      expect(screen.getByText(format(team.at, { name: team.bridge, position: 7 }))).toBeTruthy();
      expect(screen.getByText(format(team.at, { name: team.observatory, position: 15 }))).toBeTruthy();
      expect(keys(team.bridge)).toEqual(["", "photo", "race"]);
      expect(screen.queryByRole("spinbutton", { name: team.target })).toBeNull();
      select(team.bridge, "photo");
      expect(last().iee.expedition).toEqual({ bridge: "photo", target: 2 });
      expect(goal().value).toBe("2");
      expect(keys(team.observatory)).toEqual(["", "race"]);
      expect(keys(s.events.opener)).toEqual(["", "story"]);
      const photo = screen.getByRole("button", { name: "Photo" }) as HTMLButtonElement;
      expect(photo.disabled).toBe(true);
      fireEvent.click(photo);
      expect(last().iee.events).toEqual(["story"]);
      fireEvent.change(goal(), { target: { value: "12" } });
      select(team.observatory, "race");
      expect(last().iee.expedition).toEqual({ bridge: "photo", observatory: "race", target: 12 });
      expect(keys(team.bridge)).toEqual(["", "photo"]);
      select(team.bridge, "");
      expect(last().iee.expedition).toEqual({ observatory: "race", target: 12 });
      expect(photo.disabled).toBe(false);
      fireEvent.click(photo);
      expect(keys(team.observatory)).toEqual(["", "race"]);
      expect(site(team.bridge).disabled).toBe(true);
      select(team.observatory, "");
      expect(last().iee.expedition).toBeUndefined();
      expect(last().iee.events).toEqual(["story", "photo"]);
      expect(last().iee.firstRollEvent).toBe("story");
      expect(keys(team.bridge)).toEqual(["", "race"]);
    });

    it("enables rewards from team tasks without offering their keys for the opener or checkpoints", () => {
      const { last } = renderStage(makeCfg({ enabled: true }), { options: [], events: templates });
      select(team.observatory, "race");
      fireEvent.change(goal(), { target: { value: "" } });
      expect(goal().value).toBe("");
      expect(last().iee.expedition?.target).toBe(2);
      fireEvent.blur(goal());
      expect(goal().value).toBe("2");
      fireEvent.change(goal(), { target: { value: "0" } });
      expect(last().iee.expedition?.target).toBe(1);
      fireEvent.change(goal(), { target: { value: "101" } });
      expect(last().iee.expedition?.target).toBe(100);
      fireEvent.click(screen.getByRole("switch", { name: t.iee.stops.lighthouse }));
      fireEvent.click(screen.getByRole("switch", { name: t.iee.stops.title }));
      expect(last().iee).toMatchObject({ lighthouse: true, tacticalStops: true, events: [] });
      expect(screen.queryByText(t.admin.overview.readiness.noActiveEvents)).toBeNull();
      expect(screen.getByRole("switch", { name: s.events.firstRoll }).hasAttribute("disabled")).toBe(true);
      expect(screen.getByRole("switch", { name: s.events.milestones }).hasAttribute("disabled")).toBe(true);
      select(team.observatory, "");
      expect(screen.getByText(t.admin.overview.readiness.noActiveEvents)).toBeTruthy();
    });

    it("keeps a retired assignment visible and removable even when no active template remains", () => {
      const config = makeCfg({ enabled: true, expedition: { bridge: "retired", target: 5 } });
      const { last } = renderStage(config, { options: [] });
      expect(site(team.bridge).selectedOptions[0].textContent).toBe(format(team.retired, { key: "retired" }));
      expect(screen.getByText(team.restore)).toBeTruthy();
      expect(site(team.observatory).disabled).toBe(true);
      expect(screen.getByRole("switch", { name: t.iee.stops.lighthouse }).hasAttribute("disabled")).toBe(true);
      select(team.bridge, "");
      expect(last().iee.expedition).toBeUndefined();
      expect(site(team.bridge).disabled).toBe(true);
    });

    it.each([{ loop: true, size: 24 }, { loop: false, size: 7 }])("allows clearing but no new choices on an incompatible board %j", (board) => {
      const config = makeCfg({ enabled: true, expedition: { bridge: "photo", target: 3 } });
      config.board = { ...config.board, ...board };
      const { last } = renderStage(config, { options: [], events: templates });
      expect(screen.getByText(team.board)).toBeTruthy();
      expect(keys(team.bridge)).toEqual(["", "photo"]);
      expect(site(team.observatory).disabled).toBe(true);
      expect(goal().disabled).toBe(true);
      select(team.bridge, "");
      expect(last().iee.expedition).toBeUndefined();
      expect(site(team.bridge).disabled).toBe(true);
    });

    it("locks the team goal and sites after launch while ordinary templates remain editable", () => {
      const config = makeCfg({ enabled: true, expedition: { observatory: "race", target: 4 } });
      const { last } = renderStage(config, { events: templates, options: [], chaptersLocked: true });
      expect(screen.getByText(team.locked)).toBeTruthy();
      expect(site(team.bridge).disabled).toBe(true);
      expect(site(team.observatory).disabled).toBe(true);
      expect(site(team.observatory).value).toBe("race");
      expect(goal().disabled).toBe(true);
      expect(goal().value).toBe("4");
      fireEvent.click(screen.getByRole("button", { name: "Story" }));
      expect(last().iee.events).toEqual(["story"]);
      expect(last().iee.expedition).toEqual(config.iee.expedition);
    });
  });

  it("configures stops and lighthouse independently of the checkpoint schedule", () => {
    const { last } = renderStage(makeCfg({ enabled: true, events: ["a"] }), { events: [{ key: "a", title: "Alpha" }] });
    fireEvent.click(screen.getByRole("switch", { name: t.iee.stops.title }));
    expect(last().iee).toMatchObject({ tacticalStops: true, lighthouse: false, milestones: false });
    fireEvent.click(screen.getByRole("switch", { name: t.iee.stops.lighthouse }));
    expect(last().iee).toMatchObject({ tacticalStops: true, lighthouse: true });
  });

  it("keeps the lighthouse available but disables checkpoints and stops on a loop", () => {
    const config = makeCfg({ enabled: true, events: ["a"] });
    config.board.loop = true;
    renderStage(config, { events: [{ key: "a", title: "Alpha" }] });
    expect(screen.getByRole("switch", { name: s.events.milestones }).hasAttribute("disabled")).toBe(true);
    expect(screen.getByText(s.events.milestonesUnavailable)).toBeTruthy();
    expect(screen.getByRole("switch", { name: t.iee.stops.title }).hasAttribute("disabled")).toBe(true);
    expect(screen.getByRole("switch", { name: t.iee.stops.lighthouse }).hasAttribute("disabled")).toBe(false);
  });

  it("explains the empty event pool instead of showing chips", () => {
    renderStage(makeCfg({ enabled: true }));
    expect(screen.getByText(s.events.empty)).not.toBeNull();
  });
});
