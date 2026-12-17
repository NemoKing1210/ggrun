"use client";

import { useEffect, useState, type ComponentProps } from "react";
import { ArrowRightIcon, CubeIcon, SparklesIcon, XMarkIcon } from "@heroicons/react/24/outline";

import { SQUARE_CLIP } from "@/components/iee/IeeArtTile";
import { Modal } from "@/components/ui/Modal";
import { useI18n } from "@/lib/i18n/client";
import { InventoryPanel } from "./InventoryPanel";
import { useInventoryOverlay } from "./turn-feedback";
import { effectMood, MOODS, MoodMeter, type Mood } from "./MoodMeter";

const HEROES = ["mechanic", "pilot", "fox"] as const;
type Hero = (typeof HEROES)[number];

/** Each sheet is five 2:3 poses. The small portraits crop the same full figure. */
function Portrait({ hero, mood, full = false }: { hero: Hero; mood: Mood; full?: boolean }) {
  const { t } = useI18n();
  const p = t.iee.panel;
  return (
    <span
      role={full ? "img" : undefined}
      aria-label={full ? `${p.heroes[hero]} · ${p.moods[mood]}` : undefined}
      aria-hidden={!full}
      className={`relative block w-full overflow-hidden ${full ? "aspect-[2/3]" : "aspect-square"}`}
    >
      <span
        className={`absolute top-0 left-1/2 aspect-[2/3] -translate-x-1/2 bg-no-repeat ${full ? "w-full" : "w-[124%]"}`}
        style={{
          backgroundImage: `url(/mascots/${hero}.webp)`,
          backgroundSize: "500% 100%",
          backgroundPosition: `${MOODS.indexOf(mood) * 25}% 0`,
        }}
      />
    </span>
  );
}

/** The selection is cosmetic and local to this player on this device. */
function useInventoryHero(userId: string) {
  const key = `ggrun.inventory.hero.${userId}`;
  const [hero, setHero] = useState<Hero>(HEROES[0]);
  useEffect(() => {
    try {
      const saved = window.localStorage.getItem(key);
      setHero(HEROES.find((candidate) => candidate === saved) ?? HEROES[0]);
    } catch {
      setHero(HEROES[0]);
    }
  }, [key]);

  function choose(next: Hero) {
    setHero(next);
    try {
      window.localStorage.setItem(key, next);
    } catch { /* The in-memory choice still works with storage disabled. */ }
  }
  return { hero, choose };
}

export function InventoryLauncher({ userId, ...panel }: ComponentProps<typeof InventoryPanel> & { userId: string }) {
  const { t } = useI18n();
  const p = t.iee.panel;
  const [open, setOpen] = useState(false);
  const { hero, choose } = useInventoryHero(userId);
  useInventoryOverlay(open);
  const { positive, negative, mood } = effectMood(panel.statuses);

  return (
    <div className="@container min-w-0">
      <button
        type="button"
        aria-haspopup="dialog"
        aria-expanded={open}
        onClick={() => setOpen(true)}
        className="hud-card hud-lift group flex w-full items-center gap-3 p-2 text-left @min-[26rem]:gap-4 @min-[26rem]:pr-4"
      >
        <span className={`w-16 shrink-0 border border-amber/35 bg-background @min-[26rem]:w-18 ${SQUARE_CLIP}`}>
          <Portrait hero={hero} mood={mood} />
        </span>
        <span className="min-w-0 flex-1">
          <span className="flex flex-wrap items-baseline gap-x-3">
            <span className="font-display text-lg uppercase tracking-wider group-hover:text-amber">{p.inventory}</span>
            <span className="hidden text-sm text-zinc-300 @min-[32rem]:inline">{p.moods[mood]}</span>
          </span>
          <span className="flex flex-wrap gap-x-3 gap-y-1 text-sm text-zinc-300">
            <span className="inline-flex items-center gap-1">
              <CubeIcon className="size-4 text-amber" aria-hidden />
              {p.heading} <span className="ammo-counter text-foreground">{panel.items.length}</span>
            </span>
            <span className="inline-flex items-center gap-1">
              <SparklesIcon className="size-4 text-amber" aria-hidden />
              {p.effects} <span className="ammo-counter text-foreground">{panel.statuses.length}</span>
            </span>
          </span>
        </span>
        <span className="flex shrink-0 items-center gap-2 px-1 font-display text-sm uppercase tracking-wide text-amber">
          <span className="sr-only @min-[26rem]:not-sr-only">{p.openBag}</span>
          <ArrowRightIcon className="size-5" aria-hidden />
        </span>
      </button>

      <Modal open={open} onClose={() => setOpen(false)} labelledBy={p.inventory} panelClassName="@container max-w-6xl p-3 sm:p-5">
        <div className="sticky top-0 z-10 mb-3 flex items-center justify-between gap-3 border-b border-amber/40 bg-raised pb-2">
          <h2 className="font-display text-xl uppercase tracking-widest text-amber">{p.inventory}</h2>
          <button type="button" className="hud-btn !p-2.5" aria-label={t.core.dashboard.close} onClick={() => setOpen(false)}>
            <XMarkIcon className="size-5" aria-hidden />
          </button>
        </div>
        <div className="grid grid-cols-[minmax(0,2fr)_minmax(0,3fr)] items-center gap-3 @min-[28rem]:grid-cols-[12rem_minmax(0,1fr)] @min-[48rem]:grid-cols-[15rem_minmax(0,1fr)] @min-[48rem]:grid-rows-[auto_1fr] @min-[48rem]:items-start @min-[48rem]:gap-5">
          <figure className={`min-w-0 border border-amber/25 bg-background @min-[48rem]:row-span-2 ${SQUARE_CLIP}`}>
            <div className={`bg-[linear-gradient(#ffffff0a_1px,transparent_1px),linear-gradient(90deg,#ffffff0a_1px,transparent_1px)] bg-size-[24px_24px] ${positive > negative ? "bg-military/15" : negative > positive ? "bg-danger/15" : "bg-amber/5"}`}>
              <Portrait hero={hero} mood={mood} full />
            </div>
            <figcaption className="border-t border-amber/25 bg-amber/5 p-1 text-center font-display text-sm uppercase tracking-wider text-amber">
              {p.heroes[hero]}
            </figcaption>
          </figure>

          <div className="@container min-w-0">
            <div className="grid items-center gap-3 @min-[32rem]:grid-cols-[minmax(0,1fr)_auto] @min-[32rem]:gap-6">
              <MoodMeter mood={mood} positive={positive} negative={negative} />
              <div role="group" aria-label={p.chooseHero}>
                <div className="mb-1 font-mono text-[11px] uppercase tracking-wider text-dim">{p.chooseHero}</div>
                <div className="grid max-w-56 grid-cols-3 gap-1.5 @min-[32rem]:w-56">
                  {HEROES.map((candidate) => (
                    <button
                      type="button"
                      key={candidate}
                      aria-pressed={candidate === hero}
                      aria-label={p.heroes[candidate]}
                      title={p.heroes[candidate]}
                      onClick={() => choose(candidate)}
                      className="min-h-11 border-2 border-[#55554a] bg-background hover:border-amber/60 aria-pressed:border-amber aria-pressed:bg-amber/10"
                    >
                      <Portrait hero={candidate} mood="neutral" />
                    </button>
                  ))}
                </div>
              </div>
            </div>
          </div>
          <div className="col-span-2 min-w-0 border-t border-[#55554a] pt-4 @min-[48rem]:col-span-1">
            <InventoryPanel {...panel} />
          </div>
        </div>
      </Modal>
    </div>
  );
}
