"use client";

import Link from "next/link";
import { ArrowTopRightOnSquareIcon, ChevronDownIcon, MapIcon } from "@heroicons/react/24/outline";
import { motion, useReducedMotion } from "framer-motion";
import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from "react";

import { FieldWatch } from "./FieldWatch";
import { RouteField } from "@/components/board/field/RouteField";
import { MilestoneStrip, type RouteMilestones } from "@/components/board/field/Milestones";
import { Lighthouse } from "@/components/board/Lighthouse";
import type { LighthouseProgress } from "@/lib/modules/season/service/lighthouse";
import type { ExpeditionSite } from "@/lib/modules/game/service/expedition";
import { useFieldGoal } from "@/components/board/field/use-field-goal";
import type { PassRules } from "@/components/board/field/plan";
import type { AdventureMapProps } from "@/components/board/adventure/AdventureMap";
import { useBoardJourneys } from "@/components/board/adventure/use-board-journeys";
import { CellDetailsDialog } from "@/components/board/CellDetailsDialog";
import type { CellGuideSettings, InspectableCell } from "@/components/board/cell-guide";
import { WheelOverlay, type WheelEntries } from "@/components/game/WheelOverlay";
import { useRealtimeEvent } from "@/components/realtime/realtime-provider";
import type { WheelOutcome } from "@/lib/engine";
import { format } from "@/lib/i18n/format";
import { useI18n } from "@/lib/i18n/client";
import { userRoom } from "@/lib/realtime/protocol";
import { TurnFeedbackContext, type TurnFeedbackResult } from "./turn-feedback";

type Player = AdventureMapProps["players"][number];
type Props = Pick<AdventureMapProps, "loop" | "objects" | "theme" | "route"> & {
  cells: readonly InspectableCell[];
  cellSettings?: CellGuideSettings;
  rules?: PassRules;
  milestones?: RouteMilestones;
  lighthouse?: LighthouseProgress;
  sites?: ExpeditionSite[];
  expedition?: ReactNode;
  player: Player;
  roster?: readonly Player[];
  userId: string;
  seasonId: string;
  seasonSlug: string;
  entries: WheelEntries;
  turnState?: {
    latestMove?: string;
    memoryHref?: string;
    hasGame: boolean;
    balance: number;
    wheelReady: boolean;
    checkpoint?: number;
  };
  children: ReactNode;
  equipment?: ReactNode;
  challenges?: ReactNode;
};

/** A brief look at the confirmed faces before the token starts its journey. */
const DICE_RESULT_MS = 600;

export function DashboardAdventure({ player, roster, userId, seasonId, seasonSlug, cells, cellSettings, rules, milestones, lighthouse, sites, expedition, loop, objects, theme, route, entries, turnState, children, equipment, challenges }: Props) {
  const { t, locale } = useI18n();
  const [receipt, setReceipt] = useState<TurnFeedbackResult>();
  const { goal, setGoal } = useFieldGoal(seasonId, player.seasonPlayerId);
  const [watchRequest, setWatchRequest] = useState<{ id: string }>();
  const reduced = useReducedMotion();
  const localRequest = useRef<Promise<TurnFeedbackResult> | null>(null);
  const [rewards, setRewards] = useState<{ journeyId?: string; wheel: WheelOutcome }[]>([]);
  const [shownDiceId, setShownDiceId] = useState<string>();
  const [inspectedPosition, setInspectedPosition] = useState<number>();
  const [cellOpen, setCellOpen] = useState(false);
  const [openInventories, setOpenInventories] = useState(0);
  const inventoryOpen = openInventories > 0;
  const holdInventory = useCallback(() => {
    setOpenInventories((n) => n + 1);
    return () => setOpenInventories((n) => n - 1);
  }, []);
  const [collapsed, setCollapsed] = useState(false);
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
  const lastRevealedTurn = useRef<string>(undefined);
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
      if (move.outcome !== "relocated") {
        setReceipt((last) => last?.journey?.id === move.id && last.wheel ? last : { journey: move, wheel });
      }
      if (localRequest.current && lastLocalTurn.current !== move.id) {
        localRequest.current = null;
        lastLocalTurn.current = move.id;
        setFocusedTurnId(move.id);
        setWatchRequest(undefined);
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
  const feedback = useMemo(() => ({ capture, confirmedTurnId: focusedTurnId, holdInventory, goal }), [capture, focusedTurnId, holdInventory, goal]);

  // A judge's decision or another tab can move this player while they are reading.
  // Bring the map into view only when this tab submitted the completed turn.
  useEffect(() => {
    const scene = sceneRef.current;
    if (!focusedTurnId || sceneKey !== focusedTurnId || !scene || document.hidden || inventoryOpen) return;
    if (lastRevealedTurn.current === focusedTurnId) return;
    lastRevealedTurn.current = focusedTurnId;
    const rect = scene.getBoundingClientRect();
    if (rect.top >= window.innerHeight || rect.bottom < 0) {
      scene.focus({ preventScroll: true });
      scene.scrollIntoView({ block: "start", behavior: "instant" });
    }
  }, [focusedTurnId, sceneKey, inventoryOpen]);

  const reward = rewards[0];
  const showWheel = reward && !inventoryOpen && !cellOpen && readingScene === null && (!hasScene || !reward.journeyId || settled(reward.journeyId) || !pending);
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
  const scenePlayers = players.map((participant) => participant.seasonPlayerId === player.seasonPlayerId
    ? { ...participant, position } : participant);
  const seasonPath = `/seasons/${encodeURIComponent(seasonSlug)}`;
  const boardHref = `${seasonPath}/board?cell=${focusedPosition}#adventure-map`;
  // Keep the map mounted so playback, manual exploration and its focus target
  // survive a collapse. A confirmed move temporarily brings the route back.
  const expanded = !collapsed || !!journey || cellOpen || readingScene !== null;
  const last = receipt?.journey;
  const showReceipt = last && !pending && settled(last.id) && last.to === position
    && (!turnState || (turnState.latestMove === last.id && !turnState.hasGame));
  const rewardName = receipt?.wheel?.key && (receipt.wheel.kind === "item" || receipt.wheel.kind === "effect")
    ? entries[receipt.wheel.key]?.name[locale] : null;

  return (
    <TurnFeedbackContext.Provider value={feedback}>
      <div className={`grid items-start gap-4 ${hasScene || equipment ? "md:grid-cols-[minmax(0,1.8fr)_minmax(290px,1fr)]" : ""}`}>
        <div className="grid min-w-0 gap-4">
          <div id="hq-current-game" tabIndex={-1} className="grid min-w-0 scroll-mt-24 gap-4">
            {children}
          </div>
          {challenges && <div id="hq-challenges" className="scroll-mt-24">{challenges}</div>}
        </div>
        {(hasScene || equipment) && <div className="grid min-w-0 gap-4">
          {equipment}
          {hasScene && <FieldWatch players={scenePlayers} selfId={player.seasonPlayerId}
            onWatch={(id) => {
              setCollapsed(false);
              setWatchRequest({ id });
              setInspectedPosition(undefined);
              sceneRef.current?.scrollIntoView?.({ block: "start", behavior: reduced ? "instant" : "smooth" });
            }} />}
        </div>}
      </div>
      {hasScene && (
        <section id="hq-field" ref={sceneRef} tabIndex={-1} className="min-w-0 scroll-mt-24"
          onFocus={(event) => {
            if (event.target === event.currentTarget && window.location.hash === "#hq-field") setCollapsed(false);
          }}>
          {showReceipt && (
            <div className="hud-card mb-2 flex flex-wrap items-center justify-between gap-3 p-3">
              <div role="status" className="grid gap-1">
                <h2 className="font-display uppercase tracking-wide text-amber">{t.profile.route.turnResult}</h2>
                <p className="flex flex-wrap gap-x-3 gap-y-1">
                  <strong>{format(t.profile.memory.move, { from: last.from, to: last.to })}</strong>
                  {last.dice.length > 0 && <span>{format(t.core.dashboard.diceResult, { values: last.dice.join(" + ") })}</span>}
                  {last.cancelled ? <span>{t.board.adventure.cancelled}</span>
                    : last.landing === "absorbed" ? <span>{t.board.adventure.absorbed}</span>
                    : last.cellType && last.landing === "applied" ? <span>{t.core.cellTypes[last.cellType]}</span> : null}
                  {rewardName && <span className="text-amber">{rewardName}</span>}
                  {turnState && <span>{t.core.dashboard.statBalance} · {turnState.balance}</span>}
                </p>
              </div>
              <div className="flex flex-wrap gap-2">
                {turnState?.checkpoint != null && <a className="hud-btn inline-flex min-h-11 items-center" href="#hq-milestone">
                  {format(t.iee.milestone.heading, { position: turnState.checkpoint })}
                </a>}
                {turnState?.wheelReady && <a className="hud-btn inline-flex min-h-11 items-center" href="#hq-event-wheel">
                  {t.iee.eventWheel.title} · {t.iee.eventWheel.ready}
                </a>}
                {turnState?.memoryHref ? (
                  <Link className="hud-btn hud-btn-primary inline-flex min-h-11 items-center" href={turnState.memoryHref}>
                    {t.core.dashboard.seasonMemory}
                  </Link>
                ) : (
                  <a className="hud-btn hud-btn-primary inline-flex min-h-11 items-center" href="#hq-current-game">
                    {t.profile.route.nextGame}
                  </a>
                )}
              </div>
            </div>
          )}
          <div className="flex items-center gap-2 border border-[#44443b] bg-raised px-3">
            <button type="button" className="flex min-h-11 min-w-0 flex-1 items-center gap-2 text-left font-display text-sm uppercase tracking-wide hover:text-amber"
              aria-expanded={expanded} disabled={!!journey} onClick={() => setCollapsed(!collapsed)}>
              <MapIcon className="size-4 shrink-0 text-amber" aria-hidden />
              {t.core.dashboard.route}{" "}
              <span className="font-mono text-amber">{`#${position}`}</span>
              <ChevronDownIcon className={`size-3.5 shrink-0 ${expanded ? "rotate-180" : ""}`} aria-hidden />
            </button>
            {!cellOpen && <Link href={boardHref} className="inline-flex min-h-11 items-center gap-1 text-sm text-zinc-300 hover:text-amber">
              {t.board.adventure.openBoard}<ArrowTopRightOnSquareIcon className="size-4 shrink-0" aria-hidden />
            </Link>}
          </div>
          {!expanded && !loop && <MilestoneStrip milestones={milestones} position={position}
            size={cellSettings?.size ?? cells.length} crossroads={rules?.crossroads} />}
          <div hidden={!expanded}>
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
            <RouteField
              key={`scene-${sceneKey}`}
              cells={cells} loop={loop} objects={objects} theme={theme} route={route}
              settings={cellSettings} rules={rules} goal={goal} setGoal={setGoal} watchRequest={watchRequest}
              milestones={expanded ? milestones : undefined}
              sites={sites}
              players={scenePlayers} focusPlayerId={player.seasonPlayerId} rulesHref={`${seasonPath}/rules`}
              journey={readingDice ? undefined : journey} onJourneyComplete={complete}
              onReferenceOpenChange={onReferenceOpenChange}
              onSelectCell={(pos) => { setInspectedPosition(pos); setCellOpen(true); }}
            />
            <CellDetailsDialog goal={goal} onGoal={setGoal} cells={cells} position={cellOpen ? focusedPosition : null} players={scenePlayers}
              objects={objects} settings={cellSettings} boardHref={boardHref}
              onChange={setInspectedPosition} onClose={() => setCellOpen(false)} />
          </div>
        </section>
      )}
      <Lighthouse progress={lighthouse} participant />
      {expedition}
      <WheelOverlay entries={entries} outcome={showWheel ? reward.wheel : null} onClose={() => setRewards((queue) => queue.slice(1))} />
    </TurnFeedbackContext.Provider>
  );
}
