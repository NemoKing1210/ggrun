"use client";

import Link from "next/link";
import { ChatBubbleLeftRightIcon, LightBulbIcon, UserGroupIcon } from "@heroicons/react/24/outline";

import { openChatDraft } from "@/components/chat/draft";
import { useI18n } from "@/lib/i18n/client";
import { format } from "@/lib/i18n/format";
import type { GamePeer } from "@/lib/modules/player/repository/game-tips";

function Peer({ peer }: { peer: GamePeer }) {
  const { t } = useI18n();
  const c = t.core.dashboard.company;
  const name = peer.displayName || peer.username;
  return (
    <li className="min-w-0 border-l-2 border-dim/30 pl-3 [overflow-wrap:anywhere]">
      <div className="flex flex-wrap items-baseline gap-x-3">
        <Link className="font-medium text-amber hover:underline" href={`/players/${encodeURIComponent(peer.username)}`}>{name}</Link>
        <span className="text-sm text-zinc-300">{peer.passed ? c.passed : c.assigned}</span>
      </div>
      {peer.tip && <details className="mt-1">
        <summary className="cursor-pointer text-amber">
          <LightBulbIcon className="mr-1 inline size-4" aria-hidden />
          {format(c.reveal, { name })}
        </summary>
        <p dir="auto" className="mt-1 whitespace-pre-wrap border border-dim/20 bg-background/60 p-2 text-base">{peer.tip}</p>
      </details>}
    </li>
  );
}

/** Match by the current assignment only. An open game is not a presence signal. */
export function GameCompany({ peers, title }: { peers: readonly GamePeer[]; title: string }) {
  const { t } = useI18n();
  if (!peers.length) return null;
  const c = t.core.dashboard.company;
  const sorted = [...peers].sort((a, b) => Number(!!b.tip) - Number(!!a.tip));
  const row = (peer: GamePeer) => <Peer key={peer.username} peer={peer} />;
  return (
    <section aria-label={c.title} className="mt-4 min-w-0 space-y-3 border-t border-dim/25 pt-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h3 className="flex items-center gap-2 font-display text-sm uppercase tracking-wide">
          <UserGroupIcon className="size-5 shrink-0 text-amber" aria-hidden />{c.title}
        </h3>
        <button type="button" className="hud-btn inline-flex min-h-11 items-center gap-2 text-sm"
          onClick={() => openChatDraft(format(c.askDraft, { title }))}>
          <ChatBubbleLeftRightIcon className="size-4 shrink-0 text-amber" aria-hidden />{c.ask}
        </button>
      </div>
      <ul className="grid gap-3 sm:grid-cols-2">{sorted.slice(0, 2).map(row)}</ul>
      {sorted.length > 2 && <details>
        <summary className="cursor-pointer text-amber">{format(c.more, { count: sorted.length - 2 })}</summary>
        <ul className="mt-2 grid gap-3 sm:grid-cols-2">{sorted.slice(2).map(row)}</ul>
      </details>}
    </section>
  );
}
