import type { RefObject, ReactNode } from "react";
import { useEffect, useRef } from "react";
import { ArrowsPointingOutIcon, XMarkIcon } from "@heroicons/react/24/outline";
import { Modal } from "@/components/ui/Modal";
import { useI18n } from "@/lib/i18n/client";
import { format } from "@/lib/i18n/format";
import type { Fork } from "@/lib/engine/board/forks";
import { CellTypeIcon } from "../CellTypeIcon";
import type { layoutField } from "./layout";
import styles from "./RouteField.module.css";

type World = ReturnType<typeof layoutField>;

export function MapPanel({ title, open, onClose, children }: {
  title: string; open: boolean; onClose: () => void; children: ReactNode;
}) {
  const { t } = useI18n();
  return <Modal open={open} onClose={onClose} labelledBy={title} panelClassName="max-w-5xl">
    <header className="mb-4 flex items-center justify-between gap-3">
      <h2 className="font-display text-xl uppercase tracking-wide text-amber">{title}</h2>
      <button type="button" className="hud-btn grid min-h-11 min-w-11 place-items-center" aria-label={t.core.dashboard.close} onClick={onClose}>
        <XMarkIcon className="size-5" aria-hidden />
      </button>
    </header>
    <div className="grid gap-4">{children}</div>
  </Modal>;
}

export function RoadChoice({ fork, short, onChange, demo }: {
  fork: Fork; short: boolean; onChange: (choice: boolean) => void; demo?: boolean;
}) {
  const { t } = useI18n();
  const f = t.board.forks;
  const heading = format(f.heading, { start: fork.start, end: fork.end });
  return (
    <div className={styles.compare} role="group" aria-label={heading}>
      <strong>{heading}</strong>
      {[false, true].map((quick) => {
        const from = (quick ? fork.mainEnd : fork.start) + 1;
        const to = quick ? fork.end - 1 : fork.mainEnd;
        return (
          <button type="button" className={styles.roadChoice} key={from} data-short={quick}
            aria-pressed={short === quick} onClick={() => onChange(quick)}>
            <i aria-hidden />{quick ? f.short : f.main}
            <b>{format(f.range, { from, to })}</b>
          </button>
        );
      })}
      {!demo && <span>{f.forecast}</span>}
    </div>
  );
}

export function FieldKey({ world, draggable = true, comparing = false }: { world: World; draggable?: boolean; comparing?: boolean }) {
  const { t } = useI18n();
  const types = new Set(world.stations.map(s => s.cell.cellType));
  return (
    <div className={styles.key} role="group" aria-label={t.board.forks.legend}>
      {(["bonus", "penalty", "event", "teleport", "finish"] as const).map(type => types.has(type) &&
        <span key={type} data-type={type}><CellTypeIcon type={type} />{t.core.cellTypes[type]}</span>)}
      {!!world.forks.length && !comparing && <span><i />{t.board.forks.short}</span>}
      {draggable && <span className={styles.drag}><ArrowsPointingOutIcon aria-hidden />{t.board.forks.move}</span>}
    </div>
  );
}

/** Use native scrolling on touch devices. A mouse can grab any exposed part of the landscape. */
export function usePan(ref: RefObject<HTMLDivElement | null>, enabled = true) {
  const start = useRef<{ x: number; y: number; left: number; top: number } | null>(null);
  useEffect(() => {
    const viewport = ref.current;
    if (!viewport || !enabled) return;
    function down(e: PointerEvent) {
      if (!viewport || e.button !== 0 || e.pointerType !== "mouse" || (e.target as Element).closest("button")) return;
      if (e.target === viewport) return;
      start.current = { x: e.clientX, y: e.clientY, left: viewport.scrollLeft, top: viewport.scrollTop };
      viewport.setPointerCapture(e.pointerId);
      viewport.dataset.panning = "true";
    }
    function move(e: PointerEvent) {
      const origin = start.current;
      if (!origin || !viewport || !viewport.hasPointerCapture(e.pointerId)) return;
      viewport.scrollLeft = origin.left + origin.x - e.clientX;
      viewport.scrollTop = origin.top + origin.y - e.clientY;
    }
    function release() {
      start.current = null;
      if (viewport) delete viewport.dataset.panning;
    }
    viewport.addEventListener("pointerdown", down);
    viewport.addEventListener("pointermove", move);
    viewport.addEventListener("lostpointercapture", release);
    return () => {
      release();
      viewport.removeEventListener("pointerdown", down);
      viewport.removeEventListener("pointermove", move);
      viewport.removeEventListener("lostpointercapture", release);
    };
  }, [ref, enabled]);
}
