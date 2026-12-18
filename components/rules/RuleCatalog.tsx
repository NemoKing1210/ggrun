"use client";

import { useState } from "react";
import { MagnifyingGlassIcon } from "@heroicons/react/24/outline";

import { EntryDescription } from "@/components/iee/EntryDescription";
import { IeeArtTile } from "@/components/iee/IeeArtTile";
import { Badge } from "@/components/ui/Badge";
import { Input } from "@/components/ui/Input";
import type { EntryView, Rarity, SeasonPoolSlot } from "@/lib/engine";
import { useI18n } from "@/lib/i18n/client";
import { format } from "@/lib/i18n/format";

type CatalogRow = Pick<EntryView, "kind" | "glyph" | "art"> & {
  key: string;
  name: string;
  description: string;
  polarity: SeasonPoolSlot["polarity"];
  rarity: Rarity;
};

function normalize(value: string) {
  return value.trim().toLowerCase().replaceAll("ё", "е");
}

export function RuleCatalog({ rows }: { rows: CatalogRow[] }) {
  const { t } = useI18n();
  const rt = t.rules;
  const [query, setQuery] = useState("");
  const words = normalize(query).split(/\s+/);
  const matches = rows.filter((row) => {
    const text = normalize(`${row.name} ${row.description} ${rt.ieeRarity[row.rarity]} ${row.kind === "item" ? rt.ieeKindItem : rt.ieeKindEffect}`);
    return words.every((word) => text.includes(word));
  });

  return (
    <div className="mt-4">
      <div className="flex flex-wrap gap-2">
        <label className="relative min-w-0 flex-1 basis-64">
          <MagnifyingGlassIcon className="pointer-events-none absolute left-3 top-1/2 z-10 size-5 -translate-y-1/2 text-dim" aria-hidden />
          <Input type="search" aria-label={rt.search} placeholder={rt.search} className="min-h-11 !pl-10 !text-base"
            value={query} onChange={(event) => setQuery(event.target.value)} />
        </label>
        {query && <button className="hud-btn min-h-11" type="button" onClick={() => setQuery("")}>{rt.clear}</button>}
      </div>
      <p role="status" className="mt-2 text-base text-zinc-300">
        {matches.length ? format(rt.matchCount, { count: matches.length }) : rt.noMatches}
      </p>
      <div className="mt-3 grid gap-4 sm:grid-cols-2">
        {(["positive", "negative"] as const).map((polarity) => {
          const list = matches.filter((row) => row.polarity === polarity);
          if (!list.length && query) return null;
          const positive = polarity === "positive";
          return (
            <section key={polarity} className="min-w-0">
              <h4 className="font-display text-sm uppercase tracking-wide text-zinc-300">
                {positive ? rt.ieePositive : rt.ieeNegative} <span className="ammo-counter ml-1">{list.length}</span>
              </h4>
              {!list.length && <p className="mt-2 text-base text-dim">{rt.ieeNoneInPool}</p>}
              <ul className="mt-2 grid gap-2">
                {list.map((row) => (
                  <li key={row.key} className="border border-dim/20 bg-background/40 p-3 [overflow-wrap:anywhere]">
                    <div className="flex flex-wrap items-center gap-2">
                      <IeeArtTile entryKey={row.key} kind={row.kind} glyph={row.glyph} art={row.art} polarity={polarity} size="sm" />
                      <span className="font-display uppercase tracking-wide text-zinc-100">{row.name}</span>
                      <Badge variant={positive ? "military" : "danger"}>{rt.ieeRarity[row.rarity]}</Badge>
                      <span className="ml-auto font-mono text-[10px] uppercase tracking-widest text-dim">
                        {row.kind === "item" ? rt.ieeKindItem : rt.ieeKindEffect}
                      </span>
                    </div>
                    <EntryDescription>{row.description}</EntryDescription>
                  </li>
                ))}
              </ul>
            </section>
          );
        })}
      </div>
    </div>
  );
}
