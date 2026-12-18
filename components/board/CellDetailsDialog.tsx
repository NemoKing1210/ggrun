"use client";

import Link from "next/link";
import { ArrowLeftIcon, ArrowRightIcon, ArrowTopRightOnSquareIcon, FlagIcon, XMarkIcon } from "@heroicons/react/24/outline";
import { Modal } from "@/components/ui/Modal";
import type { BoardObjectView } from "@/lib/engine/types";
import { useI18n } from "@/lib/i18n/client";
import { format } from "@/lib/i18n/format";
import { MapObjectList, MapPlayerList } from "./adventure/MapReferenceDialog";
import type { AdventurePlayer } from "./adventure/layout";
import { cellRule, type CellGuideSettings, type InspectableCell } from "./cell-guide";
import { CELL_THEME } from "./cell-theme";
import { CellTypeIcon } from "./CellTypeIcon";

export function CellDetailsDialog({
  cells, position, players, objects = [], settings, onChange, onClose, boardHref, goal, onGoal, onPreviewFrom,
}: {
  cells: readonly InspectableCell[];
  position: number | null;
  players: readonly AdventurePlayer[];
  objects?: readonly BoardObjectView[];
  settings?: CellGuideSettings;
  onChange: (position: number) => void;
  onClose: () => void;
  boardHref?: string;
  goal?: number | null;
  onGoal?: (position: number | null) => void;
  onPreviewFrom?: (position: number) => void;
}) {
  const { t } = useI18n();
  const index = position === null ? -1 : cells.findIndex((cell) => cell.position === position);
  const cell = cells[index];
  const labels = t.board.cell;
  const title = cell ? format(t.board.adventure.cell, { n: cell.position }) : t.board.adventure.details;
  const here = objects.filter((object) => object.cell === position);
  return (
    <Modal open={!!cell} onClose={onClose} labelledBy={title}>
      {cell && <>
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0">
            <p className="flex items-center gap-2 font-mono text-xs text-dim">
              <span className={`inline-grid size-7 place-items-center border ${CELL_THEME[cell.cellType].box}`}>
                <CellTypeIcon type={cell.cellType} className="size-4" />
              </span>
              {title} · {t.core.cellTypes[cell.cellType]}
            </p>
            <h2 className="mt-2 break-words font-display text-xl uppercase tracking-wide">{cell.label || t.core.cellTypes[cell.cellType]}</h2>
            <p className="mt-1 text-sm text-dim">{t.board.descriptions[cell.cellType]}</p>
          </div>
          <button type="button" onClick={onClose} className="hud-btn inline-grid size-11 shrink-0 place-items-center" aria-label={t.core.gameInfo.close}>
            <XMarkIcon className="size-5" aria-hidden />
          </button>
        </div>
        <CellLanding cell={cell} settings={settings} />
        {onPreviewFrom && <button type="button" className="hud-btn mt-3 mr-2 inline-flex min-h-11 items-center gap-2"
          onClick={() => { onPreviewFrom(cell.position); onClose(); }}>
          {format(t.board.forks.planFrom, { n: cell.position })}<ArrowRightIcon className="size-4" aria-hidden />
        </button>}
        {onGoal && <button type="button" className="hud-btn hud-btn-primary mt-3 inline-flex min-h-11 items-center gap-2"
          onClick={() => { onGoal(goal === position ? null : position); onClose(); }}>
          <FlagIcon className="size-4" aria-hidden />
          {goal === position ? t.board.field.clear : t.board.field.set}
        </button>}
        {here.length > 0 && <section className="mt-4">
          <h3 className="mb-2 font-display text-sm uppercase tracking-wide">{labels.object}</h3>
          <MapObjectList objects={here} />
        </section>}
        {!onPreviewFrom && <section className="mt-4">
          <h3 className="mb-2 font-display text-sm uppercase tracking-wide">{labels.occupants}</h3>
          <MapPlayerList players={players.filter((player) => player.position === position)} />
        </section>}
        {boardHref && <Link href={boardHref} className="mt-4 inline-flex min-h-11 items-center gap-1.5 text-sm text-amber underline">
          {t.board.adventure.openBoard}<ArrowTopRightOnSquareIcon className="size-4" aria-hidden />
        </Link>}
        <div className="mt-4 flex flex-wrap items-center justify-between gap-2 border-t border-dim/25 pt-3">
          <button type="button" onClick={() => onChange(cells[index - 1].position)} disabled={index === 0}
            className="hud-btn inline-flex min-h-11 items-center gap-1 px-2 text-xs">
            <ArrowLeftIcon className="size-4" aria-hidden />{labels.prevCell}
          </button>
          <span className="font-mono text-xs text-dim">{index + 1} / {cells.length}</span>
          <button type="button" onClick={() => onChange(cells[index + 1].position)} disabled={index === cells.length - 1}
            className="hud-btn inline-flex min-h-11 items-center gap-1 px-2 text-xs">
            {labels.nextCell}<ArrowRightIcon className="size-4" aria-hidden />
          </button>
        </div>
      </>}
    </Modal>
  );
}

function CellLanding({ cell, settings }: { cell: InspectableCell; settings?: CellGuideSettings }) {
  const { t } = useI18n();
  const { cfg, target, points, steps } = cellRule(cell, settings);
  const terms: string[] = [];
  if (points) terms.push(format(t.board.cell.amount, { n: points > 0 ? `+${points}` : points }));
  if (steps) terms.push(format(t.board.adventure.walk, { n: steps > 0 ? `+${steps}` : steps }));
  if (target !== undefined) terms.push(format(t.board.cell.teleportTarget, { n: target }));
  if (settings?.wheels && cell.cellType === "bonus") terms.push(t.board.reference.positiveWheel);
  if (settings?.wheels && cell.cellType === "penalty") terms.push(t.board.reference.negativeWheel);
  if (settings?.challenges && cell.cellType === "event") terms.push(t.board.reference.eventChallenge);
  const genres = settings?.perCellGenre && Array.isArray(cfg.genres)
    ? [...new Set(cfg.genres.map((genre) => String(genre).trim().toLowerCase()).filter(Boolean))] : [];
  return (
    <section className={`mt-4 border p-3 ${CELL_THEME[cell.cellType].box}`}>
      <h3 className="font-display text-sm uppercase tracking-wide">{t.board.cell.effect}</h3>
      {terms.length ? <ul className="mt-1 space-y-1 text-sm">{terms.map((term) => <li key={term}>{term}</li>)}</ul>
        : <p className="mt-1 text-sm">{t.board.cell.noEffect}</p>}
      {genres.length > 0 && <p className="mt-2 text-sm">{format(t.board.reference.nextGameGenres, { genres: genres.join(", ") })}</p>}
    </section>
  );
}
