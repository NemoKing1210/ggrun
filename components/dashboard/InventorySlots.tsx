"use client";

import {
  ArrowTrendingDownIcon,
  ArrowTrendingUpIcon,
  BoltIcon,
  ClockIcon,
  CubeIcon,
  FireIcon,
  SparklesIcon,
} from "@heroicons/react/24/outline";

import { HEX_CLIP, IeeArtTile, SQUARE_CLIP } from "@/components/iee/IeeArtTile";
import { CardMeta, DurationMeter } from "@/components/iee/PlayerEntryCard";
import { useI18n } from "@/lib/i18n/client";
import { format } from "@/lib/i18n/format";
import type { EntryView } from "@/lib/engine";

// Owners use real IDs. Other players see only local keys for the displayed copies.
export type ItemSlotRow = { id: string; view: EntryView; chargesLeft: number | null };
export type EffectSlotRow = { id: string; view: EntryView; remaining: number | null };

type SlotProps = {
  selected: boolean;
  onSelect: () => void;
};

function ItemSlot({ row, selected, onSelect }: SlotProps & { row: ItemSlotRow }) {
  const { t, locale } = useI18n();
  const { view, chargesLeft } = row;
  const p = t.iee.panel;
  const activation = view.usage?.activation ?? "active";
  const reaction = activation === "active" && view.usage?.window === "after_dice";
  const mode = reaction ? p.reaction : t.iee.admin.usageMode[activation];
  const Marker = activation === "cursed" ? FireIcon : activation === "passive" ? BoltIcon : reaction ? ClockIcon : null;
  const charges = chargesLeft !== null && chargesLeft > 1 ? format(p.charges, { count: chargesLeft }) : null;
  return (
    <button
      type="button"
      aria-pressed={selected}
      title={view.name[locale]}
      onClick={onSelect}
      className="hud-lift flex w-full flex-col items-center gap-1 border-b-2 border-transparent py-1 text-zinc-300 hover:text-amber aria-pressed:border-amber aria-pressed:bg-amber/10 aria-pressed:text-amber"
    >
      <span className="relative inline-flex">
        <IeeArtTile
          entryKey={view.key}
          kind="item"
          glyph={view.glyph}
          art={view.art}
          polarity={view.polarity}
          size="md"
          className="shadow-[inset_0_2px_0_#ffffff14,inset_0_-3px_0_#0005]"
        />
        {Marker && (
          <span className={`absolute -left-1 -top-1 border border-[#3d3d34] bg-background p-0.5 ${SQUARE_CLIP} ${activation === "cursed" ? "text-red-400" : activation === "passive" ? "text-military" : "text-amber"}`}>
            <Marker className="size-4" aria-hidden />
          </span>
        )}
        {charges && (
          <span className={`ammo-counter absolute -bottom-1 -right-1 bg-background px-1 text-xs text-amber ${SQUARE_CLIP}`}>
            {charges}
          </span>
        )}
      </span>
      <span className="w-full truncate px-0.5 text-sm">{view.name[locale]}</span>
      <span className="sr-only"> · {mode}</span>
    </button>
  );
}

/** Leave every active duration visible while the player inspects another entry. */
function EffectSlot({ row, selected, onSelect }: SlotProps & { row: EffectSlotRow }) {
  const { t, locale } = useI18n();
  const p = t.iee.panel;
  const { view, remaining } = row;
  const negative = view.polarity === "negative";
  const Sign = negative ? ArrowTrendingDownIcon : ArrowTrendingUpIcon;
  const unit = view.duration?.unit;
  const duration = unit === "rolls" ? p.expiresIn
    : unit === "triggers" ? p.expiresCharges
      : unit === "moves" ? p.expiresMoves : p.expiresPassed;
  return (
    <button
      type="button"
      onClick={onSelect}
      aria-pressed={selected}
      className={`flex w-full items-center gap-2 border p-1.5 text-left hover:border-amber/60 aria-pressed:border-amber ${negative ? "border-danger/40 bg-danger/10" : "border-military/40 bg-military/10"}`}
    >
      <IeeArtTile
        entryKey={view.key}
        kind="effect"
        glyph={view.glyph}
        art={view.art}
        polarity={view.polarity}
        size="sm"
      />
      <span className="flex min-w-0 flex-1 flex-col items-start gap-1">
        <span className="flex w-full items-center gap-1">
          <span className="min-w-0 flex-1 truncate text-sm font-semibold text-zinc-100">{view.name[locale]}</span>
          <Sign className={`size-4 shrink-0 ${negative ? "text-red-400" : "text-military"}`} aria-hidden />
          <span className="sr-only"> · {t.iee.polarity[view.polarity]}</span>
        </span>
        <span className="flex w-full [&>span]:flex-wrap">
          {remaining === null ? (
            <CardMeta icon={ClockIcon}>{p.permanent}</CardMeta>
          ) : (
            <DurationMeter
              left={remaining}
              total={view.duration?.count ?? null}
              tone={negative ? "danger" : "military"}
              label={unit === "next_game" ? p.expiresNextGame : format(duration, { count: remaining })}
            />
          )}
        </span>
      </span>
    </button>
  );
}

/** Instance IDs distinguish copies of the same item with different charges. */
export function InventorySlots({
  items, statuses, selectedId, onSelect, peer,
}: {
  items: ItemSlotRow[];
  peer?: { itemsHidden: boolean };
  statuses: EffectSlotRow[];
  selectedId?: string;
  onSelect: (id: string) => void;
}) {
  const { t } = useI18n();
  const p = t.iee.panel;
  const empty = !items.length && !statuses.length;
  return (
    <div className="grid min-w-0 content-start gap-3 @min-[28rem]:grid-cols-2">
      {(["item", "effect"] as const).map((kind) => {
        const carried = kind === "item";
        const Icon = carried ? CubeIcon : SparklesIcon;
        const hidden = carried && peer?.itemsHidden;
        const count = carried ? items.length : statuses.length;
        const heading = carried ? p.heading : p.statusesHeading;
        return (
          <section key={kind} aria-label={heading} className="min-w-0">
            <div className="mb-1.5 flex flex-wrap items-center gap-2">
              <Icon className="size-4 text-amber" aria-hidden />
              <h2 className="font-display text-sm uppercase tracking-widest">{heading}</h2>
              {!hidden && <span className="ammo-counter ml-auto text-xs text-dim">{count}</span>}
            </div>
            {hidden || count === 0 ? (
              <div className={`flex items-center gap-2 text-sm leading-tight text-dim ${empty ? "border border-dashed border-dim/35 bg-background/40 p-3 @min-[28rem]:min-h-36 @min-[28rem]:flex-col @min-[28rem]:justify-center @min-[28rem]:text-center" : ""}`}>
                <span aria-hidden className={`grid size-8 shrink-0 place-items-center border border-dim/40 bg-black/25 ${carried ? SQUARE_CLIP : HEX_CLIP} ${empty ? "@min-[28rem]:size-14" : ""}`}>
                  <Icon className="size-1/2 text-dim/65" />
                </span>
                {hidden ? p.peer.hidden : carried ? (peer ? p.peer.empty : p.empty) : (peer ? p.peer.noEffects : p.statusesEmpty)}
              </div>
            ) : carried ? (
              <ul className="grid max-h-56 grid-cols-[repeat(auto-fill,minmax(4.5rem,1fr))] gap-1.5 overflow-y-auto p-1">
                {items.map((row) => (
                  <li key={row.id} className="min-w-0">
                    <ItemSlot row={row} selected={selectedId === row.id} onSelect={() => onSelect(row.id)} />
                  </li>
                ))}
              </ul>
            ) : (
              <ul className="grid max-h-48 gap-1.5 overflow-y-auto p-1">
                {statuses.map((row) => (
                  <li key={row.id} className="min-w-0">
                    <EffectSlot row={row} selected={selectedId === row.id} onSelect={() => onSelect(row.id)} />
                  </li>
                ))}
              </ul>
            )}
          </section>
        );
      })}
    </div>
  );
}
