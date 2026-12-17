"use client";

import { EyeIcon, UserGroupIcon } from "@heroicons/react/24/outline";

import type { AdventurePlayer } from "@/components/board/adventure/layout";
import { AvatarBadge } from "@/components/ui/AvatarBadge";
import { Badge } from "@/components/ui/Badge";
import { useI18n } from "@/lib/i18n/client";
import { format } from "@/lib/i18n/format";
import { PeerInventoryButton } from "./PeerInventoryButton";

function watchOrder(players: readonly AdventurePlayer[], self?: AdventurePlayer) {
  if (!self) return players;
  const others = players.filter((player) => player.seasonPlayerId !== self.seasonPlayerId);
  if (self.status && self.status !== "active") return [self, ...others];

  // Reserve one row on each side before a crowd on the same cell. The first
  // runner in standings order wins a tie, even as the viewer moves on the map.
  let ahead: AdventurePlayer | undefined;
  let behind: AdventurePlayer | undefined;
  const alongside: AdventurePlayer[] = [];
  for (const player of others) {
    if (player.status && player.status !== "active") continue;
    if (player.position === self.position) alongside.push(player);
    if (player.position > self.position && (!ahead || player.position < ahead.position)) ahead = player;
    if (player.position < self.position && (!behind || player.position > behind.position)) behind = player;
  }
  const nearby = new Set([ahead, behind, ...alongside].filter((player) => player !== undefined));
  return [self, ...nearby, ...others.filter((player) => !nearby.has(player))];
}

export function FieldWatch({
  players, selfId, onWatch,
}: {
  players: readonly AdventurePlayer[];
  selfId: string;
  onWatch: (seasonPlayerId: string) => void;
}) {
  const { t } = useI18n();
  const d = t.core.dashboard;
  const w = d.watch;
  const self = players.find((player) => player.seasonPlayerId === selfId);
  const rows = watchOrder(players, self);
  if (!rows.length) return null;

  return (
    <section className="hud-card @container/roster min-w-0" aria-label={w.heading}>
      <div className="flex flex-wrap items-center gap-2 border-b border-[#3d3d34] px-3 py-2.5">
        <UserGroupIcon className="size-4 text-amber" aria-hidden />
        <h2 className="font-display text-sm uppercase tracking-wide">{w.heading}</h2>
        <span className="ammo-counter text-sm text-amber">{rows.length}</span>
        <span className="ml-auto font-mono text-[10px] uppercase tracking-wide text-dim">{w.hint}</span>
      </div>
      <ul className="max-h-56 divide-y divide-[#3d3d34] overflow-y-auto bg-background/40">
        {rows.map((player) => {
          const mine = player.seasonPlayerId === selfId;
          const name = player.displayName || player.username;
          const game = player.status && player.status !== "active"
            ? t.core.playerStatuses[player.status]
            : player.currentGame ? player.currentGame.title || t.board.live.unknownGame : w.noGame;
          const gap = self && !mine ? player.position - self.position : null;
          const delta = gap === null ? null : gap > 0 ? `+${gap}` : String(gap);
          return (
            <li key={player.seasonPlayerId} className="flex items-center">
              <button
                type="button"
                title={`${w.hint} · @${player.username} · ${game}`}
                className={`group flex min-h-12 min-w-0 flex-1 items-center gap-2 px-3 py-2 text-left hover:bg-amber/10 focus-visible:-outline-offset-2 ${mine ? "bg-amber/5" : ""}`}
                onClick={() => onWatch(player.seasonPlayerId)}
              >
                <span aria-hidden className="inline-flex shrink-0">
                  <AvatarBadge name={name} seed={player.username} src={player.avatarUrl} />
                </span>
                <span className="min-w-0 flex-1">
                  <span className="flex items-center gap-1.5">
                    <span className="truncate text-base font-semibold leading-tight group-hover:text-amber">{name}</span>
                    {mine && <Badge variant="amber" className="shrink-0 px-1 py-0">{d.youHere}</Badge>}
                  </span>
                  <span className="block truncate text-sm leading-tight text-zinc-400">{game}</span>
                </span>
                <span className="flex shrink-0 flex-col items-end gap-0.5 font-mono leading-tight">
                  <span className="text-sm">
                    <span aria-hidden>{`#${player.position}`}</span>
                    <span className="sr-only">{format(t.board.adventure.cell, { n: player.position })}</span>
                  </span>
                  {delta !== null && (
                    <span className="text-xs text-zinc-400" title={format(w.gap, { n: delta })}>
                      <span aria-hidden>{delta}</span>
                      <span className="sr-only">{format(w.gap, { n: delta })}</span>
                    </span>
                  )}
                </span>
                <EyeIcon className="size-4 shrink-0 text-amber/70 group-hover:text-amber" aria-hidden />
                <span className="sr-only">{w.hint}</span>
              </button>
              {!mine && player.canInspectInventory && (
                <div className="pr-1.5"><PeerInventoryButton player={player} compact /></div>
              )}
            </li>
          );
        })}
      </ul>
    </section>
  );
}
