// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { I18nProvider } from "@/lib/i18n/client";
import { getDictionary } from "@/lib/i18n/dictionaries";
import { seasonRoom, type BoardEventBroadcast } from "@/lib/realtime/protocol";

import { FeedExplorer } from "./feed-explorer";
import type { SerializedFeedRow } from "./feed-wire";

const t = getDictionary("en");

interface CapturedEvent {
  room: string | null;
  event: string;
  handler: (payload: unknown) => void;
}

const realtime = vi.hoisted(() => ({
  connected: true,
  connects: 1,
  watchers: null as number | null,
  events: [] as CapturedEvent[],
}));

vi.mock("@/components/realtime/realtime-provider", () => ({
  useRealtime: () => ({
    socket: null,
    connected: realtime.connected,
    connects: realtime.connects,
    joinRoom: () => Promise.resolve({ ok: true }),
    leaveRoom: () => undefined,
  }),
  useRealtimeConnects: () => realtime.connects,
  usePresence: () => realtime.watchers,
  useRealtimeEvent: (
    room: string | null,
    event: string,
    handler: (payload: unknown) => void,
  ) => {
    realtime.events.push({ room, event, handler });
  },
}));

const row = (over: Partial<SerializedFeedRow> = {}): SerializedFeedRow => ({
  id: "e1",
  seasonId: "s1",
  seasonPlayerId: null,
  eventType: "game_rolled",
  payload: { title: "Doom" },
  createdAt: "2026-06-01T12:00:00.000Z",
  username: "ada",
  displayName: "Ada",
  avatarUrl: null,
  lastSeenAt: null,
  ...over,
});

function jsonResponse(rows: SerializedFeedRow[]) {
  return Promise.resolve({ ok: true, status: 200, json: async () => ({ rows }) } as Response);
}

const fetchMock = vi.fn();

function renderExplorer(over: {
  seasonId?: string;
  status?: "active" | "archived";
  viewerPlayerId?: string;
  initialMine?: boolean;
  initialRows?: SerializedFeedRow[];
  initialFilter?: "all" | "passed" | "moved";
} = {}) {
  return render(
    <I18nProvider locale="en" t={t}>
      <FeedExplorer
        seasonId={over.seasonId ?? "s1"}
        seasonSlug="autumn"
        status={over.status}
        viewerPlayerId={over.viewerPlayerId}
        initialMine={over.initialMine}
        initialRows={over.initialRows ?? [row()]}
        initialFilter={over.initialFilter ?? "all"}
      />
    </I18nProvider>,
  );
}

beforeEach(() => {
  realtime.connected = true;
  realtime.connects = 1;
  realtime.watchers = null;
  realtime.events = [];
  fetchMock.mockReset();
  fetchMock.mockImplementation(() => jsonResponse([]));
  vi.stubGlobal("fetch", fetchMock);
});

afterEach(() => {
  cleanup();
  window.history.replaceState(null, "", "/");
  vi.unstubAllGlobals();
});

describe("FeedExplorer first paint", () => {
  it("renders the server rows without a fetch flash", () => {
    renderExplorer();
    expect(screen.getByText(/rolled a game: “Doom”/)).toBeTruthy();
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("renders every filter tab and marks the initial one active", () => {
    renderExplorer({ initialFilter: "all" });
    const all = screen.getByRole("button", { name: t.feed.filters.all });
    expect(all.getAttribute("aria-pressed")).toBe("true");
    for (const key of ["rolled", "passed", "dropped", "moved", "iee", "challenges", "joined", "system"] as const) {
      expect(screen.getByRole("button", { name: t.feed.filters[key] })).toBeTruthy();
    }
    // "all" is the default so the clear-filter escape hatch stays hidden.
    expect(screen.queryByRole("button", { name: `${t.feed.clearFilter} ×` })).toBeNull();
  });

  it("reports the connected live state from the realtime provider", () => {
    renderExplorer();
    expect(screen.getByText(t.feed.live)).toBeTruthy();
  });

  it("reports offline when the realtime provider is disconnected", () => {
    realtime.connected = false;
    renderExplorer();
    expect(screen.getByText(t.feed.offline)).toBeTruthy();
  });

  it("counts watchers only above one and only while connected", () => {
    realtime.watchers = 3;
    const { unmount } = renderExplorer();
    expect(screen.getByText(/3 watching/)).toBeTruthy();
    unmount();

    realtime.watchers = 1;
    renderExplorer();
    expect(screen.queryByText(/watching/)).toBeNull();
  });
});

describe("FeedExplorer filter switching", () => {
  it("applies My events to any category, keeps links shareable, then clears both filters", async () => {
    window.history.replaceState(null, "", "/seasons/autumn/feed?filter=moved&mine=1");
    const mine = row({ id: "my", seasonPlayerId: "sp1", eventType: "moved", payload: { from: 4, to: 7 } });
    const other = row({ id: "other", seasonPlayerId: "sp2", eventType: "moved", payload: { from: 2, to: 5 } });
    const initialRows = [mine, other, row({ id: "draw", seasonPlayerId: "sp1" })];
    fetchMock.mockImplementation(() => jsonResponse(initialRows));
    renderExplorer({
      initialRows, viewerPlayerId: "sp1", initialMine: true, initialFilter: "moved", status: "archived",
    });
    expect(screen.getByRole("button", { name: t.feed.mine }).getAttribute("aria-pressed")).toBe("true");
    expect(screen.getAllByRole("listitem")).toHaveLength(1);
    expect(screen.getByRole("link", { name: "Show cell 7 on the map" }).getAttribute("href"))
      .toBe("/seasons/autumn/board?cell=7#adventure-map");
    expect(screen.getByText("@ada").closest("a")?.getAttribute("href")).toBe("/players/ada?run=autumn#season-memory");
    expect(screen.queryByText(t.feed.live)).toBeNull();
    expect(screen.queryByText(t.feed.offline)).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: t.feed.filters.all }));
    await waitFor(() => expect(screen.getAllByRole("listitem")).toHaveLength(2));
    expect(window.location.search).toBe("?mine=1");
    fireEvent.click(screen.getByRole("button", { name: `${t.feed.clearFilter} ×` }));
    await waitFor(() => expect(screen.getAllByRole("listitem")).toHaveLength(3));
    expect(window.location.pathname).toBe("/seasons/autumn/feed");
    expect(window.location.search).toBe("");
  });

  it("keeps all public events visible to visitors even on a personal bookmark", () => {
    renderExplorer({ initialMine: true });
    expect(screen.queryByRole("button", { name: t.feed.mine })).toBeNull();
    expect(screen.getByText(/rolled a game: “Doom”/)).toBeTruthy();
  });

  it("includes public item uses targeting the viewer and transfers from their inventory", async () => {
    renderExplorer({ viewerPlayerId: "sp1", initialRows: [
      row({ id: "use", eventType: "item_used", payload: { targetSeasonPlayerId: "sp1" } }),
      row({ id: "theft", eventType: "item_moved", payload: { fromSeasonPlayerId: "sp1" } }),
      row({ id: "unrelated", eventType: "item_moved", payload: { fromSeasonPlayerId: "sp2" } }),
    ] });
    fireEvent.click(screen.getByRole("button", { name: t.feed.mine }));
    await waitFor(() => expect(screen.getAllByRole("listitem")).toHaveLength(2));
    expect(screen.getAllByRole("listitem").map((element) => element.dataset.eventType))
      .toEqual(["item_used", "item_moved"]);
  });

  it("fetches the chosen filter from the API and renders its rows", async () => {
    fetchMock.mockImplementation(() =>
      jsonResponse([row({ id: "p1", eventType: "game_passed", payload: { title: "Halo" } })]),
    );
    renderExplorer();
    fireEvent.click(screen.getByRole("button", { name: t.feed.filters.passed }));

    await waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(1));
    const url = String(fetchMock.mock.calls[0][0]);
    expect(url).toContain("/api/feed?");
    expect(url).toContain("seasonId=s1");
    expect(url).toContain("filter=passed");
    expect(url).toContain("limit=80");

    await waitFor(() => expect(screen.getByText(/passed the game/)).toBeTruthy());
  });

  it("marks the selected tab and offers the clear-filter button", async () => {
    renderExplorer();
    const passed = screen.getByRole("button", { name: t.feed.filters.passed });
    fireEvent.click(passed);
    await waitFor(() => expect(passed.getAttribute("aria-pressed")).toBe("true"));
    const clear = screen.getByRole("button", { name: `${t.feed.clearFilter} ×` });
    fireEvent.click(clear);
    await waitFor(() =>
      expect(
        screen.getByRole("button", { name: t.feed.filters.all }).getAttribute("aria-pressed"),
      ).toBe("true"),
    );
  });

  it("shows the sync-failure alert when the request fails", async () => {
    fetchMock.mockImplementation(() =>
      Promise.resolve({ ok: false, status: 500, json: async () => ({}) } as Response),
    );
    renderExplorer();
    fireEvent.click(screen.getByRole("button", { name: t.feed.filters.moved }));
    const alert = await screen.findByRole("alert", undefined, { timeout: 4000 });
    expect(alert.textContent).toContain(t.feed.syncFailed);
  });
});

describe("FeedExplorer live socket layer", () => {
  it("never inserts another player's live draw into My events", async () => {
    renderExplorer({ viewerPlayerId: "sp1", initialMine: true, initialRows: [row({ seasonPlayerId: "sp1" })] });
    await act(async () => {
      const handle = realtime.events.filter((e) => e.event === "board:event").at(-1)?.handler;
      handle?.(row({ seasonPlayerId: "sp2", payload: { title: "Not mine" } }));
      handle?.(row({ seasonId: "other", seasonPlayerId: "sp1", payload: { title: "Another season" } }));
      handle?.(row({ seasonPlayerId: "sp1", payload: { title: "Mine" } }));
    });
    await waitFor(() => expect(screen.getByText(/“Mine”/)).toBeTruthy());
    expect(screen.queryByText(/“Not mine”/)).toBeNull();
    expect(screen.queryByText(/“Another season”/)).toBeNull();
  });

  it("subscribes to board events for the season room", () => {
    renderExplorer({ seasonId: "season-9" });
    expect(realtime.events.some((e) => e.room === seasonRoom("season-9") && e.event === "board:event")).toBe(
      true,
    );
  });

  it("prepends an optimistic row for an incoming board event", async () => {
    renderExplorer();
    const payload: BoardEventBroadcast = {
      seasonId: "s1",
      seasonPlayerId: "sp1",
      eventType: "game_rolled",
      payload: { title: "Live Game" },
      createdAt: "2026-06-01T13:00:00.000Z",
      username: "ada",
      displayName: "Ada",
      avatarUrl: null,
    };
    expect(realtime.events.some((e) => e.event === "board:event")).toBe(true);
    await act(async () => {
      realtime.events.filter((e) => e.event === "board:event").at(-1)?.handler(payload);
    });
    await waitFor(() => expect(screen.getByText(/“Live Game”/)).toBeTruthy());
  });

  it("refetches after a reconnect", async () => {
    const { rerender } = renderExplorer();
    expect(fetchMock).not.toHaveBeenCalled();
    realtime.connects = 2;
    rerender(
      <I18nProvider locale="en" t={t}>
        <FeedExplorer seasonId="s1" initialRows={[row()]} initialFilter="all" />
      </I18nProvider>,
    );
    await waitFor(() => expect(fetchMock).toHaveBeenCalled());
  });
});
