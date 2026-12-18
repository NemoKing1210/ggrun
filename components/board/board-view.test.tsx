// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import type { BoardCell } from "@/db/schema";
import { NO_ART, type BoardObjectView } from "@/lib/engine";
import { I18nProvider } from "@/lib/i18n/client";
import { getDictionary } from "@/lib/i18n/dictionaries";
import { format } from "@/lib/i18n/format";
import type { LighthouseProgress } from "@/lib/modules/season/service/lighthouse";

import { BoardView, CellTypeIcon, type BoardPlayer, type BoardRoll, type BoardStats } from "./board-view";
import type { CellGuideSettings } from "./cell-guide";

const router = vi.hoisted(() => ({ refresh: vi.fn() }));
vi.mock("next/navigation", () => ({ useRouter: () => router }));
const inspect = vi.hoisted(() => vi.fn());
vi.mock("@/lib/modules/iee/actions/peer-inventory", () => ({ getPeerInventoryAction: inspect }));

const t = getDictionary("en");

const cell = (over: Partial<BoardCell> & { position: number; cellType: BoardCell["cellType"] }): BoardCell => ({
  id: `c-${over.position}`,
  boardId: "b1",
  label: null,
  config: {},
  ...over,
});

const player = (over: Partial<BoardPlayer> & { username: string; position: number }): BoardPlayer => ({
  seasonPlayerId: over.username,
  displayName: null,
  avatarUrl: null,
  lastSeenAt: null,
  balancePoints: 0,
  status: "active",
  streakPass: 0,
  streakDrop: 0,
  rerollsUsed: 0,
  effects: [],
  ...over,
});

const roll = (over: Partial<BoardRoll> & { username: string }): BoardRoll => ({
  displayName: null,
  avatarUrl: null,
  lastSeenAt: null,
  gameTitle: null,
  platform: null,
  rolledAt: new Date().toISOString(),
  status: "rolled",
  coverUrl: null,
  genres: [],
  metacritic: null,
  releasedAt: null,
  description: null,
  playtimeHours: null,
  externalSource: null,
  ...over,
});

const stats: BoardStats = { totalMoves: 12, passedRolls: 7, droppedRolls: 2, rerolls: 1 };

const cells: BoardCell[] = [
  cell({ position: 0, cellType: "start", label: "Alpha" }),
  cell({ position: 1, cellType: "penalty", label: "Beta", config: { amount: -5 } }),
  cell({ position: 2, cellType: "normal", label: "Gamma" }),
];

const renderBoard = (
  over: {
    cells?: BoardCell[];
    players?: BoardPlayer[];
    rolls?: BoardRoll[];
    stats?: BoardStats;
    seasonStartedAt?: string | null;
    objects?: BoardObjectView[];
    initialPosition?: number;
    focusPlayerId?: string;
    milestones?: { positions: number[]; reached: number[] };
    lighthouse?: LighthouseProgress;
    cellSettings?: CellGuideSettings;
  } = {},
) =>
  render(
    <I18nProvider locale="en" t={t}>
      <BoardView
        seasonId="s1"
        theme="expedition"
        loop={false}
        initialPosition={over.initialPosition}
        focusPlayerId={over.focusPlayerId}
        milestones={over.milestones}
        lighthouse={over.lighthouse}
        cellSettings={over.cellSettings}
        cells={over.cells ?? cells}
        players={over.players ?? []}
        rolls={over.rolls ?? []}
        stats={{ ...stats, ...over.stats }}
        seasonStartedAt={over.seasonStartedAt ?? null}
        {...(over.objects ? { objects: over.objects } : {})}
      />
    </I18nProvider>,
  );

beforeEach(() => {
  window.localStorage.clear();
  window.localStorage.setItem("ggrun.board.viewMode", "grid");
  vi.stubGlobal("matchMedia", vi.fn(() => ({ matches: false, addEventListener: vi.fn(), removeEventListener: vi.fn() })));
  vi.stubGlobal(
    "ResizeObserver",
    class {
      observe() {}
      unobserve() {}
      disconnect() {}
    },
  );
});

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe("CellTypeIcon", () => {
  it("draws an icon for every cell type", () => {
    for (const type of ["start", "finish", "penalty", "bonus", "teleport", "event", "custom", "normal"] as const) {
      const { container } = render(<CellTypeIcon type={type} />);
      expect(container.querySelector("svg"), type).not.toBeNull();
      cleanup();
    }
  });
});

describe("BoardView stats", () => {
  it("renders the count tiles from the snapshot", () => {
    renderBoard({ players: [player({ username: "ada", position: 2 })] });
    expect(screen.getByText("12")).toBeTruthy();
    expect(screen.getByText("7")).toBeTruthy();
    expect(screen.getByText("2")).toBeTruthy();
    expect(screen.getByText("1/1")).toBeTruthy();
  });

  it("keeps the first finisher ahead of a player with a higher balance", () => {
    renderBoard({
      players: [
        player({ username: "ada", displayName: "Ada", position: 2, status: "finished" }),
        player({ username: "bob", displayName: "Bob", position: 2, balancePoints: 120 }),
      ],
    });
    const stats = screen.getByRole("region", { name: t.board.stats.title });
    expect(stats.textContent).toContain("Ada");
    expect(stats.textContent).not.toContain("Bob");
  });

  it("shows the leader by furthest cell, then points", () => {
    renderBoard({
      players: [
        player({ username: "bob", displayName: "Bob", position: 1, balancePoints: 120 }),
        player({ username: "ada", displayName: "Ada", position: 1, balancePoints: 90 }),
        player({ username: "cid", displayName: "Cid", position: 0, balancePoints: 500 }),
      ],
    });
    expect(screen.getByRole("region", { name: t.board.stats.title }).textContent).toContain("Bob");
  });

  it("falls back to the no-leader dash with no players", () => {
    renderBoard();
    expect(screen.getAllByText("—").length).toBeGreaterThan(0);
  });

  it("counts only active participants in the ratio", () => {
    renderBoard({
      players: [
        player({ username: "ada", position: 1 }),
        player({ username: "bob", position: 0, status: "eliminated" }),
      ],
    });
    expect(screen.getByText("1/2")).toBeTruthy();
  });
});

describe("BoardView roster", () => {
  it("opens a lone rival’s inventory directly from the token and restores focus", async () => {
    inspect.mockReset().mockResolvedValue({ items: [], statuses: [], itemsHidden: false });
    window.localStorage.clear();
    renderBoard({
      players: [player({ seasonPlayerId: "rival", username: "ada", displayName: "Ada", position: 1, canInspectInventory: true })],
    });
    const name = format(t.iee.panel.peer.title, { name: "Ada" });
    const token = screen.getByRole("button", { name });
    expect(inspect).not.toHaveBeenCalled();
    token.focus();
    fireEvent.click(token);
    await screen.findByRole("dialog", { name });
    expect(inspect).toHaveBeenCalledExactlyOnceWith("rival");
    fireEvent.keyDown(window, { key: "Escape" });
    await waitFor(() => expect(document.activeElement).toBe(token));
  });

  it.each(["token", "cell", "roster"])("opens just the eligible rival’s bag from the %s", async (source) => {
    inspect.mockReset().mockResolvedValue({ items: [], statuses: [], itemsHidden: false });
    window.localStorage.clear();
    renderBoard({
      players: [
        player({ seasonPlayerId: "rival", username: "ada", displayName: "Ada", position: 1, canInspectInventory: true }),
        player({ seasonPlayerId: "self", username: "bob", displayName: "Bob", position: 1, canInspectInventory: false }),
      ],
    });
    if (source === "roster") {
      fireEvent.click(screen.getByRole("button", { name: t.board.roster.title }));
      expect(screen.getByRole("dialog", { name: t.board.stats.title })).toBeTruthy();
    } else {
      fireEvent.click(screen.getByRole("button", { name: source === "token" ? "Players on cell 1" : /^Cell 1 ·/ }));
    }
    const surface = source === "roster"
      ? screen.getByRole("region", { name: t.board.roster.title })
      : screen.getByRole("dialog");
    const name = format(t.iee.panel.peer.title, { name: "Ada" });
    const bag = within(surface).getByRole("button", { name });
    expect(within(surface).queryByRole("button", { name: format(t.iee.panel.peer.title, { name: "Bob" }) })).toBeNull();
    expect(inspect).not.toHaveBeenCalled();
    bag.focus();
    fireEvent.click(bag);
    await screen.findByRole("dialog", { name });
    expect(inspect).toHaveBeenCalledExactlyOnceWith("rival");
    fireEvent.keyDown(window, { key: "Escape" });
    await waitFor(() => expect(document.activeElement).toBe(bag));
    expect(surface.isConnected).toBe(true);
  });

  it("renders each player with status, cell and their current game", () => {
    renderBoard({
      players: [
        player({ username: "ada", displayName: "Ada", position: 2 }),
        player({ username: "bob", displayName: null, position: 0 }),
      ],
      rolls: [roll({ username: "ada", gameTitle: "Doom", platform: "PC", metacritic: 88, genres: ["Action"] })],
    });
    expect(screen.getAllByText("Ada").length).toBeGreaterThan(0);
    expect(screen.getByText("@bob")).toBeTruthy();
    expect(screen.getAllByText(t.core.playerStatuses.active).length).toBe(2);
    expect(screen.getByText("#2")).toBeTruthy();
    expect(screen.getByText("Doom")).toBeTruthy();
    expect(screen.getByText("PC")).toBeTruthy();
    expect(screen.getByText("★ 88")).toBeTruthy();
    expect(screen.getByText("Action")).toBeTruthy();
  });

  it("shows the idle note for a player without a roll", () => {
    renderBoard({ players: [player({ username: "bob", position: 0 })] });
    expect(screen.getAllByText(t.board.roster.noGame).length).toBeGreaterThan(0);
  });

  it("shows the empty roster note when nobody is playing", () => {
    renderBoard();
    expect(screen.getByText(t.board.roster.noGame)).toBeTruthy();
    expect(screen.getByText(new RegExp(t.board.roster.title))).toBeTruthy();
  });
});

describe("BoardView board", () => {
  it("only shows group progress to spectators and keeps the full contribution count after lighting", () => {
    const m = t.board.lighthouse;
    renderBoard({ lighthouse: { contributors: 7, target: 6, contributed: false, lit: true } });
    expect(screen.getByText(m.lit)).toBeTruthy();
    expect(screen.getByText(m.rule)).toBeTruthy();
    expect(screen.queryByText(m.join)).toBeNull();
    expect(screen.queryByText(m.contributed)).toBeNull();
    expect(screen.getByText(format(m.count, { count: 7, target: 6 }))).toBeTruthy();
    const bar = screen.getByRole("progressbar", { name: m.heading });
    expect(bar.getAttribute("aria-valuemax")).toBe("6");
    expect(bar.getAttribute("aria-valuenow")).toBe("6");
    expect(bar.getAttribute("aria-valuetext")).toBe(format(m.progress, { count: 7, target: 6 }));
  });

  it("shows a participant how to add their own light before the first approval", () => {
    const m = t.board.lighthouse;
    renderBoard({
      focusPlayerId: "ada", players: [player({ username: "ada", position: 0 })],
      lighthouse: { contributors: 0, target: 1, contributed: false, lit: false },
    });
    expect(screen.getByText(m.join)).toBeTruthy();
    expect(screen.queryByText(m.contributed)).toBeNull();
    expect(screen.getByRole("progressbar", { name: m.heading }).getAttribute("aria-valuenow")).toBe("0");
    expect(screen.queryByText(m.lit)).toBeNull();
  });

  it("shows the viewer’s next checkpoint in progress and returns to the selected stop", async () => {
    window.localStorage.clear();
    renderBoard({
      focusPlayerId: "ada", players: [player({ username: "ada", position: 0 })],
      milestones: { positions: [1], reached: [] },
    });
    const m = t.board.milestones;
    const stop = screen.getByRole("button", { name: /^Cell 1 ·/ });
    expect(stop.title).toContain(format(m.point, { n: 1 }));
    fireEvent.click(screen.getByRole("button", { name: t.board.field.progress }));
    expect(screen.getByText(format(m.next, { n: 1, distance: 1 }))).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: format(m.point, { n: 1 }) }));
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    expect(document.activeElement).toBe(stop);
  });

  it("keeps the existing grid preference and renders every cell", () => {
    renderBoard();
    expect(screen.queryByRole("region", { name: t.board.lighthouse.heading })).toBeNull();
    expect(screen.getByText("Alpha")).toBeTruthy();
    expect(screen.getByText("Beta")).toBeTruthy();
    expect(screen.getByText("Gamma")).toBeTruthy();
    expect(screen.getByText(/3 CELLS/)).toBeTruthy();
  });

  it("keeps navigation in the menu and dismisses it without losing the map", () => {
    window.localStorage.clear();
    renderBoard();
    const menu = screen.getByRole("button", { name: t.core.nav.menu });
    const nav = () => screen.queryByRole("navigation", { name: t.core.nav.menu });
    expect(nav()).toBeNull();
    fireEvent.click(menu);
    expect(screen.getByRole("link", { name: t.core.nav.rules }).getAttribute("href")).toBe("/rules");
    expect(screen.queryByRole("link", { name: t.core.nav.admin })).toBeNull();
    screen.getByRole("link", { name: t.core.nav.home }).focus();
    fireEvent.keyDown(document, { key: "Escape" });
    expect(document.activeElement).toBe(menu);
    expect(nav()).toBeNull();
    fireEvent.click(menu);
    fireEvent.pointerDown(screen.getByRole("button", { name: /^Cell 1 ·/ }));
    expect(nav()).toBeNull();
    expect(menu.getAttribute("aria-expanded")).toBe("false");
  });

  it("opens the expedition by default or when following a link to a cell", () => {
    window.localStorage.clear();
    renderBoard();
    fireEvent.click(screen.getByRole("button", { name: t.core.nav.menu }));
    expect(screen.getByRole("button", { name: t.board.view.adventure }).getAttribute("aria-pressed")).toBe("true");
    cleanup();
    window.localStorage.setItem("ggrun.board.viewMode", "linear");
    renderBoard({ initialPosition: 0 });
    fireEvent.click(screen.getByRole("button", { name: t.core.nav.menu }));
    expect(screen.getByRole("button", { name: t.board.view.adventure }).getAttribute("aria-pressed")).toBe("true");
    expect(window.localStorage.getItem("ggrun.board.viewMode")).toBe("linear");
  });

  it("opens the same cell inspector from the expedition and returns focus to the stop", async () => {
    window.localStorage.clear();
    const { container } = renderBoard();
    const stop = container.querySelector<HTMLButtonElement>('[data-map-stop="1"]');
    if (!stop) throw new Error("The penalty stop is missing from the adventure map");
    stop.focus();
    fireEvent.click(stop);
    const details = await screen.findByRole("dialog");
    expect(details.textContent).toContain(format(t.board.cell.amount, { n: -5 }));
    fireEvent.keyDown(window, { key: "Escape" });
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    expect(document.activeElement).toBe(stop);
  });

  it("switches to linear mode and persists the choice", async () => {
    renderBoard();
    fireEvent.click(screen.getByRole("button", { name: t.core.nav.menu }));
    const linear = screen.getByRole("button", { name: new RegExp(t.board.view.linear) });
    fireEvent.click(linear);
    expect(linear.getAttribute("aria-pressed")).toBe("true");
    expect(window.localStorage.getItem("ggrun.board.viewMode")).toBe("linear");
    await waitFor(() =>
      expect(screen.getAllByText(t.core.cellTypes.penalty).length).toBeGreaterThan(0),
    );
  });

  it("restores the saved view mode on mount", () => {
    window.localStorage.setItem("ggrun.board.viewMode", "linear");
    renderBoard();
    fireEvent.click(screen.getByRole("button", { name: t.core.nav.menu }));
    expect(
      screen.getByRole("button", { name: new RegExp(t.board.view.linear) }).getAttribute("aria-pressed"),
    ).toBe("true");
  });

  it("marks the cells that hold players", () => {
    const { container } = renderBoard({
      players: [player({ username: "ada", displayName: "Ada", position: 0 })],
    });
    const bubble = Array.from(container.querySelectorAll("span")).find(
      (span) => span.textContent === "1" && span.className.includes("border-amber/60"),
    );
    expect(bubble).toBeTruthy();
  });
});

describe("BoardView cell details", () => {
  const openCell = async (label: string) => {
    const target = screen.getByText(label).closest("button");
    if (!target) throw new Error(`cell button for ${label} not found`);
    fireEvent.click(target);
    return screen.findByRole("dialog");
  };

  it("opens the details modal with the effect and occupants", async () => {
    renderBoard({ players: [player({ username: "ada", displayName: "Ada", position: 1 })] });
    const dialog = await openCell("Beta");
    expect(screen.getByText(t.board.descriptions.penalty)).toBeTruthy();
    expect(dialog.textContent).toContain("Ada");
    expect(dialog.textContent).toContain(format(t.board.cell.amount, { n: -5 }));
  });

  it("describes the actual signed point and step changes even if the host enters a positive penalty amount", async () => {
    renderBoard({ cells: [cell({ position: 1, cellType: "penalty", label: "Toll", config: { amount: 5, steps: 2 } })] });
    const dialog = await openCell("Toll");
    expect(dialog.textContent).toContain(format(t.board.cell.amount, { n: -5 }));
    expect(dialog.textContent).toContain(format(t.board.adventure.walk, { n: -2 }));
  });

  it("shows the normalized teleport destination and only the consequences this season enables", async () => {
    const cellSettings = { size: 5, loop: true, perCellGenre: false, wheels: false, challenges: false };
    renderBoard({ cellSettings, cells: [cell({ position: 1, cellType: "penalty", label: "Portal", config: { effectKey: "teleport", target: 7, amount: 3, genres: ["RPG"] } })] });
    const dialog = await openCell("Portal");
    expect(dialog.textContent).toContain(format(t.board.cell.teleportTarget, { n: 2 }));
    expect(dialog.textContent).not.toContain(t.board.reference.negativeWheel);
    expect(dialog.textContent).not.toContain("RPG");
    expect(dialog.textContent).not.toContain(format(t.board.cell.amount, { n: -3 }));
  });

  it("steps to the next cell and disables the edges", async () => {
    renderBoard();
    const dialog = await openCell("Alpha");
    const prev = screen.getByRole("button", { name: new RegExp(t.board.cell.prevCell) }) as HTMLButtonElement;
    const next = screen.getByRole("button", { name: new RegExp(t.board.cell.nextCell) }) as HTMLButtonElement;
    expect(prev.disabled).toBe(true);
    expect(next.disabled).toBe(false);
    fireEvent.click(next);
    await waitFor(() => expect(dialog.textContent).toContain("Beta"));
    const prevAfter = screen.getByRole("button", {
      name: new RegExp(t.board.cell.prevCell),
    }) as HTMLButtonElement;
    expect(prevAfter.disabled).toBe(false);
  });

  it("closes the modal with Escape", async () => {
    renderBoard();
    await openCell("Gamma");
    fireEvent.keyDown(window, { key: "Escape" });
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
  });
});

describe("BoardView objects on the cells (wave D, spec §6.18)", () => {
  const mine: BoardObjectView = {
    instanceId: "o-1",
    cell: 2,
    key: "mine",
    name: { ru: "Мина", en: "Mine", uk: "Міна" },
    ruleText: { ru: "Ход останавливается.", en: "The move stops there.", uk: "Хід зупиняється." },
    glyph: "FireIcon",
    polarity: "positive",
    art: NO_ART,
    owner: { username: "bob", displayName: "Bob" },
  };

  it("marks the cell an object stands on, in both views", () => {
    const { container } = renderBoard({ objects: [mine] });
    expect(container.querySelectorAll('[data-object="2"]')).toHaveLength(1);
    expect(container.querySelector('[data-object="2"]')!.getAttribute("title")).toBe("Mine");
    fireEvent.click(screen.getByRole("button", { name: t.core.nav.menu }));
    fireEvent.click(screen.getByRole("button", { name: new RegExp(t.board.view.linear) }));
    expect(container.querySelectorAll('[data-object="2"]').length).toBeGreaterThan(0);
  });

  it("the cell's details say what stands there, what it does and whose it is", async () => {
    renderBoard({ objects: [mine] });
    fireEvent.click(screen.getByText("Gamma").closest("button")!);
    const dialog = await screen.findByRole("dialog");
    expect(dialog.textContent).toContain(t.board.cell.object);
    expect(dialog.textContent).toContain("The move stops there.");
    expect(dialog.textContent).toContain(t.board.cell.objectHint);
    expect(screen.getByRole("link", { name: format(t.board.cell.objectBy, { name: "Bob" }) }).getAttribute("href")).toBe("/players/bob");
  });

  it("an object whose owner left says so; a cell without one shows none", async () => {
    renderBoard({ objects: [{ ...mine, owner: null }] });
    fireEvent.click(screen.getByText("Gamma").closest("button")!);
    const dialog = await screen.findByRole("dialog");
    expect(dialog.textContent).toContain(t.board.cell.objectByGone);
    cleanup();
    renderBoard({ objects: [mine] });
    fireEvent.click(screen.getByText("Beta").closest("button")!);
    expect((await screen.findByRole("dialog")).textContent).not.toContain(t.board.cell.object);
  });
});

