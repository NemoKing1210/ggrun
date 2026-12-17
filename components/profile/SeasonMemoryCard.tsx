import { ArrowRightIcon, CheckIcon, FlagIcon, MapIcon, MapPinIcon, SunIcon, TrophyIcon } from "@heroicons/react/24/outline";
import Image from "next/image";
import Link from "next/link";

import type { Locale } from "@/lib/i18n/config";
import { getDictionary, type Dictionary } from "@/lib/i18n/dictionaries";
import { ChapterStamp } from "@/components/board/ChapterStamp";
import { ExpeditionArt } from "@/components/board/ExpeditionArt";
import { landscapes } from "@/components/board/adventure/layout";
import { format } from "@/lib/i18n/format";
import type { SeasonMemory } from "@/lib/modules/player/service/season-memory";
import { SeasonMoments } from "./SeasonMoments";

type Labels = Dictionary["profile"]["memory"];

function Path({ steps, labels }: { steps: SeasonMemory["steps"]; labels: Labels }) {
  return (
    <ol className="flex flex-wrap gap-1.5">
      {steps.map(({ from, to }, index) => (
        <li key={index} className="border border-dim/20 bg-black/25 px-2 py-1 font-mono text-sm">
          <span className="sr-only">{format(labels.move, { from, to })}</span>
          <span aria-hidden className="flex items-center gap-1 text-zinc-300">
            #{from}<ArrowRightIcon className="size-3.5 text-dim" /><span className="text-amber">#{to}</span>
          </span>
        </li>
      ))}
    </ol>
  );
}

function Games({ games, labels }: { games: SeasonMemory["games"]; labels: Labels }) {
  return (
    <ul className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
      {games.map(({ title, coverUrl }, index) => (
        <li key={index} className="flex min-w-0 items-center gap-3 border border-dim/15 bg-black/25 pr-3">
          {coverUrl ? (
            <Image unoptimized src={coverUrl} alt="" width={48} height={60} className="h-[60px] w-12 shrink-0 object-cover" />
          ) : (
            <span className="grid h-[60px] w-12 shrink-0 place-items-center bg-military/15 text-emerald-300">
              <CheckIcon aria-hidden className="size-5" />
            </span>
          )}
          <span className="min-w-0 text-base font-semibold leading-tight [overflow-wrap:anywhere]">{title ?? labels.removed}</span>
        </li>
      ))}
    </ul>
  );
}

export function SeasonMemoryCard({ memory, username, labels, locale }: {
  memory: SeasonMemory;
  username: string;
  labels: Labels;
  locale: Locale;
}) {
  const { runs, slug, title, position, finishedAt, steps, games, milestones, lighthouse } = memory;
  const map = (cell: number) => `/seasons/${encodeURIComponent(slug)}/board?cell=${cell}#adventure-map`;
  const Mark = finishedAt ? TrophyIcon : FlagIcon;
  const board = getDictionary(locale).board;

  return (
    <section id="season-memory" aria-labelledby="memory-title" className="hud-card mt-6 scroll-mt-24 space-y-4 p-4 sm:p-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 id="memory-title" className="font-display text-sm uppercase tracking-widest text-amber">{labels.heading}</h2>
        {runs.length > 1 && (
          <nav aria-label={labels.switchRun} className="flex min-w-0 flex-wrap gap-1.5">
            {runs.map((run) => (
              <Link key={run.slug} prefetch={false}
                href={`/players/${encodeURIComponent(username)}?run=${encodeURIComponent(run.slug)}#season-memory`}
                aria-current={run.slug === slug ? "page" : undefined}
                className="inline-flex min-h-11 min-w-0 items-center border border-dim/30 px-3 font-display text-sm uppercase tracking-wide [overflow-wrap:anywhere] hover:border-amber aria-[current=page]:border-amber aria-[current=page]:bg-amber aria-[current=page]:text-black">
                {run.title}
              </Link>
            ))}
          </nav>
        )}
      </div>
      <div className="flex flex-wrap items-center justify-between gap-3 border-y border-amber/25 bg-amber/5 p-3">
        <div className="flex min-w-0 items-center gap-3">
          <Mark aria-hidden className="size-8 shrink-0 text-amber" />
          <div className="min-w-0">
            <h3 className="font-display text-xl uppercase leading-tight tracking-wide [overflow-wrap:anywhere]">{title}</h3>
            <p className="text-base text-amber">
              {finishedAt
                ? format(labels.finish, { position, date: new Intl.DateTimeFormat(locale, { dateStyle: "medium" }).format(finishedAt) })
                : format(labels.lastCell, { position })}
            </p>
          </div>
        </div>
        <Link prefetch={false} href={map(position)} className="hud-btn inline-flex min-h-11 items-center gap-2">
          <MapIcon aria-hidden className="size-4 shrink-0" />{labels.openMap}
        </Link>
      </div>
      {memory.moments && <SeasonMoments moments={memory.moments} labels={labels} slug={slug} mode="memory" />}
      {!!memory.achievements?.length && (
        <section className="space-y-2">
          <h4 className="font-display text-sm uppercase tracking-wide text-amber">{board.expedition.heading}</h4>
          <ul className="grid gap-2 md:grid-cols-2">
            {memory.achievements.map(({ kind, position, contributed, completed }) => (
              <li key={kind}>
                <Link prefetch={false} href={map(position)}
                  className="flex h-full items-center gap-3 border border-dim/25 bg-black/20 p-2 hover:border-amber">
                  <ExpeditionArt kind={kind} completed={completed} className="w-20 shrink-0 sm:w-24" />
                  <span className="min-w-0 space-y-1 text-base leading-tight [overflow-wrap:anywhere]">
                    <span className="block font-semibold text-amber">#{position} · {board.expedition[kind].name}</span>
                    {completed && <span className="block">{board.expedition[kind].completed}</span>}
                    {contributed && <span className="block text-emerald-300">{board.expedition.contributed}</span>}
                  </span>
                </Link>
              </li>
            ))}
          </ul>
        </section>
      )}
      {!!(milestones?.reached.length || lighthouse?.lit || lighthouse?.contributed) && (
        <div className="flex flex-wrap items-center gap-x-5 gap-y-2">
          {!!milestones?.reached.length && (
            <div className="flex flex-wrap items-center gap-1.5">
              <span className="mr-1 w-full text-base sm:w-auto">{labels.checkpoints}</span>
              {milestones.reached.map((cell) => {
                const chapter = milestones.chapters?.find(({ position }) => position === cell);
                const name = chapter && board.adventure.landscapes[landscapes[chapter.theme][chapter.slot]];
                const label = name && chapter?.stamped ? format(board.milestones.stamp, { name }) : name;
                const open = format(labels.openCheckpoint, { cell });
                return (
                  <Link key={cell} prefetch={false} href={map(cell)}
                    aria-label={label ? format(board.milestones.landmark, { checkpoint: open, name: label }) : open}
                    className="inline-flex min-h-11 items-center gap-2 border border-military/50 bg-military/10 px-2 text-sm text-emerald-300 hover:border-amber hover:text-amber">
                    {chapter?.stamped ? <ChapterStamp chapter={chapter} /> : <MapPinIcon aria-hidden className="size-4" />}
                    <span className="font-mono">#{cell}</span>{label}
                  </Link>
                );
              })}
            </div>
          )}
          {lighthouse?.lit && (
            <p className="flex items-center gap-1.5 text-base font-semibold text-amber">
              <SunIcon aria-hidden className="size-5 shrink-0" />{labels.lit}
            </p>
          )}
          {lighthouse?.contributed && (
            <p className="flex items-center gap-1.5 text-base text-emerald-300">
              <CheckIcon aria-hidden className="size-4 shrink-0" />{labels.contributed}
            </p>
          )}
        </div>
      )}
      {(memory.completedChallenges.length > 0 || memory.showReviewLink) && (
        <div className="space-y-2">
          {memory.completedChallenges.length > 0 && (
            <>
              <h4 className="font-display text-sm uppercase tracking-wider text-zinc-300">{labels.challenges}</h4>
              <ul className="flex flex-wrap gap-2">
                {memory.completedChallenges.map((name, i) => (
                  <li key={i} className="inline-flex min-w-0 items-center gap-2 border border-military/50 bg-military/10 px-3 py-1.5 text-base text-emerald-300 [overflow-wrap:anywhere]">
                    <CheckIcon aria-hidden className="size-4 shrink-0" />{name}
                  </li>
                ))}
              </ul>
            </>
          )}
          {memory.showReviewLink && (
            <Link href="/dashboard#hq-challenges" className="hud-btn inline-flex min-h-11 items-center gap-2 text-sm text-amber">
              {labels.pending}<ArrowRightIcon className="size-4 shrink-0" aria-hidden />
            </Link>
          )}
        </div>
      )}
      <div>
        <h4 className="mb-2 font-display text-sm uppercase tracking-wider text-zinc-300">{labels.path}</h4>
        {steps.length ? <Path steps={steps.slice(0, 8)} labels={labels} /> : <p>{labels.noMoves}</p>}
        {steps.length > 8 && (
          <details>
            <summary className="cursor-pointer py-2.5 text-base text-amber">{labels.moreMoves}</summary>
            <Path steps={steps.slice(8)} labels={labels} />
          </details>
        )}
      </div>
      <div>
        <h4 className="mb-2 font-display text-sm uppercase tracking-wider text-zinc-300">{labels.games}</h4>
        {games.length ? <Games games={games.slice(0, 6)} labels={labels} /> : <p>{labels.noGames}</p>}
        {games.length > 6 && (
          <details>
            <summary className="cursor-pointer py-2.5 text-base text-amber">{labels.moreGames}</summary>
            <Games games={games.slice(6)} labels={labels} />
          </details>
        )}
      </div>
    </section>
  );
}
