// @vitest-environment jsdom
import { act, cleanup, renderHook } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { BoardJourney } from "@/lib/engine";
import { useBoardJourneys } from "./use-board-journeys";

const io = vi.hoisted(() => ({
  connected: true, connects: 1,
  router: { refresh: vi.fn() },
  handlers: new Map<string, (payload: unknown) => void>(),
}));
vi.mock("next/navigation", () => ({ useRouter: () => io.router }));
vi.mock("@/components/realtime/realtime-provider", () => ({
  useRealtime: () => io,
  useRealtimeEvent: (room: string, event: string, fn: (payload: unknown) => void) => {
    io.handlers.set(`${room}/${event}`, fn);
  },
}));

const players = (position: number) => [{ seasonPlayerId: "p", position }];
const move = (id: string, from: number, to: number): BoardJourney => ({
  id, from, to, seasonId: "s", seasonPlayerId: "p", outcome: "passed", dice: [1],
  segments: [{ kind: "walk", from, to, steps: to - from }], cellType: "penalty", landing: "hidden", cancelled: false,
});
const emit = (j: BoardJourney) => act(() => { io.handlers.get("season:s/board:journey")?.(j); });
const mount = (args: Partial<Parameters<typeof useBoardJourneys>[0]> = {}) =>
  renderHook((props: Parameters<typeof useBoardJourneys>[0]) => useBoardJourneys(props), {
    initialProps: { seasonId: "s", players: players(1), ...args },
  });

beforeEach(() => {
  vi.useFakeTimers();
  io.connected = true;
  io.connects = 1;
  io.handlers.clear();
  io.router.refresh.mockReset();
});
afterEach(() => {
  cleanup();
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe("confirmed board journeys", () => {
  it("orders consecutive moves and keeps the visual position until the next one starts", () => {
    const { result, rerender } = mount();
    const first = move("first", 1, 2);
    emit(first);
    emit(first);
    emit(move("second", 2, 4));
    rerender({ seasonId: "s", players: players(4) });
    expect(result.current.journey?.id).toBe("first");
    expect(result.current.positions.get("p")).toBe(1);
    act(() => result.current.complete("second"));
    expect(result.current.journey?.id).toBe("first");
    act(() => result.current.complete("first"));
    expect(result.current.positions.get("p")).toBe(2);
    expect(result.current.journey?.id).toBe("second");
    act(() => result.current.complete("second"));
    expect(result.current.settled("second")).toBe(true);
    expect(result.current.positions.get("p")).toBe(4);
    emit(first);
    expect(result.current.pending).toBe(false);
    act(() => vi.advanceTimersByTime(250));
    expect(io.router.refresh).toHaveBeenCalledTimes(1);
  });

  it("holds the public copy during dice and then runs the player's private result once", () => {
    const { result, rerender } = mount({ playerId: "p", paused: true });
    const publicMove = move("first", 1, 2);
    emit(publicMove);
    expect(result.current.pending).toBe(true);
    expect(result.current.journey).toBeUndefined();
    const ownMove: BoardJourney = { ...publicMove, landing: "absorbed" };
    act(() => result.current.offerPrivate(ownMove));
    rerender({ seasonId: "s", players: players(2), playerId: "p" });
    expect(result.current.journey?.landing).toBe("absorbed");
    act(() => result.current.complete("first"));
    expect(result.current.settled("first")).toBe(true);
    emit(publicMove);
    expect(result.current.journey).toBeUndefined();
  });

  it("accepts batched private turns individually and uses the public room for relocations and resync", () => {
    const { result } = mount({ playerId: "p", privateTurns: true });
    const first = move("first", 1, 3);
    emit(first);
    expect(result.current.pending).toBe(false);
    act(() => {
      result.current.offerPrivate(first);
      result.current.offerPrivate(move("second", 3, 4));
    });
    expect(result.current.journey?.id).toBe("first");
    act(() => result.current.complete("first"));
    expect(result.current.journey?.id).toBe("second");
    emit({ ...move("relocation", 4, 5), outcome: "relocated" });
    act(() => result.current.complete("second"));
    expect(result.current.journey?.id).toBe("relocation");
    act(() => vi.advanceTimersByTime(250));
    expect(io.router.refresh).toHaveBeenCalledTimes(1);
  });

  it("refreshes the HQ roster once for other players' public moves without playing their turns", () => {
    const { result } = mount({
      playerId: "p", privateTurns: true,
      players: [...players(1), { seasonPlayerId: "q", position: 2 }],
    });
    const other = { ...move("other", 2, 4), seasonPlayerId: "q", seq: 4 };
    emit({ ...other, seasonId: "different" });
    act(() => result.current.offerPrivate(other));
    act(() => vi.advanceTimersByTime(250));
    expect(io.router.refresh).not.toHaveBeenCalled();

    emit(other);
    const swap = { ...move("swap", 4, 6), seasonPlayerId: "q", outcome: "relocated" as const, seq: 5 };
    emit(swap);
    act(() => vi.advanceTimersByTime(250));
    expect(io.router.refresh).toHaveBeenCalledTimes(1);
    expect(result.current.pending).toBe(false);
    expect(result.current.positions.has("q")).toBe(false);

    emit(swap);
    act(() => vi.advanceTimersByTime(250));
    expect(io.router.refresh).toHaveBeenCalledTimes(1);
  });

  it("drops an interrupted chain and a manually corrected snapshot", () => {
    const { result, rerender } = mount();
    emit(move("first", 1, 2));
    emit(move("gap", 4, 5));
    expect(result.current.journey).toBeUndefined();
    expect(result.current.settled("gap")).toBe(true);
    rerender({ seasonId: "s", players: players(5) });
    emit(move("next", 5, 7));
    rerender({ seasonId: "s", players: players(3) });
    expect(result.current.pending).toBe(false);
    expect(result.current.positions.has("p")).toBe(false);
  });

  it("ignores older deliveries and accepts non-consecutive sequence numbers from the shared bus", () => {
    const { result } = mount();
    const push = (j: BoardJourney, seq: number) => act(() => io.handlers.get("season:s/board:journey")?.({ ...j, seq }));
    push(move("first", 1, 2), 18);
    act(() => result.current.complete("first"));
    push(move("stale", 2, 3), 17);
    expect(result.current.pending).toBe(false);
    push(move("second", 2, 3), 25);
    expect(result.current.journey?.id).toBe("second");
  });

  it("applies staff corrections to only the affected player's playback and discards older movement", () => {
    const { result } = mount();
    emit(move("first", 1, 3));
    const sync = (id: string, seq: number) => act(() => io.handlers.get("season:s/board:sync")?.({ seasonId: "s", seasonPlayerId: id, seq }));
    sync("other", 16);
    expect(result.current.journey?.id).toBe("first");
    sync("p", 18);
    expect(result.current.pending).toBe(false);
    act(() => io.handlers.get("season:s/board:journey")?.({ ...move("stale", 1, 3), seq: 17 }));
    expect(result.current.pending).toBe(false);
  });

  it("does not play other rooms or participants in HQ, or turns missed while offline", () => {
    const { result, rerender } = mount({ playerId: "p" });
    emit({ ...move("other-room", 1, 2), seasonId: "different" });
    emit({ ...move("other-player", 1, 2), seasonPlayerId: "someone" });
    expect(result.current.pending).toBe(false);
    emit(move("mine", 1, 2));
    expect(result.current.pending).toBe(true);
    io.connected = false;
    rerender({ seasonId: "s", players: players(1), playerId: "p" });
    expect(result.current.pending).toBe(false);
    io.connected = true;
    io.connects = 2;
    rerender({ seasonId: "s", players: players(2), playerId: "p" });
    emit(move("mine", 1, 2));
    expect(result.current.pending).toBe(false);
  });

  it("treats an unplayed correction and a background tab as current state", () => {
    const { result } = mount();
    emit(move("first", 1, 2));
    act(() => io.handlers.get("season:s/board:event")?.({ seasonId: "s", eventType: "admin_adjustment" }));
    expect(result.current.settled("first")).toBe(true);
    const hidden = vi.spyOn(document, "hidden", "get").mockReturnValue(true);
    emit(move("background", 1, 2));
    expect(result.current.settled("background")).toBe(true);
    hidden.mockRestore();
    act(() => document.dispatchEvent(new Event("visibilitychange")));
    act(() => vi.advanceTimersByTime(250));
    expect(io.router.refresh).toHaveBeenCalledTimes(1);
  });
});
