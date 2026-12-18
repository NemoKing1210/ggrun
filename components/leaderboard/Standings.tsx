import Link from "next/link";
import { ArrowDownIcon, MapPinIcon, TrophyIcon } from "@heroicons/react/24/outline";

import { EffectBadges } from "@/components/iee/EffectBadges";
import { Badge } from "@/components/ui/Badge";
import { BotBadge } from "@/components/ui/BotBadge";
import { PresenceAvatar } from "@/components/ui/Presence";
import { StatusBadge } from "@/components/ui/status";
import type { EffectBadge } from "@/lib/engine";
import type { Locale } from "@/lib/i18n/config";
import type { Dictionary } from "@/lib/i18n/dictionaries";
import { format } from "@/lib/i18n/format";
import type { LeaderboardRow } from "@/lib/modules/season/repository/players";
import { isBotUsername } from "@/lib/shared/utils/bots";

type Runner = Pick<LeaderboardRow,
  "id" | "playerId" | "username" | "displayName" | "avatarUrl" | "lastSeenAt" | "position" |
  "balancePoints" | "streakPass" | "streakDrop" | "status"
>;

interface Props {
  rows: readonly Runner[];
  viewerId?: string;
  effects: ReadonlyMap<string, readonly EffectBadge[]>;
  seasonSlug: string;
  closed: boolean;
  boardSize: number;
  linear: boolean;
  locale: Locale;
  t: Dictionary;
}

const ranked = (row: Runner) => row.status === "active" || row.status === "finished";

function MyPlace({ rows, index, linear, t }: Pick<Props, "rows" | "linear" | "t"> & { index: number }) {
  const me = rows[index];
  if (!me || !ranked(me)) return null;
  const labels = t.leaderboard;
  const neighbours = [index - 1, index + 1].filter((i) => rows[i] && ranked(rows[i]));

  return (
    <section className="hud-card mb-4 flex flex-wrap items-center justify-between gap-3 border-amber/40 p-3 sm:p-4">
      <a href="#my-place" className="group inline-flex min-h-11 items-center gap-3 text-amber">
        <span>
          <span className="block font-display text-xs uppercase tracking-widest">{labels.myPlace}</span>
          <span className="ammo-counter text-2xl">{format(labels.rank, { rank: index + 1, total: rows.length })}</span>
        </span>
        <ArrowDownIcon className="size-5 group-hover:text-white" aria-hidden />
      </a>
      {neighbours.length > 0 && (
        <ul className="grid min-w-0 max-w-full flex-auto gap-2 sm:flex-initial sm:grid-flow-col sm:auto-cols-min">
          {neighbours.map((i) => {
            const other = rows[i];
            // Position numbers measure distance only on a single, non-looping road.
            const gap = other.position - me.position;
            const comparable = linear && me.status === "active" && other.status === "active";
            return (
              <li key={other.id} className="min-w-0">
                <a className="flex min-h-11 items-center gap-2 border-l-2 border-dim/30 px-3 hover:border-amber hover:text-amber sm:w-56"
                  href={`#place-${i + 1}`}>
                  <span className="font-mono text-dim">#{i + 1}</span>
                  <span className="min-w-0">
                    <span className="block truncate font-semibold">{other.displayName ?? other.username}</span>
                    <span className="block text-sm text-zinc-300">
                      {comparable
                        ? gap === 0 ? labels.sameCell : format(gap > 0 ? labels.ahead : labels.behind, { count: Math.abs(gap) })
                        : format(labels.cellNumber, { cell: other.position })}
                    </span>
                  </span>
                </a>
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}

/** Keep the repository's order, including finish times and ties. */
export function Standings({ rows, viewerId, effects, seasonSlug, closed, boardSize, linear, locale, t }: Props) {
  const labels = t.leaderboard;
  const mine = rows.findIndex((row) => row.playerId === viewerId);
  const slug = encodeURIComponent(seasonSlug);
  const finish = boardSize - 1;
  return (
    <>
      <MyPlace rows={rows} index={mine} linear={linear} t={t} />
      <div className="mb-3 flex flex-wrap items-start justify-between gap-x-4 gap-y-2 text-sm text-dim">
        <span>{labels.stats.total} <b className="font-mono text-amber">{rows.length}</b> · {labels.stats.boardSize} {boardSize}</span>
        <details className="max-w-xl">
          <summary className="cursor-pointer text-amber">{labels.howRanked}</summary>
          <p className="mt-1 text-base text-zinc-300">{labels.rankingRule}</p>
        </details>
      </div>
      <ol className="hud-card divide-y divide-[#48483e]" aria-label={labels.pageTitle}>
        {rows.map((row, i) => {
          const rank = i + 1;
          const isMe = i === mine;
          const first = i === 0 && ranked(row);
          const memory = closed || row.status === "finished" ? `?run=${slug}#season-memory` : "";
          const profile = `/players/${encodeURIComponent(row.username)}${memory}`;
          const percent = linear && finish > 0 ? Math.min(100, Math.max(0, Math.round(100 * row.position / finish))) : null;
          return (
            <li
              key={row.id}
              id={isMe ? "my-place" : `place-${rank}`}
              tabIndex={-1}
              className={`grid scroll-mt-24 items-center gap-x-3 gap-y-2 border-l-2 p-3 target:bg-amber/10 sm:px-4 md:grid-cols-[minmax(0,1fr)_minmax(18rem,40%)] ${isMe ? "border-l-amber bg-amber/10" : "border-l-transparent"}`}
            >
              <div className="flex min-w-0 items-center gap-2 sm:gap-3">
                <span className={`shrink-0 text-center font-mono sm:min-w-12 ${rank <= 3 && ranked(row) ? "text-amber" : "text-dim"}`}>
                  <span className="sr-only">{labels.columns.place} </span>{ranked(row) ? `#${rank}` : "—"}
                </span>
                <Link href={profile} className="group flex min-h-11 min-w-0 flex-1 items-center gap-2 hover:text-amber">
                  <PresenceAvatar username={row.username} avatarUrl={row.avatarUrl} lastSeenAt={row.lastSeenAt}
                    displayName={row.displayName} href={null} locale={locale} size="sm" />
                  <span className="min-w-0 flex-1">
                    <span className="flex flex-wrap items-center gap-x-2 gap-y-1">
                      <span className="truncate font-semibold group-hover:underline">{row.displayName ?? row.username}</span>
                      {isMe && <Badge variant="amber">{labels.you}</Badge>}
                      {isBotUsername(row.username) && <BotBadge label={t.core.common.bot} />}
                      {first && (
                        <span className="inline-flex items-center gap-1 font-display text-xs uppercase tracking-wide text-amber">
                          <TrophyIcon className="size-4" aria-hidden />{row.status === "finished" ? labels.champion : labels.stats.leader}
                        </span>
                      )}
                      <StatusBadge kind="player" status={row.status} label={t.core.playerStatuses[row.status]} />
                    </span>
                    {row.displayName && <span className="block truncate font-mono text-xs text-dim">@{row.username}</span>}
                    <EffectBadges badges={effects.get(row.id) ?? []} locale={locale} className="mt-1 max-w-full [overflow-wrap:anywhere]" />
                  </span>
                </Link>
              </div>
              <dl className="grid min-w-0 grid-cols-3 gap-2 border-t border-dim/15 pt-2 text-center md:border-t-0 md:pt-0">
                <div>
                  <dt className="font-display text-xs uppercase tracking-wide text-dim">{labels.columns.cell}</dt>
                  <dd>
                    <Link href={`/seasons/${slug}/board?cell=${row.position}#adventure-map`} prefetch={false}
                      aria-label={format(t.feed.openCell, { cell: row.position })}
                      className="inline-flex min-h-8 items-center gap-1 px-2 font-mono text-amber hover:underline">
                      <MapPinIcon className="size-4" aria-hidden />{row.position}
                    </Link>
                    {percent !== null && (
                      <div role="progressbar" aria-label={labels.progress} aria-valuenow={percent}
                        title={`${labels.progress} · ${percent}%`} className="mx-auto mt-0.5 h-1 max-w-24 bg-background">
                        <div className="h-full bg-amber" style={{ width: `${percent}%` }} />
                      </div>
                    )}
                  </dd>
                </div>
                <div>
                  <dt className="font-display text-xs uppercase tracking-wide text-dim">{labels.columns.balance}</dt>
                  <dd className="font-mono leading-8 [overflow-wrap:anywhere]">{row.balancePoints}</dd>
                </div>
                <div>
                  <dt className="font-display text-xs uppercase tracking-wide text-dim">{labels.columns.streaks}</dt>
                  <dd className="font-mono leading-8" title={labels.abbrev.passDrop}>
                    <span className="sr-only">{t.core.dashboard.statStreakPass} </span>
                    <span className="text-emerald-300">+{row.streakPass}</span>
                    <span className="text-dim"> / </span>
                    <span className="sr-only">{t.core.dashboard.statStreakDrop} </span>
                    <span className="text-red-300">−{row.streakDrop}</span>
                  </dd>
                </div>
              </dl>
            </li>
          );
        })}
      </ol>
    </>
  );
}
