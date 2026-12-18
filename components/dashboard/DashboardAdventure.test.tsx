// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { BoardJourney, WheelOutcome } from "@/lib/engine";
import { I18nProvider } from "@/lib/i18n/client";
import { getDictionary } from "@/lib/i18n/dictionaries";
import { format } from "@/lib/i18n/format";
import type { LighthouseProgress } from "@/lib/modules/season/service/lighthouse";
import { DashboardAdventure } from "./DashboardAdventure";
import { InventoryLauncher } from "./InventoryLauncher";
import { useTurnFeedbackAction, type TurnFeedbackResult } from "./turn-feedback";

const transport = vi.hoisted(() => ({
  connected: true,
  handlers: new Map<string, (data: unknown) => void>(),
  router: { refresh: vi.fn() },
}));
vi.mock("next/navigation", () => ({ useRouter: () => transport.router }));
vi.mock("@/lib/modules/iee/actions/peer-inventory", () => ({
  getPeerInventoryAction: async () => ({ items: [], statuses: [], itemsHidden: false }),
}));
vi.mock("@/lib/modules/iee/actions", () => ({ useItemAction: vi.fn(), pickGamesAction: vi.fn() }));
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
const cells = [{ position: 0, cellType: "start" as const }, { position: 1, cellType: "bonus" as const, config: { amount: 4, genres: ["RPG"] } }];

function Submit({ result }: { result: TurnFeedbackResult | Promise<TurnFeedbackResult> }) {
  const send = useTurnFeedbackAction(async () => result);
  return <button onClick={() => void send({}, new FormData())}>Submit</button>;
}

function mount(
  result: TurnFeedbackResult | Promise<TurnFeedbackResult>,
  withInventory = false,
  milestones?: { positions: number[]; reached: number[] },
  lighthouse?: LighthouseProgress,
  memoryHref?: string,
) {
  return render(
    <I18nProvider locale="en" t={t}>
      <DashboardAdventure
        userId="u" seasonId="s" seasonSlug="run" entries={{}} loop={false} theme="fantasy" cells={cells}
        milestones={milestones}
        lighthouse={lighthouse}
        turnState={{ latestMove: move.id, hasGame: false, balance: 4, wheelReady: false, memoryHref }}
        cellSettings={{ size: 2, loop: false, perCellGenre: true, wheels: true, challenges: false }}
        roster={[{ seasonPlayerId: "p", username: "ada", position: 0 }, { seasonPlayerId: "q", username: "eve", position: 1, canInspectInventory: withInventory }]}
        player={{ seasonPlayerId: "p", username: "ada", position: 0 }}
        equipment={withInventory && <InventoryLauncher userId="u" items={[]} statuses={[]} targets={[]} allowTargeting />}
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
  it("keeps the runner's confirmed light visible with the map folded", () => {
    const m = t.board.lighthouse;
    mount({}, false, undefined, { contributors: 2, target: 3, contributed: true, lit: false });
    fireEvent.click(screen.getByRole("button", { name: `${t.core.dashboard.route} #0` }));
    const lighthouse = within(screen.getByRole("region", { name: m.heading }));
    expect(lighthouse.getByRole("progressbar").getAttribute("aria-valuenow")).toBe("2");
    expect(lighthouse.getByText(m.contributed)).toBeTruthy();
    expect(lighthouse.queryByText(m.join)).toBeNull();
    expect(lighthouse.queryByText(m.lit)).toBeNull();
  });

  it("keeps checkpoint progress and the reward in HQ while the map is folded", () => {
    const m = t.board.milestones;
    mount({}, false, { positions: [1], reached: [] });
    const toggle = screen.getByRole("button", { name: `${t.core.dashboard.route} #0` });
    const point = format(m.point, { n: 1 });
    expect(screen.getByRole("button", { name: point })).toBeTruthy();
    fireEvent.click(toggle);
    const strip = within(screen.getByRole("region", { name: m.heading }));
    expect(strip.getByText(point)).toBeTruthy();
    expect(strip.getByText(format(m.next, { n: 1, distance: 1 }))).toBeTruthy();
    expect(strip.getByText(format(m.progress, { count: 0, total: 1 }))).toBeTruthy();
    expect(strip.getByText(m.reward)).toBeTruthy();
    fireEvent.click(toggle);
    expect(screen.getByRole("button", { name: point })).toBeTruthy();
  });

  it("counts the steps to cross a checkpoint in folded HQ even on a different lane", () => {
    const m = t.board.milestones;
    render(
      <I18nProvider locale="en" t={t}>
        <DashboardAdventure
          userId="u" seasonId="s" seasonSlug="run" entries={{}} loop={false} theme="fantasy"
          cells={Array.from({ length: 11 }, (_, position) => ({ position, cellType: "normal" as const }))}
          rules={{ passDiceCount: 1, sides: 6, bonusAddsToRollOnPass: false, crossroads: true }}
          milestones={{ positions: [8], reached: [] }}
          player={{ seasonPlayerId: "p", username: "ada", position: 6 }}
        >
          <Submit result={{}} />
        </DashboardAdventure>
      </I18nProvider>,
    );
    fireEvent.click(screen.getByRole("button", { name: `${t.core.dashboard.route} #6` }));
    const strip = within(screen.getByRole("region", { name: m.heading }));
    expect(strip.getByText(format(m.next, { n: 8, distance: 1 }))).toBeTruthy();
  });

  it("waits for the peer preview to close before revealing a reward", async () => {
    mount({}, true);
    const title = format(t.iee.panel.peer.title, { name: "eve" });
    await act(async () => { fireEvent.click(screen.getByRole("button", { name: title })); });
    const preview = screen.getByRole("dialog", { name: title });
    act(() => transport.handlers.get("user:u/board:result")?.({ wheel }));
    expect(screen.getAllByRole("dialog")).toEqual([preview]);
    fireEvent.click(within(preview).getByRole("button", { name: t.core.dashboard.close }));
    await act(async () => { await vi.advanceTimersByTimeAsync(200); });
    expect(within(screen.getByRole("dialog")).getByText(t.iee.wheel.gotNothing)).toBeTruthy();
  });

  it("holds a private reward until the player closes the inventory", async () => {
    mount({}, true);
    fireEvent.click(screen.getByRole("button", { name: new RegExp(t.iee.panel.openBag, "i") }));
    const bag = screen.getByRole("dialog", { name: t.iee.panel.inventory });
    act(() => transport.handlers.get("user:u/board:result")?.({ wheel }));
    expect(screen.getAllByRole("dialog")).toEqual([bag]);
    fireEvent.click(within(bag).getByRole("button", { name: t.core.dashboard.close }));
    await act(async () => { await vi.advanceTimersByTimeAsync(200); });
    expect(within(screen.getByRole("dialog")).getByText(t.iee.wheel.gotNothing)).toBeTruthy();
  });

  it("keeps the game and board link available when folded and opens the route for a confirmed turn", async () => {
    mount({ journey: move });
    const toggle = screen.getByRole("button", { name: `${t.core.dashboard.route} #0` });
    fireEvent.click(toggle);
    expect(toggle.getAttribute("aria-expanded")).toBe("false");
    expect(screen.queryByRole("button", { name: t.board.reference.guide })).toBeNull();
    expect(screen.getByRole("link", { name: t.board.adventure.openBoard }).getAttribute("href"))
      .toBe("/seasons/run/board?cell=0#adventure-map");
    await act(async () => { fireEvent.click(screen.getByText("Submit")); });
    expect(toggle.getAttribute("aria-expanded")).toBe("true");
    await act(async () => { await vi.advanceTimersByTimeAsync(650); });
    fireEvent.click(screen.getByRole("button", { name: t.board.adventure.skip }));
    expect(toggle.getAttribute("aria-expanded")).toBe("false");
    expect(toggle.textContent).toContain("#1");
    expect(screen.getByText(format(t.profile.memory.move, { from: 0, to: 1 }))).toBeTruthy();
    expect(screen.getByRole("link", { name: t.profile.route.nextGame }).getAttribute("href")).toBe("#hq-current-game");
  });

  it("links directly to the finished run instead of offering another game", async () => {
    const href = "/players/ada?run=run#season-memory";
    mount({ journey: move }, false, undefined, undefined, href);
    await act(async () => { fireEvent.click(screen.getByText("Submit")); });
    await act(async () => { await vi.advanceTimersByTimeAsync(650); });
    fireEvent.click(screen.getByRole("button", { name: t.board.adventure.skip }));
    expect(screen.getByRole("link", { name: t.core.dashboard.seasonMemory }).getAttribute("href")).toBe(href);
    expect(screen.queryByRole("link", { name: t.profile.route.nextGame })).toBeNull();
  });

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

  it("opens a stop in HQ with its configured rules, occupant and link to the same public cell", async () => {
    const view = mount({});
    const stop = view.container.querySelector<HTMLButtonElement>('[data-map-stop="1"]')!;
    stop.focus();
    fireEvent.click(stop);
    const details = within(screen.getByRole("dialog", { name: format(t.board.adventure.cell, { n: 1 }) }));
    expect(details.getByText(format(t.board.cell.amount, { n: "+4" }))).toBeTruthy();
    expect(details.getByText(t.board.reference.positiveWheel)).toBeTruthy();
    expect(details.getByText(format(t.board.reference.nextGameGenres, { genres: "rpg" }))).toBeTruthy();
    expect(details.getByRole("link", { name: "eve" }).getAttribute("href")).toBe("/players/eve");
    expect(details.getByRole("link", { name: t.board.adventure.openBoard }).getAttribute("href"))
      .toBe("/seasons/run/board?cell=1#adventure-map");
    fireEvent.click(details.getByRole("button", { name: t.board.cell.prevCell }));
    expect(within(screen.getByRole("dialog")).getByRole("link", { name: "ada" }).getAttribute("href")).toBe("/players/ada");
    fireEvent.keyDown(window, { key: "Escape" });
    await act(async () => { await vi.advanceTimersByTimeAsync(200); });
    expect(document.activeElement).toBe(stop);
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

  it("keeps a private reward queued while the player reads a cell", async () => {
    const view = mount({});
    fireEvent.click(view.container.querySelector<HTMLButtonElement>('[data-map-stop="1"]')!);
    act(() => transport.handlers.get("user:u/board:result")?.({ journey: move, wheel }));
    act(() => document.dispatchEvent(new Event("visibilitychange")));
    await act(async () => { await vi.advanceTimersByTimeAsync(2000); });
    expect(screen.getAllByRole("dialog")).toHaveLength(1);
    expect(screen.queryByText(t.iee.wheel.gotNothing)).toBeNull();
    fireEvent.click(within(screen.getByRole("dialog")).getByRole("button", { name: t.core.gameInfo.close }));
    await act(async () => { await vi.advanceTimersByTimeAsync(200); });
    expect(within(screen.getByRole("dialog")).getByText(t.iee.wheel.gotNothing)).toBeTruthy();
  });

  it("keeps the guide open when a submitted turn returns, then offers its reward once", async () => {
    const request = Promise.withResolvers<TurnFeedbackResult>();
    mount(request.promise);
    fireEvent.click(screen.getByText("Submit"));
    fireEvent.click(screen.getByRole("button", { name: t.board.reference.guide }));
    const guide = screen.getByRole("dialog", { name: t.board.reference.guide });
    const result = { journey: move, wheel };
    act(() => transport.handlers.get("user:u/board:result")?.(result));
    await act(async () => { request.resolve(result); });
    for (const elapsed of [650, 100, 220]) {
      await act(async () => { await vi.advanceTimersByTimeAsync(elapsed); });
    }
    expect(screen.getAllByRole("dialog")).toEqual([guide]);
    expect(screen.queryByText(t.iee.wheel.gotNothing)).toBeNull();
    fireEvent.click(within(guide).getByRole("button", { name: t.core.gameInfo.close }));
    await act(async () => { await vi.advanceTimersByTimeAsync(200); });
    const reward = within(screen.getByRole("dialog"));
    expect(reward.getByText(t.iee.wheel.gotNothing)).toBeTruthy();
    fireEvent.click(reward.getByRole("button"));
    await act(async () => { await vi.advanceTimersByTimeAsync(200); });
    expect(screen.queryByRole("dialog")).toBeNull();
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
