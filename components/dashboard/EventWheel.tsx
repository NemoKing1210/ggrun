"use client";

import { useEffect, useId, useRef, useState } from "react";
import {
  ArrowRightIcon, ArrowPathIcon, BuildingLibraryIcon, FilmIcon, MusicalNoteIcon,
  PaintBrushIcon, PhotoIcon, SparklesIcon, Squares2X2Icon, TrophyIcon, UserGroupIcon, XMarkIcon,
} from "@heroicons/react/24/outline";

import { landscapes } from "@/components/board/adventure/layout";
import { EntryDescription } from "@/components/iee/EntryDescription";
import { Modal } from "@/components/ui/Modal";
import type { BoardTheme } from "@/lib/engine/types";
import { useI18n } from "@/lib/i18n/client";
import { spinEventWheelAction } from "@/lib/modules/game/actions/event-wheel";
import type { EventWheelState } from "@/lib/modules/game/service/event-wheel";
import { challengeReward } from "./challenge-reward";
import { useInventoryOverlay } from "./turn-feedback";
import styles from "./EventWheel.module.css";

const SPIN_MS = 1700;
const icons: Record<string, typeof FilmIcon> = {
  wheel_soundtrack: MusicalNoteIcon, wheel_postcard: PhotoIcon, wheel_credits: UserGroupIcon,
  wheel_trailer: FilmIcon, wheel_pair: Squares2X2Icon, wheel_trophy: TrophyIcon,
  wheel_museum: BuildingLibraryIcon, wheel_cover: PaintBrushIcon,
};

type Draw = { offer: EventWheelState } & (
  | { phase: "request" }
  | { phase: "spin" | "result"; index: number }
);

/** Equal sectors with a faceted rim. Sector zero is centred on the fixed pointer. */
function sector(count: number) {
  const edges = Math.ceil(24 / count);
  const points = Array.from({ length: edges + 1 }, (_, i) => {
    const radians = (i / edges - .5) * 2 * Math.PI / count;
    return `${(94 * Math.sin(radians)).toFixed(2)},${(-94 * Math.cos(radians)).toFixed(2)}`;
  });
  return "0,0 " + points.join(" ");
}

function Rotor({ options, draw }: { options: EventWheelState["options"]; draw?: Draw | null }) {
  if (!options.length) return null;
  const angle = 360 / options.length;
  const target = draw && draw.phase !== "request" ? draw.index : null;
  const wedge = sector(options.length);
  return (
    <svg aria-hidden viewBox="-104 -104 208 208" className={styles.wheel}>
      <g className={styles.rotor} style={{
        transform: `rotate(${target === null ? 0 : 1440 - target * angle}deg)`,
        transitionDuration: draw?.phase === "spin" ? `${SPIN_MS}ms` : "0ms",
      }}>
        {options.map(({ key }, i) => {
          const Icon = icons[key] ?? SparklesIcon;
          return (
            <g key={key} transform={`rotate(${angle * i})`} className={styles.slice}
              data-selected={draw?.phase === "result" && target === i}>
              <polygon points={wedge} />
              <path d="M-5 -93H5V-85H-5Z" fill="currentColor" />
              <Icon x="-13" y="-75" width="26" height="26" strokeWidth="1.8" />
            </g>
          );
        })}
      </g>
      <path d="M-11 -28H11L28 -11V11L11 28H-11L-28 11V-11Z" fill="#22231d" stroke="#151514" strokeWidth="5" />
      <path d="M0 -23L6 -6L23 0L6 6L0 23L-6 6L-23 0L-6 -6Z" fill="#d0ccad" />
      <path d="M-6 -6L0 -23L6 -6ZM-13 -103H13V-94L0 -78L-13 -94Z" fill="var(--hud-amber)" stroke="#151514" strokeWidth="2" />
    </svg>
  );
}

export function EventWheel({ wheel, theme, earnsStop }: {
  wheel: EventWheelState;
  theme: BoardTheme;
  earnsStop?: boolean;
}) {
  const { t } = useI18n();
  const labels = t.iee.eventWheel;
  const statusId = useId();
  const [open, setOpen] = useState(false);
  const [draw, setDraw] = useState<Draw | null>(null);
  const [error, setError] = useState("");
  const busy = useRef(false);
  useInventoryOverlay(open);

  // The action refreshes HQ. Keep the original sectors until the player closes the result.
  const offer = draw?.offer ?? wheel;
  const result = draw?.phase === "result" ? offer.options[draw.index] : null;
  const region = offer.slot === null ? null : t.board.adventure.landscapes[landscapes[theme][offer.slot]];
  const reward = challengeReward({ points: offer.points }, t.iee.events, {}, {}, earnsStop);

  useEffect(() => {
    if (draw?.phase !== "spin") return;
    const timer = window.setTimeout(() => setDraw({ ...draw, phase: "result" }), SPIN_MS);
    return () => window.clearTimeout(timer);
  }, [draw]);

  async function spin() {
    if (busy.current || draw || wheel.status !== "ready" || !wheel.options.length) return;
    busy.current = true;
    setError("");
    setDraw({ phase: "request", offer: wheel });
    try {
      const response = await spinEventWheelAction(wheel.token);
      const index = response.ok ? wheel.options.findIndex((option) => option.key === response.key) : -1;
      if (index < 0) {
        setError(response.ok ? labels.error : response.error);
        setDraw(null);
        return;
      }
      const instant = wheel.options.length === 1 || window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
      setDraw({ offer: wheel, phase: instant ? "result" : "spin", index });
    } catch {
      setError(labels.error);
      setDraw(null);
    } finally {
      busy.current = false;
    }
  }

  function launch() {
    if (draw && draw.phase !== "request" && draw.offer.token !== wheel.token) setDraw(null);
    setError("");
    setOpen(true);
  }

  return (
    <>
      <button id="hq-event-wheel" type="button" className="hud-card scroll-mt-24 hud-lift flex w-full min-w-0 items-center gap-3 p-3 text-left"
        onClick={launch} aria-label={labels.title} aria-describedby={statusId} aria-haspopup="dialog">
        <span className="w-14 shrink-0"><Rotor options={wheel.options} /></span>
        <span className="grid min-w-0 flex-1 gap-1">
          <span className="font-display text-base uppercase tracking-wider">{labels.title}</span>
          <span id={statusId} className={wheel.status === "ready" ? "text-base leading-tight text-amber" : "text-base leading-tight text-zinc-300"}>
            {labels[wheel.status]}
          </span>
        </span>
        <ArrowRightIcon className="size-5 shrink-0 text-amber" aria-hidden />
      </button>
      <Modal open={open} onClose={() => setOpen(false)} labelledBy={labels.title} panelClassName="max-w-3xl p-4 sm:p-5">
        <header className="flex items-center justify-between gap-2 border-b border-amber/40 pb-3">
          <div>
            <h2 className="font-display text-xl uppercase tracking-wider text-amber">{labels.title}</h2>
            {region && <p className="mt-1 font-mono text-xs uppercase tracking-wider text-zinc-300">{region}</p>}
          </div>
          <button type="button" onClick={() => setOpen(false)} aria-label={t.core.dashboard.close}
            className="hud-btn grid min-h-11 min-w-11 place-items-center !p-2"><XMarkIcon className="size-5" aria-hidden /></button>
        </header>
        <div className={styles.layout}>
          <div className={styles.dial}><Rotor options={offer.options} draw={draw} /></div>
          <div className="grid min-w-0 content-center gap-3 [overflow-wrap:anywhere]">
            {result ? (
              <div role="status" className="border-l-2 border-amber bg-amber/5 p-3">
                <p className="font-mono text-xs uppercase tracking-wider text-amber">{labels.result}</p>
                <h3 className="mt-2 font-display text-xl leading-tight">{result.title}</h3>
                <EntryDescription className="whitespace-pre-wrap">{result.descriptionMd}</EntryDescription>
              </div>
            ) : (
              <>
                <p className="text-base leading-snug">{labels.rule}</p>
                <ul aria-label={labels.pool} className={styles.legend}>
                  {offer.options.map((task) => {
                    const Icon = icons[task.key] ?? SparklesIcon;
                    return <li key={task.key}><Icon aria-hidden className="size-5 shrink-0 text-amber" />{task.title}</li>;
                  })}
                </ul>
                {offer.status !== "ready" && <p className="text-base leading-tight text-amber">{labels[offer.status]}</p>}
              </>
            )}
            <div className="border-t border-dim/30 pt-2 text-sm text-zinc-300">
              <p>{t.iee.milestone.proofRequired} · {t.iee.events.noDeadline}</p>
              <p className="mt-1 flex flex-wrap items-baseline gap-x-2">
                {labels.reward}<span className="text-base font-semibold text-emerald-300">{reward}</span>
              </p>
            </div>
            {error && <p role="alert" className="text-base text-red-300">{error}</p>}
            {result || offer.status === "pending" ? (
              <a className="hud-btn hud-btn-primary inline-flex min-h-11 items-center justify-center gap-2" href="#hq-challenges"
                onClick={() => setOpen(false)}>{labels.toTask}<ArrowRightIcon className="size-4" aria-hidden /></a>
            ) : draw?.phase === "spin" ? (
              <button type="button" className="hud-btn min-h-11" onClick={() => setDraw({ ...draw, phase: "result" })}>
                {labels.reveal}
              </button>
            ) : offer.status === "ready" && (
              <button type="button" disabled={!!draw || !offer.options.length} onClick={spin}
                className="hud-btn hud-btn-primary flex min-h-11 items-center justify-center gap-2">
                <ArrowPathIcon className="size-5" aria-hidden />
                {draw ? t.iee.wheel.spinning : labels.spin}
              </button>
            )}
          </div>
        </div>
      </Modal>
    </>
  );
}
