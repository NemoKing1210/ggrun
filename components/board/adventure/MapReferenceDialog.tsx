"use client";

import Link from "next/link";
import { ArrowRightIcon, BookOpenIcon, XMarkIcon } from "@heroicons/react/24/outline";
import { PeerInventoryButton, PeerInventoryView, peerPanelClassName } from "@/components/dashboard/PeerInventoryButton";
import { IeeArtTile } from "@/components/iee/IeeArtTile";
import { AvatarBadge } from "@/components/ui/AvatarBadge";
import { Modal } from "@/components/ui/Modal";
import { PresenceAvatar } from "@/components/ui/Presence";
import type { BoardObjectView } from "@/lib/engine/types";
import { useI18n } from "@/lib/i18n/client";
import { format } from "@/lib/i18n/format";
import { CellTypeIcon } from "../CellTypeIcon";
import { CELL_THEME } from "../cell-theme";
import type { AdventureCell, AdventurePlayer, Landscape } from "./layout";

export type MapReferenceTarget =
  | { kind: "landmark"; landscape: Landscape; from: number; to: number }
  | { kind: "players"; position: number; peerId?: string }
  | { kind: "objects"; position: number }
  | { kind: "guide" };

type Props = {
  target: MapReferenceTarget | null;
  onClose: () => void;
  cells: readonly AdventureCell[];
  players: readonly AdventurePlayer[];
  objects: readonly BoardObjectView[];
  loop: boolean;
  rulesHref: string;
  field?: boolean;
  preview?: boolean;
};

const subheading = "mb-2 font-display text-sm font-semibold uppercase tracking-wide text-foreground";

export function MapObjectList({ objects }: { objects: readonly BoardObjectView[] }) {
  const { t, locale } = useI18n();
  if (!objects.length) return <p className="text-sm text-dim">{t.board.reference.emptyObjects}</p>;
  return (
    <>
      <p className="mb-3 text-sm leading-relaxed text-dim">{t.board.cell.objectHint}</p>
      <ul className="divide-y divide-dim/30 border-y border-dim/30">
        {objects.map((object) => (
          <li key={object.instanceId} className="flex items-start gap-3 py-3">
            <IeeArtTile kind="item" entryKey={object.key} glyph={object.glyph} art={object.art} polarity={object.polarity} size="sm" />
            <div className="min-w-0 break-words">
              <h4 className="font-semibold text-foreground">{object.name[locale] || object.name.ru}</h4>
              <p className="mt-1 whitespace-pre-line text-sm leading-relaxed">{object.ruleText[locale] || object.ruleText.ru}</p>
              {object.owner ? (
                <Link href={`/players/${encodeURIComponent(object.owner.username)}`} className="mt-2 inline-block text-xs text-amber hover:underline">
                  {format(t.board.cell.objectBy, { name: object.owner.displayName || object.owner.username })}
                </Link>
              ) : <p className="mt-2 text-xs text-dim">{t.board.cell.objectByGone}</p>}
            </div>
          </li>
        ))}
      </ul>
    </>
  );
}

function MapPlayerDetails({ player }: { player: AdventurePlayer }) {
  const { t } = useI18n();
  const game = player.currentGame;
  const title = game?.title || t.board.live.unknownGame;
  return (
    <>
      <div className="flex flex-wrap gap-x-3 text-xs text-dim">
        {player.status && <span>{t.core.playerStatuses[player.status]}</span>}
        {player.balancePoints != null && <span>{t.board.cell.balance} · {player.balancePoints}</span>}
        {!!player.streakPass && <span>{t.board.cell.streakPass} · {player.streakPass}</span>}
        {!!player.streakDrop && <span>{t.board.cell.streakDrop} · {player.streakDrop}</span>}
      </div>
      {game ? (
        <div className="mt-2">
          <p className="font-mono text-[10px] uppercase tracking-wide text-dim">{t.board.roster.colGame}</p>
          {game.description || game.platform || game.genres.length ? (
            <details className="mt-0.5">
              <summary className="cursor-pointer py-1 text-sm font-semibold text-amber">{title}</summary>
              <div className="space-y-2 border-l-2 border-amber/50 pl-3 text-sm leading-relaxed">
                {(game.platform || game.genres.length > 0) && <p className="text-xs text-dim">{[game.platform, ...game.genres].filter(Boolean).join(" · ")}</p>}
                {game.description && <p className="whitespace-pre-line">{game.description}</p>}
              </div>
            </details>
          ) : <p className="text-sm">{title}</p>}
        </div>
      ) : game === null && <p className="mt-2 text-xs text-dim">{t.board.roster.colGame} {t.board.roster.noGame}</p>}
    </>
  );
}

export function MapPlayerList({ players }: { players: readonly AdventurePlayer[] }) {
  const { t, locale } = useI18n();
  if (!players.length) return <p className="text-sm text-dim">{t.board.cell.nobody}</p>;
  return (
    <ul className="divide-y divide-dim/30 border-y border-dim/30">
      {players.map((player) => {
        const name = player.displayName || player.username;
        const profile = `/players/${encodeURIComponent(player.username)}`;
        return (
          <li key={player.seasonPlayerId} className="flex items-start gap-3 py-3">
            {player.lastSeenAt === undefined
              ? <AvatarBadge name={name} seed={player.username} src={player.avatarUrl} className="shrink-0" />
              : <PresenceAvatar username={player.username} displayName={name} avatarUrl={player.avatarUrl}
                  lastSeenAt={player.lastSeenAt} locale={locale} href={profile} size="sm" />}
            <div className="min-w-0 flex-1 break-words">
              <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1">
                <Link href={profile} className="min-w-0 font-semibold text-amber hover:underline">
                  {name}
                </Link>
                {player.canInspectInventory && <PeerInventoryButton player={player} />}
              </div>
              <MapPlayerDetails player={player} />
            </div>
          </li>
        );
      })}
    </ul>
  );
}

export function MapReferenceDialog({ target, onClose, cells, players, objects, loop, rulesHref, field, preview }: Props) {
  const { t } = useI18n();
  const { reference, adventure } = t.board;
  // Follow the selected participant across live updates, even if a different player takes the stop.
  const peer = target?.kind === "players" && target.peerId
    ? players.find((player) => player.seasonPlayerId === target.peerId && player.canInspectInventory)
    : undefined;
  let title: string = reference.guide;
  if (target?.kind === "landmark") title = adventure.landscapes[target.landscape];
  if (target?.kind === "objects") title = format(reference.objectsButton, { n: target.position });
  if (target?.kind === "players") title = peer
    ? format(t.iee.panel.peer.title, { name: peer.displayName || peer.username })
    : format(reference.playersButton, { n: target.position });

  return (
    <Modal open={target !== null} onClose={onClose} labelledBy={title} panelClassName={peer ? peerPanelClassName : undefined}>
      {peer ? (
        <PeerInventoryView key={peer.seasonPlayerId} player={peer} title={title} onClose={onClose}>
          <div className="mb-3 break-words"><MapPlayerDetails player={peer} /></div>
        </PeerInventoryView>
      ) : target && <>
        <header className="mb-4 flex items-start justify-between gap-3">
          <h3 className="min-w-0 break-words font-display text-xl uppercase tracking-wide">{title}</h3>
          <button type="button" onClick={onClose} aria-label={t.core.dashboard.close} className="hud-btn inline-grid min-h-11 min-w-11 shrink-0 place-items-center">
            <XMarkIcon className="size-4" aria-hidden />
          </button>
        </header>
        {target.kind === "objects" && <MapObjectList objects={objects.filter((object) => object.cell === target.position)} />}
        {target.kind === "players" && <MapPlayerList players={players.filter((player) => player.position === target.position)} />}
        {target.kind === "landmark" && <>
          <div aria-hidden="true" className="mb-3 h-28 border border-dim/30 bg-cover bg-center sm:h-36"
            style={{ backgroundImage: `url("/adventure/${target.landscape}.webp")` }} />
          <p className="text-sm leading-relaxed">{reference.landscapes[target.landscape]}</p>
          <h4 className={`mt-4 ${subheading}`}>{reference.sectorStops}</h4>
          <ul className="grid gap-1.5 sm:grid-cols-2">
            {cells.filter((cell) => cell.position >= target.from && cell.position <= target.to).map((cell) => (
              <li key={cell.position} className="flex min-w-0 items-center gap-2 text-sm">
                <span className={`inline-flex items-center gap-1 border px-1.5 py-0.5 font-mono text-xs ${CELL_THEME[cell.cellType].box}`}>
                  <CellTypeIcon type={cell.cellType} className="size-3.5" />{cell.position}
                </span>
                <span className="break-words">{t.core.cellTypes[cell.cellType]}{cell.label && <> · {cell.label}</>}</span>
              </li>
            ))}
          </ul>
        </>}
        {target.kind === "guide" && <>
          <h4 className={subheading}>{reference.flow}</h4>
          <p className="text-sm leading-relaxed">{reference.flowText} {loop ? t.rules.loopHintActive : t.rules.loopHintLinear}</p>
          <h4 className={`mt-4 ${subheading}`}>{reference.markers}</h4>
          <p className="text-sm leading-relaxed">{field ? t.board.field.guide : reference.markersText}</p>
          <dl className="mt-3 divide-y divide-dim/25 border-y border-dim/25">
            {Array.from(new Set(cells.map((cell) => cell.cellType))).map((type) => (
              <div key={type} className="grid gap-1 py-2 sm:grid-cols-[minmax(7rem,0.6fr)_1.4fr] sm:gap-3">
                <dt className="flex items-center gap-2 text-sm font-semibold">
                  <span className={`inline-grid size-6 place-items-center border ${CELL_THEME[type].box}`}>
                    <CellTypeIcon type={type} className="size-3.5" />
                  </span>{t.core.cellTypes[type]}
                </dt>
                <dd className="text-sm leading-relaxed text-dim">{t.board.descriptions[type]}</dd>
              </div>
            ))}
          </dl>
        </>}
        <footer className="mt-4">
          {preview ? <>
            <h4 className={subheading}>{t.board.forks.route}</h4>
            <p>{t.board.forks.demoHint}</p>
            <p className="mt-2">{t.board.forks.details} {t.board.forks.rules}</p>
          </> : <Link href={rulesHref} className="inline-flex min-h-11 items-center gap-2 text-sm font-semibold text-amber hover:underline">
            <BookOpenIcon className="size-4" aria-hidden />{reference.rules}<ArrowRightIcon className="size-3.5" aria-hidden />
          </Link>}
        </footer>
      </>}
    </Modal>
  );
}
