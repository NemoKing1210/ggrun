"use client";

import { CheckIcon, TrophyIcon } from "@heroicons/react/24/outline";
import Image from "next/image";
import { stepsToCross } from "@/lib/engine/board/forks";
import type { RouteChapter } from "@/lib/engine/board/milestones";
import { useI18n } from "@/lib/i18n/client";
import { format } from "@/lib/i18n/format";
import { landscapes } from "../adventure/layout";
import { ChapterStamp } from "../ChapterStamp";
import type { RouteMilestones } from "@/lib/modules/season/repository/milestones";

export type { RouteMilestones };

/** Before a crossing the local category is a preference. Only the actual offer confirms it. */
export function ChapterLandmark({ chapter, trackHint }: {
  chapter: RouteChapter;
  trackHint?: "preferred" | "featured";
}) {
  const { t } = useI18n();
  const m = t.board.milestones;
  const landscape = landscapes[chapter.theme][chapter.slot];
  return (
    <div className="flex min-w-0 items-center gap-3 py-1">
      <Image unoptimized src={`/adventure/${landscape}.webp`} alt="" width={128} height={72}
        className="h-14 w-20 shrink-0 border border-dim/40 object-cover sm:h-[72px] sm:w-32" />
      <div className="min-w-0 text-base leading-tight [overflow-wrap:anywhere]">
        <p className="font-display font-semibold uppercase tracking-wide">{t.board.adventure.landscapes[landscape]}</p>
        <p className="italic text-zinc-400">{m.scenes[landscape]}</p>
        {trackHint && (
          <p className="mt-1 text-zinc-200">{format(m[trackHint], { track: t.iee.challengeTracks[chapter.track] })}</p>
        )}
      </div>
    </div>
  );
}

/** Reached checkpoints come from confirmed turns. A player's position can change independently. */
export function MilestoneStrip({ milestones, position, size = 0, crossroads, onLocate }: {
  milestones?: RouteMilestones;
  position?: number;
  size?: number;
  crossroads?: boolean;
  onLocate?: (n: number) => void;
}) {
  const { t } = useI18n();
  const m = t.board.milestones;
  if (!milestones?.positions.length) return null;
  const points = [...milestones.positions].sort((a, b) => a - b);
  const reached = new Set(position === undefined ? [] : milestones.reached);
  const count = points.filter((n) => reached.has(n)).length;
  const next = points.find((n) => position !== undefined && n > position && !reached.has(n));
  const nextChapter = milestones.chapters?.find((chapter) => chapter.position === next);

  return (
    <section aria-label={m.heading} className="flex flex-wrap items-center gap-x-4 gap-y-2 border-y border-dim/25 bg-[#20211d] px-3 py-2.5">
      <div className="min-w-0 flex-[1_1_26rem] space-y-1">
        <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
          <h3 className="font-display text-sm uppercase tracking-wide">{m.heading}</h3>
          {position !== undefined && <span className="font-mono text-xs text-zinc-300">
            {format(m.progress, { count, total: points.length })}
          </span>}
        </div>
        {position !== undefined && next !== undefined && (
          <>
            <p className="text-base font-semibold leading-tight text-amber">{format(m.next, {
              n: next, distance: stepsToCross({ size, loop: false, crossroads }, position, next),
            })}</p>
            {nextChapter && <ChapterLandmark chapter={nextChapter} trackHint="preferred" />}
            <p className="text-base leading-tight text-zinc-300">{m.reward}</p>
          </>
        )}
        {count === points.length && <p className="text-base leading-tight text-emerald-300">{m.complete}</p>}
      </div>
      <ol className={milestones.chapters?.length ? "flex min-w-0 flex-[1_1_19rem] gap-1.5" : "flex flex-wrap gap-1.5"}>
        {points.map((n) => {
          const done = reached.has(n);
          const Icon = done ? CheckIcon : TrophyIcon;
          const chapter = milestones.chapters?.find((entry) => entry.position === n);
          const name = chapter && t.board.adventure.landscapes[landscapes[chapter.theme][chapter.slot]];
          const checkpoint = format(done ? m.reached : m.point, { n });
          const stamped = done && chapter?.stamped;
          const label = name ? format(m.landmark, {
            checkpoint, name: stamped ? format(m.stamp, { name }) : name,
          }) : checkpoint;
          const tone = done ? "!border-military !bg-military/10 !text-emerald-300"
            : n === next ? "!border-amber !bg-amber/10 !text-amber" : "!border-dim/40 !text-zinc-300";
          const plaque = name ? "h-full w-full flex-wrap justify-center gap-y-1 !px-1" : "";
          const content = <>
            {stamped ? <ChapterStamp chapter={chapter} /> : <Icon className="size-4" aria-hidden />}
            <span aria-hidden>#{n}</span>
            {name && <span aria-hidden className="w-full text-center font-display text-sm leading-tight tracking-normal [overflow-wrap:anywhere]">{name}</span>}
            <span className="sr-only">{label}</span>
          </>;
          return (
            <li key={n} className={name ? "min-w-0 flex-1" : undefined}>
              {onLocate ? (
                <button type="button" title={label} onClick={() => onLocate(n)}
                  className={`hud-btn inline-flex min-h-11 items-center gap-1 font-mono text-sm ${name ? plaque : "!px-2"} ${tone}`}>
                  {content}
                </button>
              ) : (
                <span className={`inline-flex items-center gap-1 border px-2 py-1 font-mono text-sm ${plaque} ${tone}`}>{content}</span>
              )}
            </li>
          );
        })}
      </ol>
    </section>
  );
}
