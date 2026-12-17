"use client";

import type { ReactNode } from "react";
import { BoltIcon, FireIcon, MapPinIcon, UserIcon } from "@heroicons/react/24/outline";

import { IeeArtTile } from "@/components/iee/IeeArtTile";
import { CardMeta, PlayerEntryCard } from "@/components/iee/PlayerEntryCard";
import { Badge } from "@/components/ui/Badge";
import { useI18n } from "@/lib/i18n/client";
import { format } from "@/lib/i18n/format";
import { InventorySlots, type ItemSlotRow, type EffectSlotRow } from "./InventorySlots";

type DisplayEffect = EffectSlotRow & { castByUsername?: string | null };

/** Shared presentation only. The holder supplies their controls for an active item. */
export function InventoryContents({
  items, statuses, selected, onSelect, peer, children,
}: {
  items: ItemSlotRow[];
  statuses: DisplayEffect[];
  selected?: ItemSlotRow | DisplayEffect;
  onSelect: (id: string) => void;
  peer?: { itemsHidden: boolean };
  children?: ReactNode;
}) {
  const { t, locale } = useI18n();
  const p = t.iee.panel;
  const item = selected && "chargesLeft" in selected ? selected : null;
  const status = selected && "remaining" in selected ? selected : null;
  const negative = status?.view.polarity === "negative";
  const usage = item?.view.usage;
  const cursed = usage?.activation === "cursed";
  const passive = usage?.activation === "passive";
  const reaction = usage?.activation === "active" && usage.window === "after_dice";
  const active = item && !cursed && !passive && !reaction;
  const needsTarget = usage?.target === "other" || usage?.target === "any";

  return (
    <div className={`grid min-w-0 items-start gap-3 ${selected ? "@min-[36rem]:grid-cols-[minmax(0,0.9fr)_minmax(0,1.1fr)] @min-[57rem]:grid-cols-[minmax(0,1.35fr)_minmax(0,1fr)]" : ""}`}>
      <div className="@container min-w-0">
        <InventorySlots
          items={items}
          statuses={statuses}
          selectedId={selected?.id}
          onSelect={onSelect}
          peer={peer}
        />
      </div>

      {selected && (
        <ul className="@container min-w-0 [overflow-wrap:anywhere]" aria-live="polite">
          <PlayerEntryCard
            key={selected.id}
            frame={cursed || negative ? "border-danger/40 bg-danger/10"
              : status ? "border-military/40 bg-military/10"
                : "border-[#3d3d34] bg-[#1a1a1a]"}
            stripe={cursed || negative ? "bg-danger" : status ? "bg-military" : "bg-amber/70"}
            tile={
              <span className="hidden @min-[23rem]:contents">
                <IeeArtTile
                  entryKey={selected.view.key}
                  kind={selected.view.kind}
                  glyph={selected.view.glyph}
                  art={selected.view.art}
                  polarity={selected.view.polarity}
                  size="md"
                />
              </span>
            }
            title={selected.view.name[locale]}
            badge={status ? (
              <Badge variant={negative ? "danger" : "military"}>{t.iee.polarity[status.view.polarity]}</Badge>
            ) : (
              <Badge variant={cursed ? "danger" : passive ? "military" : "amber"}>
                {reaction ? p.reaction : cursed ? p.cursed : passive ? p.passive : t.iee.admin.usageMode.active}
              </Badge>
            )}
            description={selected.view.ruleText[locale]}
            flavor={selected.view.flavor?.[locale]}
            footer={status ? (
              "castByUsername" in status && <CardMeta icon={status.castByUsername ? UserIcon : MapPinIcon}>
                {status.castByUsername ? format(p.castBy, { name: status.castByUsername }) : p.fromCell}
              </CardMeta>
            ) : (
              <>
                {usage && active && (
                  <CardMeta icon={MapPinIcon}>{t.iee.admin.window[usage.window]}</CardMeta>
                )}
                {usage && active && needsTarget && (
                  <CardMeta icon={UserIcon}>
                    {usage.filter ? p.filter[usage.filter] : t.iee.admin.target[usage.target]}
                  </CardMeta>
                )}
                {reaction && <CardMeta icon={BoltIcon}>{p.reactionMeta}</CardMeta>}
                {(cursed || passive) && (
                  <CardMeta icon={cursed ? FireIcon : BoltIcon}>{cursed ? p.cursedMeta : p.passiveMeta}</CardMeta>
                )}
                {item && item.chargesLeft !== null && (
                  <span className="ammo-counter text-xs text-zinc-300">
                    {format(cursed || passive ? p.firesLeft : p.usesLeft, { count: item.chargesLeft })}
                  </span>
                )}
                {children}
              </>
            )}
          />
        </ul>
      )}
    </div>
  );
}
