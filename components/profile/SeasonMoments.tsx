import { ArrowRightIcon, BoltIcon, CheckIcon, FlagIcon, MapPinIcon, SparklesIcon } from "@heroicons/react/24/outline";
import Image from "next/image";
import Link from "next/link";

import type { Dictionary } from "@/lib/i18n/dictionaries";
import { format } from "@/lib/i18n/format";
import type { SeasonMoments as Moments } from "@/lib/modules/player/service/season-moments";

type Props = {
  moments: Moments;
  labels: Dictionary["profile"]["memory"];
  slug: string;
  mode: "active" | "inactive" | "memory";
};

/** Personal goals stay independent of position, ranking and the ordinary turn rewards. */
export function SeasonMoments({ moments, labels, slug, mode }: Props) {
  const { count, afterDrop, highlights } = moments;
  const s = labels.moments;
  const target = mode === "active" ? [1, 3, 5].find((goal) => goal > count) : undefined;
  if (!target && !count) return null;
  const Heading = mode === "memory" ? "h4" : "h2";

  return (
    <section aria-label={s.heading} className={mode === "memory" ? "space-y-3" : "hud-card space-y-3 p-4"}>
      <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2">
        <Heading className="flex items-center gap-2 font-display text-sm uppercase tracking-wider">
          <SparklesIcon className="size-4 text-amber" aria-hidden />{s.heading}
        </Heading>
        {target ? (
          <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
            <p className="text-base leading-tight">{format(s.goal, { count, target })}</p>
            <div className="flex w-20 gap-1" aria-hidden>
              {Array.from({ length: target }, (_, i) => (
                <span key={i} className={`h-2 flex-1 ${i < count ? "bg-military" : "border border-dim/60 bg-black/40"}`} />
              ))}
            </div>
          </div>
        ) : (
          <p className="flex items-center gap-1.5 text-base text-emerald-300">
            <CheckIcon className="size-4" aria-hidden />{format(s.total, { count })}
          </p>
        )}
      </div>
      {afterDrop && mode === "active" && !highlights.some((game) => game.comeback) && (
        <p className="border-l-2 border-amber/60 pl-3 text-base leading-tight text-zinc-300">{s.returnHint}</p>
      )}
      {highlights.length > 0 && (
        <ul className="grid gap-2 sm:grid-cols-[repeat(auto-fit,minmax(18rem,1fr))]">
          {highlights.map(({ title, coverUrl, first, comeback, advance }, i) => (
            <li key={i} className="flex min-w-0 items-center gap-3 border border-military/40 bg-military/5 p-2">
              {coverUrl ? (
                <Image unoptimized src={coverUrl} alt="" width={40} height={52} className="h-[52px] w-10 shrink-0 object-cover" />
              ) : (
                <div className="grid h-[52px] w-10 shrink-0 place-items-center bg-military/20 text-emerald-300">
                  <FlagIcon className="size-5" aria-hidden />
                </div>
              )}
              <div className="min-w-0 leading-tight [overflow-wrap:anywhere]">
                <p className="text-base font-semibold">{title ?? labels.removed}</p>
                <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-base text-emerald-300">
                  {first && <span>{s.first}</span>}
                  {comeback && <span className="inline-flex items-center gap-1">
                    <BoltIcon className="size-4 shrink-0" aria-hidden />{s.comeback}
                  </span>}
                  {advance && (
                    <Link prefetch={false} href={`/seasons/${encodeURIComponent(slug)}/board?cell=${advance.to}#adventure-map`}
                      className="inline-flex min-h-11 flex-wrap items-center gap-x-2 text-amber hover:underline">
                      <span>{format(s.advance, { distance: advance.to - advance.from })}</span>
                      <span aria-hidden className="inline-flex items-center gap-1 font-mono text-sm">
                        #{advance.from}<ArrowRightIcon className="size-3.5" />#{advance.to}<MapPinIcon className="size-4" />
                      </span>
                      <span className="sr-only">{format(labels.move, advance)}. {labels.openMap}</span>
                    </Link>
                  )}
                </div>
              </div>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
