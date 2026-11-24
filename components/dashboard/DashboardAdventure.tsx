"use client";

import Link from "next/link";
import { ArrowTopRightOnSquareIcon } from "@heroicons/react/24/outline";
import { motion, useReducedMotion } from "framer-motion";
import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from "react";

import { AdventureMap, type AdventureMapProps } from "@/components/board/adventure/AdventureMap";
import { useBoardJourneys } from "@/components/board/adventure/use-board-journeys";
import { WheelOverlay, type WheelEntries } from "@/components/game/WheelOverlay";
import { useRealtimeEvent } from "@/components/realtime/realtime-provider";
import type { WheelOutcome } from "@/lib/engine";
import { useI18n } from "@/lib/i18n/client";
import { format } from "@/lib/i18n/format";
import { userRoom } from "@/lib/realtime/protocol";
import { TurnFeedbackContext, type TurnFeedbackResult } from "./turn-feedback";

type Player = AdventureMapProps["players"][number];
type Props = Pick<AdventureMapProps, "cells" | "loop" | "objects" | "theme"> & {
  player: Player;
  userId: string;
  seasonId: string;
  seasonSlug: string;
  entries: WheelEntries;
  children: ReactNode;
};

/** A brief look at the confirmed faces before the token starts its journey. */
const DICE_RESULT_MS = 600;

export function DashboardAdventure({ player, userId, seasonId, seasonSlug, cells, loop, objects, theme, entries, children }: Props) {
  const { t, locale } = useI18n();
  const reduced = useReducedMotion();
  const localRequest = useRef<Promise<TurnFeedbackResult> | null>(null);
  const [rewards, setRewards] = useState<{ journeyId?: string; wheel: WheelOutcome }[]>([]);
  const [shownDiceId, setShownDiceId] = useState<string>();
  const [inspectedPosition, setInspectedPosition] = useState<number>();
  const [focusedTurnId, setFocusedTurnId] = useState<string>();
  const lastLocalTurn = useRef<string>(undefined);
  const receivedRewards = useRef<string[]>([]);
  const sceneRef = useRef<HTMLDivElement>(null);
  const hasScene = cells.length > 0;
  const players = useMemo(() => [player], [player]);
  const { journey: nextJourney, pending, complete, settled, positions, offerPrivate } = useBoardJourneys({
    seasonId, players, playerId: player.seasonPlayerId,
    enabled: hasScene, privateTurns: true,
  });

  const receive = useCallback(({ journey: move, wheel }: TurnFeedbackResult) => {
    if (move && (move.seasonId !== seasonId || move.seasonPlayerId !== player.seasonPlayerId)) return;
    if (move) {
      offerPrivate(move);
      if (localRequest.current && lastLocalTurn.current !== move.id) {
        localRequest.current = null;
        lastLocalTurn.current = move.id;
        setFocusedTurnId(move.id);
        setInspectedPosition(undefined);
      }
    }
    if (!wheel || wheel.kind === "fallback") return;
    if (move) {
      if (receivedRewards.current.includes(move.id)) return;
      receivedRewards.current = [...receivedRewards.current.slice(-127), move.id];
    }
    setRewards((queue) => [...queue, { journeyId: move?.id, wheel }]);
  }, [seasonId, player.seasonPlayerId, offerPrivate]);
  useRealtimeEvent(userRoom(userId), "board:result", receive);

  const capture = useCallback(async <T extends TurnFeedbackResult,>(response: Promise<T>) => {
    localRequest.current = response;
    try {
      const result = await response;
      receive(result);
      return result;
    } finally {
      if (localRequest.current === response) localRequest.current = null;
    }
  }, [receive]);
  const feedback = useMemo(() => ({ capture, confirmedTurnId: focusedTurnId }), [capture, focusedTurnId]);

  // A judge's decision or another tab can move this player while they are reading.
  // Bring the map into view only when this tab submitted the completed turn.
  useEffect(() => {
    const scene = sceneRef.current;
    if (!focusedTurnId || !scene || document.hidden) return;
    const rect = scene.getBoundingClientRect();
    if (rect.top >= window.innerHeight || rect.bottom < 0) {
      scene.focus({ preventScroll: true });
      scene.scrollIntoView({ block: "nearest", behavior: "instant" });
    }
  }, [focusedTurnId]);

  const reward = rewards[0];
  const showWheel = reward && (!hasScene || !reward.journeyId || settled(reward.journeyId) || !pending);
  // Another confirmed move can arrive while the player is reading the previous reward.
  const journey = showWheel ? undefined : nextJourney;
  const hasDice = Boolean(journey?.dice.length);
  const readingDice = Boolean(journey && hasDice && !reduced && shownDiceId !== journey.id);
  const journeyId = journey?.id;
  useEffect(() => {
    if (!readingDice || !journeyId) return;
    const timer = window.setTimeout(() => setShownDiceId(journeyId), DICE_RESULT_MS);
    return () => window.clearTimeout(timer);
  }, [journeyId, readingDice]);

  const position = readingDice && journey ? journey.from : (positions.get(player.seasonPlayerId) ?? player.position);
  const focusedPosition = inspectedPosition ?? position;
  const cell = cells.find((candidate) => candidate.position === focusedPosition);
  const object = objects?.find((candidate) => candidate.cell === focusedPosition);

  return (
    <TurnFeedbackContext.Provider value={feedback}>
      {children}
      {hasScene ? (
        <div ref={sceneRef} tabIndex={-1} className="min-w-0">
          {journey && hasDice ? (
            <div key={journey.id} role="status" className="flex flex-wrap items-center gap-2 border border-b-0 border-amber/40 bg-raised px-3 py-2">
              <span className="font-mono text-xs uppercase tracking-widest text-dim">{t.core.dashboard.dicePanelResult}</span>
              {journey.dice.map((face, index) => (
                <motion.strong
                  key={index} aria-hidden
                  initial={reduced ? false : { opacity: 0, rotateX: -65 }}
                  animate={{ opacity: 1, rotateX: 0 }}
                  transition={{ duration: 0.16 }}
                  className="ammo-counter inline-grid min-h-8 min-w-8 place-items-center border border-amber/50 bg-amber/10 px-1.5 text-lg text-amber"
                >{face}</motion.strong>
              ))}
              <span className="sr-only">{journey.dice.join(" + ")}</span>
              {journey.dice.length > 1 ? <span className="font-mono text-sm">= {journey.dice.reduce((sum, face) => sum + face, 0)}</span> : null}
            </div>
          ) : null}
          <AdventureMap
            key={`scene-${focusedTurnId ?? player.seasonPlayerId}`}
            cells={cells} loop={loop} objects={objects} theme={theme} compact
            players={[{ ...player, position }]} focusPlayerId={player.seasonPlayerId}
            journey={readingDice ? undefined : journey} onJourneyComplete={complete} onSelectCell={setInspectedPosition}
          />
          <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2 border border-t-0 border-[#3d3d34] bg-raised px-3 py-2">
            <div aria-live="polite" className="min-w-0">
              {cell ? <p className="font-mono text-sm"><span className="text-amber">#{cell.position}</span> · {t.core.cellTypes[cell.cellType]}{cell.label ? ` · ${cell.label}` : ""}</p> : null}
              {object ? <p className="text-base text-dim">{format(t.board.cell.objectOn, { name: object.name[locale] || object.name.ru, owner: object.owner ? (object.owner.displayName ?? object.owner.username) : "—" })}</p> : null}
            </div>
            <Link href={`/seasons/${seasonSlug}/board?cell=${focusedPosition}#adventure-map`} className="hud-btn inline-flex items-center gap-1.5 px-3 py-1.5 text-xs">
              {t.board.adventure.openBoard}<ArrowTopRightOnSquareIcon className="size-3.5" aria-hidden />
            </Link>
          </div>
        </div>
      ) : null}
      <WheelOverlay entries={entries} outcome={showWheel ? reward.wheel : null} onClose={() => setRewards((queue) => queue.slice(1))} />
    </TurnFeedbackContext.Provider>
  );
}
