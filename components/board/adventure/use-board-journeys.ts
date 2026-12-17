"use client";

import { useCallback, useEffect, useMemo, useReducer, useRef } from "react";
import { useRouter } from "next/navigation";
import { useRealtime, useRealtimeEvent } from "@/components/realtime/realtime-provider";
import type { BoardJourney } from "@/lib/engine";
import { seasonRoom } from "@/lib/realtime/protocol";

type Positions = ReadonlyMap<string, number>;
type Participant = { seasonPlayerId: string; position: number };
type Playback = {
  queue: BoardJourney[];
  /** Completed before the refreshed server snapshot reached the page. */
  landed: Positions;
  seen: string[];
};
type Update =
  | { type: "offer"; journey: BoardJourney; privateResult: boolean; skip: boolean; snapshot: Positions }
  | { type: "complete"; id: string }
  | { type: "snapshot"; previous: Positions; current: Positions }
  | { type: "clear"; playerId?: string };

const initial: Playback = { queue: [], landed: new Map(), seen: [] };

function update(state: Playback, event: Update): Playback {
  if (event.type === "clear") {
    if (!event.playerId) return { ...initial, seen: state.seen };
    const landed = new Map(state.landed);
    landed.delete(event.playerId);
    return { ...state, landed, queue: state.queue.filter((j) => j.seasonPlayerId !== event.playerId) };
  }
  if (event.type === "complete") {
    const first = state.queue[0];
    if (first?.id !== event.id) return state;
    return {
      ...state, queue: state.queue.slice(1),
      landed: new Map(state.landed).set(first.seasonPlayerId, first.to),
    };
  }
  if (event.type === "snapshot") {
    const landed = new Map(state.landed);
    const corrected = new Set<string>();
    const participants = new Set([...landed.keys(), ...state.queue.map((j) => j.seasonPlayerId)]);
    for (const id of participants) {
      const pos = event.current.get(id);
      if (pos !== undefined && pos === event.previous.get(id) && pos !== landed.get(id)) continue;
      landed.delete(id);
      if (!state.queue.some((j) => j.seasonPlayerId === id && (pos === j.from || pos === j.to))) corrected.add(id);
    }
    return { ...state, landed, queue: state.queue.filter((j) => !corrected.has(j.seasonPlayerId)) };
  }

  const { journey } = event;
  if (state.seen.includes(journey.id)) {
    const queued = state.queue.find((j) => j.id === journey.id);
    if (!event.privateResult || !queued || queued === journey) return state;
    return { ...state, queue: state.queue.map((j) => j.id === journey.id ? journey : j) };
  }
  const seen = [...state.seen.slice(-127), journey.id];
  if (event.skip) return { ...state, seen };
  // Bursts should converge to the current board rather than playing several screens of history.
  if (state.queue.length >= 12) return { ...initial, seen };
  const id = journey.seasonPlayerId;
  const previous = state.queue.findLast((j) => j.seasonPlayerId === id)?.to ?? state.landed.get(id);
  const snapshot = event.snapshot.get(id);
  // A server action and its refreshed snapshot can arrive before the socket. Its destination
  // is valid on the first delivery. A break in an existing chain needs a fresh snapshot.
  if (snapshot === undefined || (previous === undefined
    ? snapshot !== journey.from && snapshot !== journey.to
    : previous !== journey.from)) {
    const landed = new Map(state.landed);
    landed.delete(id);
    return { queue: state.queue.filter((j) => j.seasonPlayerId !== id), landed, seen };
  }
  return { ...state, queue: [...state.queue, journey], seen };
}

export function useBoardJourneys({
  seasonId, players, playerId, enabled = true, paused = false, privateTurns = false,
}: {
  seasonId: string;
  players: readonly Participant[];
  playerId?: string;
  enabled?: boolean;
  paused?: boolean;
  /** HQ receives its normal turns with their private consequences on the user channel. */
  privateTurns?: boolean;
}) {
  const router = useRouter();
  const room = seasonRoom(seasonId);
  const { connected, connects } = useRealtime();
  const [state, dispatch] = useReducer(update, initial);
  const snapshot = useMemo(() => new Map(players.map((p) => [p.seasonPlayerId, p.position])), [players]);
  const previous = useRef(snapshot);
  const refreshTimer = useRef<number | null>(null);
  const lastSequence = useRef(0);

  useEffect(() => {
    const before = previous.current;
    previous.current = snapshot;
    if (before.size !== snapshot.size || [...snapshot].some(([id, pos]) => pos !== before.get(id))) {
      dispatch({ type: "snapshot", previous: before, current: snapshot });
    }
  }, [snapshot]);

  const scheduleRefresh = useCallback(() => {
    if (refreshTimer.current !== null || document.hidden) return;
    refreshTimer.current = window.setTimeout(() => {
      refreshTimer.current = null;
      router.refresh();
    }, 180);
  }, [router]);

  const offer = useCallback((journey: BoardJourney, privateResult: boolean) => {
    if (journey.seasonId !== seasonId || (playerId && journey.seasonPlayerId !== playerId)) return;
    if (privateTurns && !privateResult && journey.outcome !== "relocated") return;
    dispatch({ type: "offer", journey, privateResult, snapshot: previous.current, skip: !enabled || document.hidden });
  }, [seasonId, playerId, enabled, privateTurns]);

  const offerPrivate = useCallback((journey: BoardJourney) => offer(journey, true), [offer]);
  useRealtimeEvent(room, "board:journey", (journey) => {
    if (journey.seasonId !== seasonId) return;
    if (journey.seq !== undefined) {
      // The bus sequence spans all rooms, so only an older number proves a stale delivery.
      if (journey.seq <= lastSequence.current) return;
      lastSequence.current = journey.seq;
    }
    // HQ shows everyone's position, even though it only plays the owner's turns.
    scheduleRefresh();
    offer(journey, false);
  });
  useRealtimeEvent(room, "board:event", (event) => {
    if (event.seasonId !== seasonId) return;
    if (event.eventType === "admin_adjustment") dispatch({ type: "clear", playerId: event.seasonPlayerId ?? undefined });
    if (event.eventType === "season_reset" || event.eventType === "season_started") dispatch({ type: "clear" });
  });
  useRealtimeEvent(room, "board:sync", (event) => {
    if (event.seasonId !== seasonId) return;
    if (event.seq !== undefined && event.seq <= lastSequence.current) return;
    if (event.seq !== undefined) lastSequence.current = event.seq;
    dispatch({ type: "clear", playerId: event.seasonPlayerId });
  });
  useEffect(() => {
    if (!enabled || !connected) dispatch({ type: "clear" });
  }, [enabled, connected, seasonId, playerId]);
  useEffect(() => {
    const onVisibility = () => {
      dispatch({ type: "clear" });
      if (!document.hidden) scheduleRefresh();
    };
    document.addEventListener("visibilitychange", onVisibility);
    return () => {
      document.removeEventListener("visibilitychange", onVisibility);
      if (refreshTimer.current !== null) window.clearTimeout(refreshTimer.current);
      refreshTimer.current = null;
    };
  }, [scheduleRefresh, seasonId]);
  // The shared season refresh component already reloads on reconnect.
  useEffect(() => {
    lastSequence.current = 0;
    if (connects > 1) dispatch({ type: "clear" });
  }, [connects, seasonId]);

  const positions = useMemo(() => {
    const overrides = new Map(state.landed);
    for (let i = state.queue.length - 1; i >= 0; i--) {
      const j = state.queue[i];
      overrides.set(j.seasonPlayerId, j.from);
    }
    return overrides;
  }, [state.landed, state.queue]);
  const complete = useCallback((id: string) => dispatch({ type: "complete", id }), []);
  const settled = useCallback((id: string) =>
    state.seen.includes(id) && !state.queue.some((j) => j.id === id), [state.seen, state.queue]);
  return { journey: enabled && !paused ? state.queue[0] : undefined, pending: state.queue.length > 0, positions, complete, settled, offerPrivate };
}
