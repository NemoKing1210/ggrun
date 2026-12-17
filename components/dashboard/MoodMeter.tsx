"use client";

import { useI18n } from "@/lib/i18n/client";
import type { EntryView } from "@/lib/engine";

export const MOODS = ["misery", "sad", "neutral", "happy", "bliss"] as const;
export type Mood = (typeof MOODS)[number];

/** Only effects in force affect mood, regardless of what's in the bag. */
export function effectMood(statuses: readonly { view: EntryView }[]) {
  const positive = statuses.filter((row) => row.view.polarity === "positive").length;
  const negative = statuses.length - positive;
  const mood = MOODS[Math.max(0, Math.min(4, positive - negative + 2))]!;
  return { mood, positive, negative };
}

export function MoodMeter({ mood, positive, negative }: { mood: Mood; positive: number; negative: number }) {
  const { t } = useI18n();
  const p = t.iee.panel;
  return (
    <div className="min-w-0">
      <div className="font-mono text-[11px] uppercase tracking-widest text-dim">{p.condition}</div>
      <div className="font-display text-base uppercase tracking-wide [overflow-wrap:anywhere] @min-[22rem]:text-2xl" aria-live="polite">
        {p.moods[mood]}
      </div>
      <div className="mt-1 flex items-center gap-2">
        <span className="font-mono text-sm text-red-300" title={p.negativeEffects}>
          <span className="sr-only">{p.negativeEffects} </span>−{negative}
        </span>
        <div
          role="meter"
          aria-label={p.condition}
          aria-valuemin={-2}
          aria-valuemax={2}
          aria-valuenow={MOODS.indexOf(mood) - 2}
          aria-valuetext={p.moods[mood]}
          className="grid min-w-0 flex-1 grid-cols-5 items-center gap-1"
        >
          {MOODS.map((value, index) => (
            <span
              key={value}
              className={`${index < 2 ? "bg-danger" : index > 2 ? "bg-military" : "bg-zinc-300"} ${value === mood ? "h-3 outline outline-offset-1 outline-foreground" : "h-2 opacity-45"}`}
            />
          ))}
        </div>
        <span className="font-mono text-sm text-[#bece91]" title={p.positiveEffects}>
          <span className="sr-only">{p.positiveEffects} </span>+{positive}
        </span>
      </div>
      <p className="mt-1 hidden text-sm leading-tight text-zinc-300 @min-[22rem]:block">{p.balanceHint}</p>
    </div>
  );
}
