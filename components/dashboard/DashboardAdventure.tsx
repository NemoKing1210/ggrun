"use client";

import Link from "next/link";
import { ArrowTopRightOnSquareIcon } from "@heroicons/react/24/outline";
import { motion, useReducedMotion } from "framer-motion";
import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from "react";

import { AdventureMap, type AdventureMapProps } from "@/components/board/adventure/AdventureMap";
import { useBoardJourneys } from "@/components/board/adventure/use-board-journeys";
import { CellDetailsDialog } from "@/components/board/CellDetailsDialog";
import type { CellGuideSettings, InspectableCell } from "@/components/board/cell-guide";
import { WheelOverlay, type WheelEntries } from "@/components/game/WheelOverlay";
import { useRealtimeEvent } from "@/components/realtime/realtime-provider";
import type { WheelOutcome } from "@/lib/engine";
import { useI18n } from "@/lib/i18n/client";
import { format } from "@/lib/i18n/format";
import { userRoom } from "@/lib/realtime/protocol";
import { TurnFeedbackContext, type TurnFeedbackResult } from "./turn-feedback";

type Player = AdventureMapProps["players"][number];
type Props = Pick<AdventureMapProps, "loop" | "objects" | "theme" | "route"> & {
  cells: readonly InspectableCell[];
  cellSettings?: CellGuideSettings;
  player: Player;
  roster?: readonly Player[];
  userId: string;
  seasonId: string;
  seasonSlug: string;
  entries: WheelEntries;
  children: ReactNode;
};

/** A brief look at the confirmed faces before the token starts its journey. */
const DICE_RESULT_MS = 600;

export function DashboardAdventure({ player, roster, userId, seasonId, seasonSlug, cells, cellSettings, loop, objects, theme, route, entries, children }: Props) {
  const { t, locale } = useI18n();
  const reduced = useReducedMotion();
  const localRequest = useRef<Promise<TurnFeedbackResult> | null>(null);
  const [rewards, setRewards] = useState<{ journeyId?: string; wheel: WheelOutcome }[]>([]);
  const [shownDiceId, setShownDiceId] = useState<string>();
  const [inspectedPosition, setInspectedPosition] = useState<number>();
  const [cellOpen, setCellOpen] = useState(false);
  const [focusedTurnId, setFocusedTurnId] = useState<string>();
  const [readingScene, setReadingScene] = useState<string | null>(null);
  const preferredScene = focusedTurnId ?? player.seasonPlayerId;
  // An in-flight local submission may finish while the player reads a map card.
  // Keep that scene mounted until the card closes, then follow the confirmed turn.
  const sceneKey = readingScene ?? preferredScene;
  const onReferenceOpenChange = useCallback((open: boolean) => {
    setReadingScene((current) => open ? sceneKey : current === sceneKey ? null : current);
  }, [sceneKey]);
  const lastLocalTurn = useRef<string>(undefined);
  const receivedRewards = useRef<string[]>([]);
  const sceneRef = useRef<HTMLDivElement>(null);
  const hasScene = cells.length > 0;
  const players = useMemo(() => roster ?? [player], [roster, player]);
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
        setCellOpen(false);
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
    if (!focusedTurnId || sceneKey !== focusedTurnId || !scene || document.hidden) return;
    const rect = scene.getBoundingClientRect();
    if (rect.top >= window.innerHeight || rect.bottom < 0) {
      scene.focus({ preventScroll: true });
      scene.scrollIntoView({ block: "nearest", behavior: "instant" });
    }
  }, [focusedTurnId, sceneKey]);

  const reward = rewards[0];
  const showWheel = reward && !cellOpen && readingScene === null && (!hasScene || !reward.journeyId || settled(reward.journeyId) || !pending);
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
  const scenePlayers = players.map((participant) => participant.seasonPlayerId === player.seasonPlayerId
    ? { ...participant, position } : participant);
  const seasonPath = `/seasons/${encodeURIComponent(seasonSlug)}`;
  const boardHref = `${seasonPath}/board?cell=${focusedPosition}#adventure-map`;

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
            key={`scene-${sceneKey}`}
            cells={cells} loop={loop} objects={objects} theme={theme} route={route} compact
            players={scenePlayers} focusPlayerId={player.seasonPlayerId} rulesHref={`${seasonPath}/rules`}
            journey={readingDice ? undefined : journey} onJourneyComplete={complete}
            onReferenceOpenChange={onReferenceOpenChange}
            onSelectCell={(pos) => { setInspectedPosition(pos); setCellOpen(true); }}
          />
          <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2 border border-t-0 border-[#3d3d34] bg-raised px-3 py-2">
            <div aria-live="polite" className="min-w-0">
              {cell ? <p className="font-mono text-sm"><span className="text-amber">#{cell.position}</span> · {t.core.cellTypes[cell.cellType]}{cell.label ? ` · ${cell.label}` : ""}</p> : null}
              {object ? <p className="text-base text-dim">{format(t.board.cell.objectOn, { name: object.name[locale] || object.name.ru, owner: object.owner ? (object.owner.displayName ?? object.owner.username) : "—" })}</p> : null}
            </div>
            {!cellOpen && <Link href={boardHref} className="hud-btn inline-flex items-center gap-1.5 px-3 py-1.5 text-xs">
              {t.board.adventure.openBoard}<ArrowTopRightOnSquareIcon className="size-3.5" aria-hidden />
            </Link>}
          </div>
          <CellDetailsDialog cells={cells} position={cellOpen ? focusedPosition : null} players={scenePlayers}
            objects={objects} settings={cellSettings} boardHref={boardHref}
            onChange={setInspectedPosition} onClose={() => setCellOpen(false)} />
        </div>
      ) : null}
      <WheelOverlay entries={entries} outcome={showWheel ? reward.wheel : null} onClose={() => setRewards((queue) => queue.slice(1))} />
    </TurnFeedbackContext.Provider>
  );
}
