"use client";

import { CheckIcon, UserGroupIcon } from "@heroicons/react/24/outline";
import { useI18n } from "@/lib/i18n/client";
import { format } from "@/lib/i18n/format";
import type { LighthouseProgress } from "@/lib/modules/season/service/lighthouse";

/** The same headland at dusk and after the runners light the tower. */
function Headland({ lit }: { lit: boolean }) {
  return (
    <svg viewBox="0 0 96 68" aria-hidden className="w-20 shrink-0 sm:w-24">
      <path fill="#161c1d" d="M6 0h90v62l-6 6H0V6Z" />
      <path fill="#374342" d="m0 43 12-6 9 2 17-8 16 6 6-2 14 6 10-6 12 4v13H0Z" />
      <path fill="#526464" d="M0 46h96v16l-6 6H0Z" />
      <path stroke="#98abaa" strokeWidth="2" d="M0 50h20m62 1h14M5 56h9m62 3h12M7 64h21m34 0h9" />
      {lit && (
        <g fill="#f2a900">
          <path opacity=".5" d="M44 16 0 6v26l44-12Zm8 0L96 6v26L52 20Z" />
          <path fill="#ffe2a1" d="M44 17 0 14v8l44-3Zm8 0 44-3v8l-44-3Z" />
          <path d="m23 4 1 3 3 1-3 1-1 3-1-3-3-1 3-1Zm45 22 1 4 4 1-4 1-1 4-1-4-4-1 4-1ZM80 3h2v2h-2ZM11 31h2v2h-2Z" />
        </g>
      )}
      <path fill="#191c18" d="m12 60 14-9 5-7 21-1 13 5 5 7 11 5Z" />
      <path fill="#79815b" d="m22 54 9-10 21-1 13 5-21 1Z" />
      <path fill="#e6e1d3" d="M42 22h12l4 25H38Z" />
      <path fill="#b14b37" d="m41 28 14-3 1 6-16 4Zm-2 12 18-4 1 6-20 4Z" />
      <path fill="#171914" opacity=".3" d="M50 22h4l4 25h-8Z" />
      <path fill="#151714" d="M46 41h4v6h-4Zm-8-20h20v3H38Zm3-8h14v8H41Z" />
      <path fill={lit ? "#ffe2a1" : "#627170"} d="M43 14h10v7H43Z" />
      <path fill={lit ? "#fff" : "#3d494b"} d="M46 14h4v7h-4Z" />
      <path fill={lit ? "#f2a900" : "#b14b37"} d="M39 13l9-7 9 7Z" />
      {lit && <path stroke="#ffe2a1" strokeWidth="2" d="M31 53h10m3 4h16m-28 6h20" />}
    </svg>
  );
}

export function Lighthouse({ progress, participant }: {
  progress?: LighthouseProgress;
  participant: boolean;
}) {
  const { t } = useI18n();
  if (!progress) return null;
  const { contributors, target, contributed, lit } = progress;
  const m = t.board.lighthouse;
  const counts = { count: contributors, target };

  return (
    <section aria-label={m.heading} className={`hud-card flex flex-wrap items-center gap-x-5 gap-y-2 px-3 py-2 ${lit ? "!border-amber/60 !bg-amber/10" : ""}`}>
      <div className="flex min-w-0 flex-[1_1_21rem] items-center gap-3">
        <Headland lit={lit} />
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center justify-between gap-x-2 gap-y-1">
            <h3 className={`font-display text-sm uppercase tracking-wide ${lit ? "text-amber" : ""}`}>{lit ? m.lit : m.heading}</h3>
            <span aria-hidden className="inline-flex items-center gap-1.5 whitespace-nowrap font-mono text-sm text-amber">
              <UserGroupIcon className="size-4" />{format(m.count, counts)}
            </span>
          </div>
          <div role="progressbar" aria-label={m.heading} aria-valuetext={format(m.progress, counts)}
            aria-valuenow={Math.min(contributors, target)} aria-valuemax={target} className="mt-1.5 h-1.5 bg-black/50">
            <div className="h-full bg-amber" style={{ width: `${Math.min(100, contributors / target * 100)}%` }} />
          </div>
        </div>
      </div>
      <div className="min-w-0 flex-[2_1_22rem] space-y-1 text-base leading-tight">
        <p className="text-zinc-300">{participant && !contributed ? m.join : m.rule}</p>
        {participant && contributed && (
          <p className="flex items-center gap-1.5 font-semibold text-emerald-300">
            <CheckIcon aria-hidden className="size-4 shrink-0" />{m.contributed}
          </p>
        )}
      </div>
    </section>
  );
}
