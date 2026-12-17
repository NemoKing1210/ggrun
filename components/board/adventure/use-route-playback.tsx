"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useReducedMotion } from "framer-motion";
import { ArrowRightIcon, ArrowsRightLeftIcon, MapPinIcon, ShieldCheckIcon } from "@heroicons/react/24/outline";
import type { BoardJourney } from "@/lib/engine/types";
import { useI18n } from "@/lib/i18n/client";
import { format } from "@/lib/i18n/format";
import type { AdventureMapProps } from "./AdventureMap";
import { travelFrames } from "./layout";
import styles from "./AdventureMap.module.css";

type PlaybackProps = Pick<AdventureMapProps, "journey" | "players" | "loop" | "onJourneyComplete"> & {
  size: number;
};

/** Both map layouts play the same confirmed journey and announce its outcome on arrival. */
export function useRoutePlayback({ journey, players, loop, size, onJourneyComplete }: PlaybackProps) {
  const { t } = useI18n();
  const labels = t.board.adventure;
  const reduced = useReducedMotion();
  const [playhead, setPlayhead] = useState({ id: "", index: 0 });
  const [lastJourney, setLastJourney] = useState<BoardJourney | null>(null);
  const finished = useRef<string | null>(null);
  const onComplete = useRef(onJourneyComplete);
  useEffect(() => { onComplete.current = onJourneyComplete; }, [onJourneyComplete]);

  const frames = useMemo(() => journey ? travelFrames(journey, size, loop) : [], [journey, size, loop]);
  const currentFrame = playhead.id === journey?.id ? playhead.index : 0;
  const stepMs = Math.min(200, Math.max(55, 1050 / Math.max(1, frames.length - 1)));
  const playing = !!journey && lastJourney?.id !== journey.id;
  const frame = playing && !reduced ? frames[currentFrame] : undefined;
  const movingPlayer = playing ? players.find((p) => p.seasonPlayerId === journey.seasonPlayerId) : undefined;
  const landed = !playing || !!reduced || currentFrame === frames.length - 1;

  const settle = useCallback((completed: BoardJourney) => {
    if (finished.current === completed.id) return;
    finished.current = completed.id;
    setLastJourney(completed);
    onComplete.current?.(completed.id);
  }, []);

  useEffect(() => {
    if (!playing) return;
    if (reduced || frames.length < 2) {
      settle(journey);
      return;
    }
    const timer = window.setTimeout(() => {
      if (currentFrame === frames.length - 1) settle(journey);
      else setPlayhead({ id: journey.id, index: currentFrame + 1 });
    }, currentFrame === 0 ? 90 : stepMs);
    return () => window.clearTimeout(timer);
  }, [playing, journey, currentFrame, frames.length, reduced, stepMs, settle]);

  const lastPlayer = lastJourney && players.find((p) => p.seasonPlayerId === lastJourney.seasonPlayerId);
  const detail = journey ?? (lastPlayer?.position === lastJourney?.to ? lastJourney : null);
  const traveller = detail && players.find((p) => p.seasonPlayerId === detail.seasonPlayerId);
  const signedDistance = detail?.segments.reduce((sum, segment) => sum + segment.steps, 0) ?? 0;
  const status = detail?.cancelled ? labels.cancelled : detail?.landing === "absorbed" ? labels.absorbed
    : detail?.segments.some((s) => s.kind === "teleport") ? labels.teleport
    : detail?.segments.some((s) => s.kind === "push") ? labels.push
    : detail?.outcome === "relocated" ? labels.relocated
    : detail?.landing === "applied" && detail.cellType ? format(labels.landing, { type: t.core.cellTypes[detail.cellType] }) : "";
  const result = detail && traveller && (
    <div className={styles.result}>
      {detail.landing === "absorbed" ? <ShieldCheckIcon /> : detail.segments.some((s) => s.kind !== "walk") ? <ArrowsRightLeftIcon /> : <MapPinIcon />}
      <p role="status">{format(labels.journey, { name: traveller.displayName || traveller.username, from: detail.from, to: detail.to })}
        {signedDistance !== 0 && <> · {format(labels.walk, { n: signedDistance > 0 ? `+${signedDistance}` : signedDistance })}</>}
        {landed && status && <strong> · {status}</strong>}</p>
      {playing && <button type="button" aria-label={labels.skip} title={labels.skip} onClick={() => settle(journey)}>
        <ArrowRightIcon />
      </button>}
    </div>
  );
  return { frame, stepMs, playing, movingPlayer, landed, detail, result };
}
