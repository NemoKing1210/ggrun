// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { routeFromTemplate } from "@/lib/engine/board/route";
import { NO_ART } from "@/lib/engine/types";
import { I18nProvider } from "@/lib/i18n/client";
import { getDictionary } from "@/lib/i18n/dictionaries";
import { format } from "@/lib/i18n/format";
import type { AdventurePlayer } from "../adventure/layout";
import type { InspectableCell } from "../cell-guide";
import { RouteField } from "./RouteField";
import { useFieldGoal } from "./use-field-goal";

const t = getDictionary("en");
const { field: f, adventure: a, reference } = t.board;
const cells: InspectableCell[] = Array.from({ length: 40 }, (_, position) => ({ position, cellType: "normal" }));
cells[3] = { position: 3, cellType: "teleport", config: { target: 16 } };
cells[5] = { position: 5, cellType: "penalty" };
const players: AdventurePlayer[] = [
  { seasonPlayerId: "me", username: "Ari", position: 1 },
  { seasonPlayerId: "rival", username: "Kai", position: 29, balancePoints: 2,
    currentGame: { title: "Lighthouse", description: null, genres: [], platform: null } },
];

type Props = Partial<Parameters<typeof RouteField>[0]> & { seasonId?: string };
function Field({ seasonId = "summer", focusPlayerId = "me", ...props }: Props) {
  const marker = useFieldGoal(seasonId, focusPlayerId);
  return (
    <I18nProvider locale="en" t={t}>
      <RouteField
        cells={cells} players={players} focusPlayerId={focusPlayerId} theme="expedition" loop={false}
        rules={{ sides: 6, passDiceCount: 1, bonusAddsToRollOnPass: true }}
        {...marker} {...props}
      />
    </I18nProvider>
  );
}

const field = (n = cells.length) => screen.getByRole("region", { name: format(f.mapTitle, { n }) });
const cell = (n: number) => screen.getByLabelText(new RegExp(`^Cell ${n} ·`));
const click = (name: string) => fireEvent.click(screen.getByRole("button", { name }));
const goal = (n: number) => format(f.goal, { n });

function camera(width: number, height: number, viewport = field()) {
  Object.defineProperties(viewport, { clientWidth: { value: width }, clientHeight: { value: height } });
  const offset = (n: number) => {
    const { left, top } = cell(n).parentElement!.style;
    return { x: parseFloat(left) - width / 2, y: parseFloat(top) - height / 2 };
  };
  return {
    panTo(n: number) {
      const { x, y } = offset(n);
      viewport.scrollLeft = x;
      viewport.scrollTop = y;
    },
    isCentered(n: number) {
      const { x, y } = offset(n);
      return Math.hypot(viewport.scrollLeft - x, viewport.scrollTop - y) < 2;
    },
  };
}

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  window.localStorage.clear();
});

it("locates the runner from overview and remembers a dismissed first-visit hint", () => {
  const view = render(<Field workspace={{ title: "Test" }} />);
  expect(screen.getByText(f.firstVisit)).toBeTruthy();
  click(t.core.dashboard.close);
  expect(screen.queryByText(f.firstVisit)).toBeNull();
  click(f.findMe);
  expect(field().closest("[data-scale]")?.getAttribute("data-scale")).toBe("standard");
  view.unmount();
  render(<Field workspace={{ title: "Test" }} />);
  expect(screen.queryByText(f.firstVisit)).toBeNull();
});

it("uses the available space for the public map and returns to a full overview after inspecting a biome", () => {
  let resize: () => void = () => {};
  vi.stubGlobal("ResizeObserver", class {
    constructor(update: () => void) { resize = update; }
    observe() {}
    disconnect() {}
  });
  const course = Array.from({ length: 120 }, (_, position) => ({ position, cellType: "normal" as const }));
  render(<Field cells={course} workspace={{ title: "Grand expedition" }} route={routeFromTemplate("trail")}
    rules={{ sides: 6, passDiceCount: 1, bonusAddsToRollOnPass: false, crossroads: true }} />);
  const viewport = field(course.length);
  const canvas = viewport.firstElementChild as HTMLElement;
  const available = (width: number, height: number) => {
    Object.defineProperties(viewport, {
      clientWidth: { configurable: true, value: width }, clientHeight: { configurable: true, value: height },
    });
    act(resize);
    expect([canvas.style.width, canvas.style.height]).toEqual([`${width}px`, `${height}px`]);
  };
  available(1366, 566);
  expect(screen.queryByText(t.board.forks.move)).toBeNull();
  click(format(t.board.forks.switchView, { name: a.landscapes.waterfront, range: "90–119" }));
  expect([viewport.scrollLeft, viewport.scrollTop]).toEqual([0, 566]);
  expect(screen.getByText(t.board.forks.move)).toBeTruthy();
  click(f.overview);
  expect([canvas.style.width, canvas.style.height]).toEqual(["1366px", "566px"]);
  fireEvent.wheel(viewport, { clientX: 1000, clientY: 94, deltaY: -120, ctrlKey: true });
  expect(canvas.style.width).toBe("1366px");
  fireEvent.wheel(viewport, { clientX: 1000, clientY: 94, deltaY: -120 });
  expect([viewport.scrollLeft, viewport.scrollTop]).toEqual([1366, 0]);
  click(f.large);
  click(f.fit);
  expect([canvas.style.width, canvas.style.height]).toEqual(["1366px", "566px"]);
  available(390, 596);
  click(format(t.board.forks.switchView, { name: a.landscapes.waterfront, range: "90–119" }));
  expect([viewport.scrollLeft, viewport.scrollTop]).toEqual([390, 0]);
  expect(document.activeElement).toBe(cell(90));
});

describe("season field", () => {
  it("finds expedition sites without changing the followed player or a private goal", () => {
    const e = t.board.expedition;
    const bridge = { kind: "bridge", position: 13, state: "open", contributors: 1, target: 3 } as const;
    const dome = { kind: "observatory", position: 26, state: "hidden", contributors: 0, target: 3 } as const;
    const view = render(<Field sites={[bridge, dome]} goal={5} />);
    const strip = within(screen.getByRole("group", { name: e.heading }));
    expect(strip.getAllByRole("button")).toHaveLength(2);
    expect(cell(13).title).toContain(format(e.progress, { count: 1, target: 3 }));
    expect(cell(26).title).toContain(format(e.discover, { position: 26 }));
    expect(cell(26).title).not.toContain(format(e.progress, { count: 0, target: 3 }));
    fireEvent.change(screen.getByRole("combobox", { name: a.follow }), { target: { value: "rival" } });
    click(format(e.locate, { name: e.bridge.name, position: 13, state: e.open }));
    expect(document.activeElement).toBe(cell(13));
    expect(screen.getByText(/Following Kai · #29/)).toBeTruthy();
    expect(screen.getByText(goal(5))).toBeTruthy();
    view.rerender(<Field sites={[{ ...bridge, state: "completed", contributors: 4 }]} goal={5} />);
    expect(cell(13).title).toContain(format(e.progress, { count: 4, target: 3 }));
    expect(cell(26).title).not.toContain(e.observatory.name);
    click(format(e.locate, { name: e.bridge.name, position: 13, state: e.completed }));
    expect(document.activeElement).toBe(cell(13));
    view.rerender(<Field loop sites={[bridge]} />);
    expect(screen.queryByRole("group", { name: e.heading })).toBeNull();
    expect(cell(13).title).not.toContain(e.bridge.name);
    view.rerender(<Field sites={[{ ...bridge, position: 99 }]} />);
    expect(screen.queryByRole("group", { name: e.heading })).toBeNull();
  });

  it("keeps all controls on a landmark with a portal, checkpoint, player and object", async () => {
    const e = t.board.expedition;
    const select = vi.fn();
    render(<Field onSelectCell={select} players={[{ ...players[0], position: 3 }]}
      milestones={{ positions: [3], reached: [3] }} sites={[
        { kind: "observatory", position: 3, state: "completed", contributors: 2, target: 2 },
      ]} objects={[{
        instanceId: "gate", cell: 3, key: "gate", glyph: null, polarity: "negative", art: NO_ART,
        name: { en: "Gate", ru: "Gate", uk: "Gate" }, ruleText: { en: "Stop here.", ru: "", uk: "" }, owner: null,
      }]} />);
    click(f.overview);
    click(f.pick);
    click(format(e.locate, { name: e.observatory.name, position: 3, state: e.completed }));
    expect(document.activeElement).toBe(cell(3));
    expect(cell(3).title).toContain(format(t.board.cell.teleportTarget, { n: 16 }));
    expect(cell(3).title).toContain(format(t.board.milestones.reached, { n: 3 }));
    expect(cell(3).title).toContain(e.observatory.name);
    fireEvent.click(cell(3));
    expect(screen.getByText(goal(3))).toBeTruthy();
    fireEvent.keyDown(cell(3), { key: "ArrowRight" });
    expect(document.activeElement).toBe(cell(4));
    click(format(reference.playersButton, { n: 3 }));
    expect(within(screen.getByRole("dialog")).getByRole("link", { name: "Ari" }).getAttribute("href")).toBe("/players/Ari");
    fireEvent.keyDown(window, { key: "Escape" });
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    click(format(reference.objectsButton, { n: 3 }));
    expect(within(screen.getByRole("dialog")).getByText("Stop here.")).toBeTruthy();
    fireEvent.keyDown(window, { key: "Escape" });
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    expect(select).not.toHaveBeenCalled();
    fireEvent.click(cell(3));
    expect(select).toHaveBeenCalledExactlyOnceWith(3);
  });

  it("shows signed displacement of the main path for a generated fork", () => {
    const route = cells.slice();
    route[3] = { position: 3, cellType: "penalty", config: { steps: 1 } };
    route[5] = { position: 5, cellType: "bonus", config: { steps: 1 } };
    const rules = { sides: 6, passDiceCount: 1, bonusAddsToRollOnPass: false, bypasses: true };
    render(<Field cells={route} rules={rules} />);
    const f = t.board.bypass;
    expect(screen.getByText(`${format(f.bonus, { n: 5, sum: 4 })} · ${format(f.shift, { n: "+1" })}`)).toBeTruthy();
    expect(screen.getByText(`${format(f.penalty, { n: 3, sum: 2 })} · ${format(f.shift, { n: -1 })}`)).toBeTruthy();
  });

  it("shows both base throws on the fork of the runner being followed", () => {
    const route = cells.slice();
    route[3] = { position: 3, cellType: "bonus" };
    const rules = { sides: 6, passDiceCount: 1, bonusAddsToRollOnPass: true, bypasses: true };
    render(<Field cells={route} rules={rules} />);
    expect(screen.getByText(format(t.board.bypass.bonus, { n: 3, sum: 2 }))).toBeTruthy();
    expect(screen.getByText(format(t.board.bypass.penalty, { n: 5, sum: 4 }))).toBeTruthy();
    fireEvent.change(screen.getByRole("combobox", { name: a.follow }), { target: { value: "rival" } });
    expect(screen.queryByText(t.board.bypass.preview)).toBeNull();
  });

  it("explains the paid stop and the portal exit only to the runner following their own token", () => {
    render(<Field rules={{ sides: 6, passDiceCount: 1, bonusAddsToRollOnPass: true, stopAvailable: true }} />);
    click(f.pick);
    fireEvent.click(cell(3));
    const hint = format(t.iee.stops.forecast, { dice: "3–6", end: 16 });
    expect(screen.getByText(hint)).toBeTruthy();
    expect(screen.queryByText(f.beyond)).toBeNull();
    fireEvent.change(screen.getByRole("combobox", { name: a.follow }), { target: { value: "rival" } });
    expect(screen.queryByText(hint)).toBeNull();
  });

  it("keeps the viewer’s checkpoints after a setback and while following someone else", () => {
    const m = t.board.milestones;
    const milestones = { positions: [6, 12, 18], reached: [6] };
    const view = render(<Field milestones={milestones} />);
    const strip = within(screen.getByRole("region", { name: m.heading }));
    const next = format(m.next, { n: 12, distance: 11 });
    expect(strip.getByText(format(m.progress, { count: 1, total: 3 }))).toBeTruthy();
    expect(strip.getByText(m.reward)).toBeTruthy();
    expect(strip.getByText(next)).toBeTruthy();
    expect(cell(6).title).toContain(format(m.reached, { n: 6 }));
    expect(cell(12).title).toContain(format(m.point, { n: 12 }));

    fireEvent.change(screen.getByRole("combobox", { name: a.follow }), { target: { value: "rival" } });
    expect(strip.getByText(next)).toBeTruthy();
    click(format(m.point, { n: 12 }));
    expect(document.activeElement).toBe(cell(12));
    expect(screen.queryByText(goal(12))).toBeNull();
    view.rerender(<Field milestones={{ ...milestones, reached: [6, 12, 18] }} />);
    expect(strip.getByText(m.complete)).toBeTruthy();
    expect(strip.queryByText(m.reward)).toBeNull();
    expect(cell(12).title).toContain(format(m.reached, { n: 12 }));
  });

  it("previews the next region after a retreat and locates chapters by actual cell", () => {
    const m = t.board.milestones;
    const milestones = {
      positions: [11, 22, 34], reached: [11],
      chapters: [
        { theme: "expedition", slot: 1, position: 11, track: "mastery" },
        { theme: "expedition", slot: 2, position: 22, track: "discovery" },
        { theme: "expedition", slot: 3, position: 34, track: "community" },
      ],
    } satisfies NonNullable<Props["milestones"]>;
    const view = render(<Field milestones={milestones} />);
    const strip = within(screen.getByRole("region", { name: m.heading }));
    expect(strip.getByText(format(m.progress, { count: 1, total: 3 }))).toBeTruthy();
    expect(strip.getByText(format(m.next, { n: 22, distance: 21 }))).toBeTruthy();
    expect(strip.getByAltText("").getAttribute("src")).toBe("/adventure/wetlands.webp");
    expect(strip.getByText(m.scenes.wetlands)).toBeTruthy();
    expect(strip.getByText(format(m.preferred, { track: t.iee.challengeTracks.discovery }))).toBeTruthy();
    click(format(m.landmark, { checkpoint: format(m.reached, { n: 11 }), name: a.landscapes.quarry }));
    expect(document.activeElement).toBe(cell(11));
    view.rerender(<Field focusPlayerId="guest" milestones={milestones} />);
    expect(strip.queryByText(m.scenes.wetlands)).toBeNull();
    expect(strip.queryByText(/You reached/)).toBeNull();
    click(format(m.landmark, { checkpoint: format(m.point, { n: 34 }), name: a.landscapes.waterfront }));
    expect(document.activeElement).toBe(cell(34));
    view.rerender(<Field milestones={{ ...milestones, reached: milestones.positions }} />);
    expect(strip.getByText(m.complete)).toBeTruthy();
    expect(strip.queryByAltText("")).toBeNull();
  });

  it("locates a stamped chapter without exposing a followed runner's stamp", () => {
    const milestones = {
      positions: [6], reached: [6],
      chapters: [{ theme: "fantasy", slot: 1, position: 6, track: "mastery", stamped: true }],
    } satisfies NonNullable<Props["milestones"]>;
    const view = render(<Field milestones={milestones} />);
    const title = "You reached checkpoint #6 · Stamp · Dwarven Forge";
    click(title);
    expect(document.activeElement).toBe(cell(6));
    view.rerender(<Field focusPlayerId="guest" milestones={milestones} />);
    expect(screen.queryByRole("button", { name: title })).toBeNull();
  });

  it("shows spectators only the public checkpoint locations and never infers progress from a token", () => {
    const m = t.board.milestones;
    const milestones = { positions: [6, 12, 18], reached: [6] };
    const view = render(<Field focusPlayerId="guest" milestones={milestones} />);
    const strip = within(screen.getByRole("region", { name: m.heading }));
    expect(strip.getAllByRole("button")).toHaveLength(3);
    expect(strip.queryByText(m.reward)).toBeNull();
    expect(strip.queryByText(/You reached/)).toBeNull();
    expect(cell(6).title).toContain(format(m.point, { n: 6 }));

    view.rerender(<Field focusPlayerId="rival" milestones={milestones} />);
    expect(strip.getByText(format(m.progress, { count: 1, total: 3 }))).toBeTruthy();
    expect(strip.queryByText(m.complete)).toBeNull();
    expect(strip.queryByText(m.reward)).toBeNull();
    view.rerender(<Field milestones={{ positions: [], reached: [] }} />);
    expect(screen.queryByRole("region", { name: m.heading })).toBeNull();
    view.rerender(<Field loop milestones={milestones} />);
    expect(screen.queryByRole("region", { name: m.heading })).toBeNull();
    expect(cell(6).title).not.toContain(format(m.point, { n: 6 }));
  });

  it("keeps all 40 stops navigable at each scale, including the loop boundary", () => {
    const select = vi.fn();
    render(<Field loop onSelectCell={select} />);
    for (const zoom of [f.overview, f.large, f.large]) {
      click(zoom);
      expect(within(field()).getAllByLabelText(/^Cell \d+ ·/)).toHaveLength(40);
      fireEvent.keyDown(cell(39), { key: "ArrowRight" });
      expect(document.activeElement).toBe(cell(0));
      fireEvent.keyDown(cell(0), { key: "ArrowLeft" });
      expect(document.activeElement).toBe(cell(39));
    }
    fireEvent.click(cell(39));
    expect(select).toHaveBeenCalledExactlyOnceWith(39);
  });

  it.each(["trail", "waterways"] as const)("keeps the panned stop in view when zooming the %s map", (template) => {
    const route = routeFromTemplate(template);
    const ui = render(<Field route={route} />);
    const view = camera(320, 180);
    view.panTo(25);
    click(f.large);
    expect(view.isCentered(25)).toBe(true);
    click(f.overview);
    expect(view.isCentered(25)).toBe(true);
    ui.rerender(<Field route={route} players={[{ ...players[0], position: 11 }]} />);
    expect(view.isCentered(11)).toBe(true);
  });

  it("zooms a fully visible atlas into the last jump instead of the initial linked cell", () => {
    const route = routeFromTemplate("trail");
    const course = Array.from({ length: 120 }, (_, position) => ({ position, cellType: "normal" as const }));
    render(<Field cells={course} route={route} goal={11} initialPosition={64}
      rules={{ sides: 6, passDiceCount: 1, bonusAddsToRollOnPass: false, crossroads: true }} />);
    click(f.overview);
    const viewport = field(course.length);
    const { width, height } = (viewport.firstElementChild as HTMLElement).style;
    const view = camera(parseFloat(width), parseFloat(height), viewport);
    click(goal(11));
    click(f.large);
    expect(view.isCentered(11)).toBe(true);
  });

  it("persists a private target, traces the route and distinguishes the shortcut from walking", () => {
    const select = vi.fn();
    const first = render(<Field onSelectCell={select} />);
    click(f.pick);
    expect(screen.getByRole("status").textContent).toBe(f.hint);
    fireEvent.click(cell(16));
    expect(select).not.toHaveBeenCalled();
    expect(screen.getByText(format(f.distance, { n: 15 }))).toBeTruthy();
    expect(screen.getByText(format(f.risks, { cells: "#5" }))).toBeTruthy();
    expect(screen.getByText(`${format(f.sum, { n: 2 })} · ${format(f.via, { cells: "#3" })}`)).toBeTruthy();
    expect(field().querySelectorAll('[data-on-path="true"]')).toHaveLength(15);
    click(goal(16));
    expect(document.activeElement).toBe(cell(16));
    click(f.change);
    fireEvent.keyDown(cell(16), { key: "Escape" });
    expect(screen.getByText(goal(16))).toBeTruthy();
    click(f.change);
    fireEvent.click(cell(7));
    first.unmount();

    const restored = render(<Field seasonId="winter" />);
    expect(screen.queryByText(goal(7))).toBeNull();
    restored.rerender(<Field focusPlayerId="rival" />);
    expect(screen.queryByText(goal(7))).toBeNull();
    restored.rerender(<Field />);
    expect(screen.getByText(goal(7))).toBeTruthy();
    click(f.clear);
    expect(field().querySelectorAll('[data-on-path="true"]')).toHaveLength(0);
    restored.unmount();
    render(<Field />);
    expect(screen.getByText(f.pick)).toBeTruthy();
  });

  it("highlights the connection back to the start only on a looping route", () => {
    const view = render(<Field loop focusPlayerId="rival" />);
    click(f.pick);
    fireEvent.click(cell(1));
    expect(screen.getByText(format(f.distance, { n: 12 }))).toBeTruthy();
    expect(field().querySelectorAll('svg [data-path="true"]')).toHaveLength(12);
    view.rerender(<Field loop={false} focusPlayerId="rival" />);
    expect(screen.getByText(f.behind)).toBeTruthy();
    expect(field().querySelectorAll('svg [data-path="true"]')).toHaveLength(0);
  });

  it("recenters on the watched player, displays their current game and recalculates landings", () => {
    const view = render(<Field initialPosition={12} />);
    const viewport = field();
    Object.defineProperty(viewport, "clientHeight", { value: 160 });
    const sum = format(f.sum, { n: 1 });
    expect(cell(2).title).toContain(sum);
    const player = screen.getByRole("combobox", { name: a.follow }) as HTMLSelectElement;
    fireEvent.change(player, { target: { value: "rival" } });
    expect(screen.getByText(/Following Kai · #29 · Lighthouse/)).toBeTruthy();
    expect(cell(2).title).not.toContain(sum);
    expect(cell(32).title).toContain(sum);
    const rivalScroll = viewport.scrollTop;
    click(f.projection);
    expect(cell(32).title).not.toContain(sum);
    click(f.findMe);
    expect(player.value).toBe("me");
    expect(viewport.scrollTop).toBeLessThan(rivalScroll);
    view.rerender(<Field watchRequest={{ id: "rival" }} />);
    expect(player.value).toBe("rival");
    expect(viewport.scrollTop).toBe(rivalScroll);
  });

  it("reveals portal connections on focus or request, independently of cell details", () => {
    render(<Field />);
    const connections = () => field().querySelectorAll('[data-portal="3"]').length;
    expect(connections()).toBe(0);
    expect(cell(3).title).toContain(format(t.board.cell.teleportTarget, { n: 16 }));
    fireEvent.focus(cell(16));
    expect(connections()).toBe(1);
    fireEvent.blur(cell(16));
    expect(connections()).toBe(0);
    click(f.portals);
    expect(connections()).toBe(1);
    expect(within(cell(3)).getByText("16")).toBeTruthy();
    expect(screen.queryByRole("dialog")).toBeNull();
  });

  it("opens the field guide and the selected season's rules, releasing the reader when closed", () => {
    const notify = vi.fn();
    render(<Field rulesHref="/seasons/summer/rules" onReferenceOpenChange={notify} />);
    click(reference.guide);
    const guide = within(screen.getByRole("dialog"));
    expect(guide.getByText(f.guide)).toBeTruthy();
    expect(guide.getByRole("link", { name: reference.rules }).getAttribute("href")).toBe("/seasons/summer/rules");
    fireEvent.click(guide.getByRole("button", { name: t.core.dashboard.close }));
    expect(notify.mock.calls).toEqual([[true], [false]]);
  });
});
