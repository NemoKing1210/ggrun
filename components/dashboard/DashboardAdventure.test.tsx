// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { BoardJourney, WheelOutcome } from "@/lib/engine";
import { I18nProvider } from "@/lib/i18n/client";
import { getDictionary } from "@/lib/i18n/dictionaries";
import { DashboardAdventure } from "./DashboardAdventure";
import { useTurnFeedbackAction, type TurnFeedbackResult } from "./turn-feedback";

const transport = vi.hoisted(() => ({
  connected: true,
  handlers: new Map<string, (data: unknown) => void>(),
  router: { refresh: vi.fn() },
}));
vi.mock("next/navigation", () => ({ useRouter: () => transport.router }));
vi.mock("@/components/realtime/realtime-provider", () => ({
  useRealtime: () => ({ connected: transport.connected, connects: 1 }),
  useRealtimeEvent: (room: string, event: string, fn: (data: unknown) => void) => {
    transport.handlers.set(`${room}/${event}`, fn);
  },
}));

const t = getDictionary("en");
const move: BoardJourney = {
  id: "m", seasonId: "s", seasonPlayerId: "p", outcome: "passed",
  from: 0, to: 1, segments: [{ kind: "walk", from: 0, to: 1, steps: 1 }],
  dice: [1], landing: "applied", cellType: "bonus", cancelled: false,
};
const wheel: WheelOutcome = {
  kind: "nothing", key: null, polarity: "positive", params: {}, slices: [],
};
const cells = [{ position: 0, cellType: "start" as const }, { position: 1, cellType: "bonus" as const }];

function Submit({ result }: { result: TurnFeedbackResult | Promise<TurnFeedbackResult> }) {
  const send = useTurnFeedbackAction(async () => result);
  return <button onClick={() => void send({}, new FormData())}>Submit</button>;
}

function mount(result: TurnFeedbackResult | Promise<TurnFeedbackResult>) {
  return render(
    <I18nProvider locale="en" t={t}>
      <DashboardAdventure
        userId="u" seasonId="s" seasonSlug="run" entries={{}} loop={false} theme="fantasy" cells={cells}
        player={{ seasonPlayerId: "p", username: "ada", position: 0 }}
      >
        <Submit result={result} />
      </DashboardAdventure>
    </I18nProvider>,
  );
}

beforeEach(() => {
  transport.connected = true;
  transport.handlers.clear();
  vi.useFakeTimers();
  vi.stubGlobal("matchMedia", (query: string) => ({
    media: query, matches: false,
    addListener: () => {}, removeListener: () => {},
    addEventListener: () => {}, removeEventListener: () => {},
  }));
});
afterEach(() => {
  cleanup();
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe("dashboard movement and private rewards", () => {
  it("keeps an unconfirmed result at the last known cell and ignores other participants", async () => {
    mount({});
    await act(async () => { fireEvent.click(screen.getByText("Submit")); });
    act(() => {
      transport.handlers.get("user:u/board:result")?.({ journey: { ...move, seasonPlayerId: "other" }, wheel });
      transport.handlers.get("season:s/board:journey")?.({ ...move, landing: "hidden" });
    });
    expect(screen.queryByText(t.core.dashboard.dicePanelResult)).toBeNull();
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(screen.getByRole("link", { name: t.board.adventure.openBoard }).getAttribute("href"))
      .toBe("/seasons/run/board?cell=0#adventure-map");
  });

  it("shows the confirmed roll before travel and the reward once after landing", async () => {
    mount({ journey: move, wheel });
    await act(async () => { fireEvent.click(screen.getByText("Submit")); });
    expect(screen.getByText(t.core.dashboard.dicePanelResult)).toBeTruthy();
    expect(screen.queryByRole("dialog")).toBeNull();
    act(() => transport.handlers.get("user:u/board:result")?.({ journey: { ...move }, wheel }));
    await act(async () => { await vi.advanceTimersByTimeAsync(650); });
    fireEvent.click(screen.getByRole("button", { name: t.board.adventure.skip }));
    const reward = screen.getByRole("dialog");
    expect(within(reward).getByText(t.iee.wheel.gotNothing)).toBeTruthy();
    fireEvent.click(within(reward).getByRole("button"));
    await act(async () => { await vi.advanceTimersByTimeAsync(500); });
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(screen.getByRole("link", { name: t.board.adventure.openBoard }).getAttribute("href"))
      .toBe("/seasons/run/board?cell=1#adventure-map");
  });

  it("lets an inspected stop open on the full map without changing the player's position", () => {
    const view = mount({});
    fireEvent.click(view.container.querySelector<HTMLButtonElement>('[data-map-stop="1"]')!);
    expect(screen.getByRole("link", { name: t.board.adventure.openBoard }).getAttribute("href"))
      .toBe("/seasons/run/board?cell=1#adventure-map");
    expect(view.container.querySelector('[data-map-stop="0"]')?.getAttribute("aria-label")).toContain("ada");
    expect(view.container.querySelector('[data-map-stop="1"]')?.getAttribute("aria-label")).not.toContain("ada");
  });

  it("keeps the next move at its origin while the player reads a previous reward", async () => {
    mount({});
    const next = { ...move, id: "second", from: 1, to: 0, dice: [2], segments: [{ kind: "walk", from: 1, to: 0, steps: -1 }] };
    act(() => {
      const receive = transport.handlers.get("user:u/board:result")!;
      receive({ journey: move, wheel });
      receive({ journey: next });
    });
    await act(async () => { await vi.advanceTimersByTimeAsync(650); });
    fireEvent.click(screen.getByRole("button", { name: t.board.adventure.skip }));
    expect(screen.getByRole("dialog")).toBeTruthy();
    expect(screen.queryByText(t.core.dashboard.dicePanelResult)).toBeNull();
    expect(screen.getByRole("link", { name: t.board.adventure.openBoard }).getAttribute("href"))
      .toBe("/seasons/run/board?cell=1#adventure-map");
    fireEvent.click(within(screen.getByRole("dialog")).getByRole("button"));
    expect(screen.getByText(t.core.dashboard.dicePanelResult)).toBeTruthy();
    for (const elapsed of [650, 100, 220]) {
      await act(async () => { await vi.advanceTimersByTimeAsync(elapsed); });
    }
    expect(screen.getByRole("link", { name: t.board.adventure.openBoard }).getAttribute("href"))
      .toBe("/seasons/run/board?cell=0#adventure-map");
  });

  it("delivers a judge-approved turn and its private result when playback is interrupted", async () => {
    mount({});
    act(() => transport.handlers.get("user:u/board:result")?.({ journey: move, wheel }));
    expect(screen.getByText(t.core.dashboard.dicePanelResult)).toBeTruthy();
    expect(screen.queryByRole("dialog")).toBeNull();
    act(() => document.dispatchEvent(new Event("visibilitychange")));
    await act(async () => { await vi.advanceTimersByTimeAsync(3000); });
    expect(screen.getByRole("dialog")).toBeTruthy();
    expect(transport.router.refresh).toHaveBeenCalled();
  });

  it("plays the private confirmation while the submitting request is still in flight", async () => {
    const request = Promise.withResolvers<TurnFeedbackResult>();
    const view = mount(request.promise);
    fireEvent.click(screen.getByText("Submit"));
    expect(screen.queryByText(t.core.dashboard.dicePanelResult)).toBeNull();
    act(() => transport.handlers.get("user:u/board:result")?.({ journey: move }));
    expect(screen.getByText(t.core.dashboard.dicePanelResult)).toBeTruthy();
    await act(async () => { await vi.advanceTimersByTimeAsync(650); });
    fireEvent.click(screen.getByRole("button", { name: t.board.adventure.skip }));
    fireEvent.click(view.container.querySelector<HTMLButtonElement>('[data-map-stop="0"]')!);
    await act(async () => { request.resolve({ journey: move }); });
    expect(screen.queryByText(t.core.dashboard.dicePanelResult)).toBeNull();
    expect(screen.getByRole("link", { name: t.board.adventure.openBoard }).getAttribute("href"))
      .toBe("/seasons/run/board?cell=0#adventure-map");
  });

  it("uses the action's own confirmed receipt when the socket is unavailable", async () => {
    transport.connected = false;
    mount({ journey: move, wheel });
    await act(async () => { fireEvent.click(screen.getByText("Submit")); });
    expect(screen.getByText(t.core.dashboard.dicePanelResult)).toBeTruthy();
    await act(async () => { await vi.advanceTimersByTimeAsync(650); });
    fireEvent.click(screen.getByRole("button", { name: t.board.adventure.skip }));
    expect(within(screen.getByRole("dialog")).getByText(t.iee.wheel.gotNothing)).toBeTruthy();
  });
});
