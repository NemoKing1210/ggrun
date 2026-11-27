"use client";

import { useId } from "react";
import { ArrowDownIcon, ArrowPathIcon, ArrowUpIcon, CheckIcon, ChevronDownIcon } from "@heroicons/react/24/outline";
import { BiomeIcon, biomeColor } from "@/components/board/adventure/BiomeIcon";
import { landscapes } from "@/components/board/adventure/layout";
import { Field } from "@/components/ui/Field";
import { Select } from "@/components/ui/Select";
import { Switch } from "@/components/ui/Switch";
import { BIOME_SLOTS, ROUTE_TEMPLATES, routeFromTemplate, routeSections } from "@/lib/engine/board/route";
import { BOARD_VISUAL_THEMES, type BiomeSlot, type BoardRoute, type BoardTheme, type BoardVisualTheme, type RouteTemplate } from "@/lib/engine/types/board";
import { useI18n } from "@/lib/i18n/client";
import { format } from "@/lib/i18n/format";

const templateCover: Record<RouteTemplate, BiomeSlot> = { trail: 0, highlands: 1, waterways: 2 };
const arrowButton = "hud-btn inline-grid min-h-10 min-w-10 place-items-center !p-1.5";

type Props = {
  route?: BoardRoute;
  visualTheme: BoardVisualTheme;
  automaticTheme: BoardTheme;
  boardSize: number;
  onRouteChange: (route: BoardRoute) => void;
  onThemeChange: (theme: BoardVisualTheme) => void;
};

/** Derive the preview from the same sector boundaries as the playable map. */
function RoutePreview({ route, theme, boardSize }: { route?: BoardRoute; theme: BoardTheme; boardSize: number }) {
  const { t } = useI18n();
  const copy = t.board.routeEditor;
  const sectors = routeSections(boardSize, route);
  const spans: { slot: BiomeSlot; from: number; to: number }[] = [];
  for (const { slot, start, end } of sectors) {
    const previous = spans.at(-1);
    if (previous?.slot === slot) previous.to = end - 1;
    else spans.push({ slot, from: start, to: end - 1 });
  }
  return (
    <figure aria-label={copy.preview} className="border border-dim/30 bg-background/50 px-3 py-2.5">
      <figcaption className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1">
        <span className="font-display text-sm uppercase tracking-wide">{copy.preview}</span>
        <span className="font-mono text-xs text-dim">{format(copy.totals, { cells: boardSize, sectors: sectors.length })}</span>
      </figcaption>
      <div className="my-2 flex h-2 gap-0.5" aria-hidden>
        {spans.map((span) => <span key={span.slot} style={{ flex: span.to - span.from + 1, backgroundColor: biomeColor[landscapes[theme][span.slot]] }} />)}
      </div>
      <ol className="grid grid-cols-2 gap-x-3 gap-y-2 sm:flex sm:flex-wrap sm:gap-x-5">
        {spans.map((span) => <li key={span.slot} className="flex min-w-0 items-center gap-1.5 text-xs">
          <BiomeIcon landscape={landscapes[theme][span.slot]} className="size-4 shrink-0" />
          <span className="min-w-0">
            <span className="block font-medium">{t.board.adventure.landscapes[landscapes[theme][span.slot]]}</span>
            <span className="font-mono text-dim">{format(t.board.adventure.range, { from: span.from, to: span.to })}</span>
          </span>
        </li>)}
      </ol>
    </figure>
  );
}

export function BoardRouteEditor({ route, visualTheme, automaticTheme, boardSize, onRouteChange, onThemeChange }: Props) {
  const { t } = useI18n();
  const id = useId();
  const copy = t.board.routeEditor;
  const active = route ?? routeFromTemplate("trail");
  const preset = routeFromTemplate(active.template);
  const customized = active.stopsPerSector !== preset.stopsPerSector || active.biomes.length !== preset.biomes.length ||
    active.biomes.some((biome, i) => biome.slot !== preset.biomes[i].slot || biome.weight !== preset.biomes[i].weight);
  const theme = visualTheme === "auto" ? automaticTheme : visualTheme;
  const themeArt = landscapes[theme];
  const available = BIOME_SLOTS.filter((slot) => !active.biomes.some((biome) => biome.slot === slot));
  function reorder(index: number, offset: number) {
    const biomes = [...active.biomes];
    [biomes[index], biomes[index + offset]] = [biomes[index + offset], biomes[index]];
    onRouteChange({ ...active, biomes });
  }

  return (
    <section aria-label={copy.title} className="min-w-0 space-y-3 border-y border-dim/25 py-4">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div className="min-w-48 flex-1">
          <h3 className="font-display text-lg uppercase tracking-wide text-foreground">{copy.title}</h3>
          {visualTheme === "auto" && <p id={`${id}-setting`} className="mt-1 max-w-md text-xs leading-snug text-dim">{t.board.adventure.themeHint}</p>}
        </div>
        <Field label={t.board.adventure.themeLabel}>
          <Select value={visualTheme} aria-label={t.board.adventure.themeLabel} aria-describedby={visualTheme === "auto" ? `${id}-setting` : undefined}
            onChange={(e) => onThemeChange(e.target.value as BoardVisualTheme)}>
            {BOARD_VISUAL_THEMES.map((value) => <option key={value} value={value}>
              {value === "auto" ? format(t.board.adventure.automatic, { theme: t.board.adventure.themes[automaticTheme] }) : t.board.adventure.themes[value]}
            </option>)}
          </Select>
        </Field>
      </div>
      <fieldset className="grid min-w-0 gap-2 sm:grid-cols-3">
        <legend className="sr-only">{copy.title}</legend>
        {ROUTE_TEMPLATES.map((template) => {
          const info = copy.templates[template];
          const current = route?.template === template;
          return <label key={template} className="relative min-w-0 cursor-pointer">
            <input type="radio" className="peer sr-only" name={`${id}-template`} aria-label={info.name}
              aria-describedby={`${id}-${template}`} value={template} checked={current}
              onChange={() => onRouteChange(routeFromTemplate(template))} />
            <span className={`flex h-full min-h-16 overflow-hidden border transition-colors peer-focus-visible:outline-2 peer-focus-visible:outline-offset-2 peer-focus-visible:outline-amber sm:flex-col ${current ? "border-amber bg-amber/10" : "border-dim/35 bg-raised hover:border-dim"}`}>
              <span aria-hidden className="w-20 shrink-0 bg-cover bg-center sm:h-16 sm:w-full"
                style={{ backgroundImage: `url("/adventure/${themeArt[templateCover[template]]}.webp")` }} />
              <span className="min-w-0 px-2.5 py-2">
                <span className={`flex items-center gap-1.5 font-display text-sm font-semibold uppercase leading-tight ${current ? "text-amber" : "text-foreground"}`}>
                  {info.name}{current && <CheckIcon aria-hidden className="size-3.5 shrink-0" />}
                </span>
                <span id={`${id}-${template}`} className="mt-1 block text-xs leading-snug text-zinc-400">{info.description}</span>
              </span>
            </span>
          </label>;
        })}
      </fieldset>
      <RoutePreview route={route} theme={theme} boardSize={boardSize} />
      <details className="group/route min-w-0">
        <summary className="flex min-h-10 cursor-pointer list-none items-center gap-2 text-sm font-semibold text-amber [&::-webkit-details-marker]:hidden">
          <ChevronDownIcon aria-hidden className="size-4 transition-transform group-open/route:rotate-180" />{copy.tune}
        </summary>
        <div className="space-y-3 pt-1">
          <Field label={copy.stops} hint={copy.stopsHint} className="max-w-md">
            <Select aria-label={copy.stops} value={active.stopsPerSector}
              onChange={(e) => onRouteChange({ ...active, stopsPerSector: Number(e.target.value) })}>
              {[3, 4, 5, 6].map((count) => <option key={count} value={count}>{count}</option>)}
            </Select>
          </Field>
          <p className="text-sm leading-snug text-dim">{copy.biomesHint}</p>
          <ol className="divide-y divide-dim/25 border-y border-dim/25">
            {[...active.biomes.map(({ slot }) => slot), ...available].map((slot, i) => {
              const biome = active.biomes[i];
              const name = t.board.adventure.landscapes[themeArt[slot]];
              return <li key={slot} className="flex flex-wrap items-center justify-between gap-x-3 gap-y-2 py-2">
                <Switch id={`${id}-biome-${slot}`} size="sm" label={name} checked={!!biome}
                  disabled={!!biome && active.biomes.length === 1}
                  onChange={(enabled) => onRouteChange({ ...active, biomes: enabled ? [...active.biomes, { slot, weight: 1 }]
                    : active.biomes.filter((entry) => entry.slot !== slot) })} />
                {biome && <div className="flex items-center gap-1.5">
                  <label className="flex items-center gap-1.5">
                    <span className="text-xs text-dim">{copy.share}</span>
                    <Select className="!py-1.5" value={biome.weight} aria-label={format(copy.weight, { name })}
                      onChange={(e) => onRouteChange({ ...active, biomes: active.biomes.map((entry) =>
                        entry.slot === slot ? { ...entry, weight: Number(e.target.value) } : entry) })}>
                      {[1, 2, 3, 4, 5].map((weight) => <option key={weight} value={weight}>{weight}×</option>)}
                    </Select>
                  </label>
                  <button type="button" className={arrowButton} disabled={i === 0}
                    aria-label={format(copy.earlier, { name })} title={format(copy.earlier, { name })} onClick={() => reorder(i, -1)}>
                    <ArrowUpIcon className="size-4" aria-hidden />
                  </button>
                  <button type="button" className={arrowButton} disabled={i === active.biomes.length - 1}
                    aria-label={format(copy.later, { name })} title={format(copy.later, { name })} onClick={() => reorder(i, 1)}>
                    <ArrowDownIcon className="size-4" aria-hidden />
                  </button>
                </div>}
              </li>;
            })}
          </ol>
          {customized && <button type="button" onClick={() => onRouteChange(preset)} className="hud-btn inline-flex min-h-10 items-center gap-2 text-xs">
            <ArrowPathIcon aria-hidden className="size-4" />{copy.restore}
          </button>}
        </div>
      </details>
    </section>
  );
}
