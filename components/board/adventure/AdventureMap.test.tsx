// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { NO_ART, type BoardJourney, type BoardObjectView } from "@/lib/engine/types";
import { I18nProvider } from "@/lib/i18n/client";
import { getDictionary } from "@/lib/i18n/dictionaries";
import { AdventureMap, type AdventureMapProps } from "./AdventureMap";

const settings = vi.hoisted(() => ({ reduced: false }));
vi.mock("framer-motion", async (load) => ({
  ...(await load<typeof import("framer-motion")>()), useReducedMotion: () => settings.reduced,
}));
const t = getDictionary("en");
const player = { seasonPlayerId: "p", username: "Moss", position: 2 };
const cells = Array.from({ length: 12 }, (_, position) => ({ position, cellType: "normal" as const }));
const move: BoardJourney = {
  id: "m", seasonId: "s", seasonPlayerId: "p", from: 2, to: 8, outcome: "passed",
  segments: [{ kind: "walk", from: 2, to: 8, steps: 6 }], dice: [6], cellType: "penalty", landing: "absorbed", cancelled: false,
};
function scene(props: Partial<AdventureMapProps> = {}) {
  return <I18nProvider locale="en" t={t}>
    <AdventureMap cells={cells} players={[player]} theme="fantasy" loop={false} {...props} />
  </I18nProvider>;
}
afterEach(() => { cleanup(); settings.reduced = false; vi.useRealTimers(); });

describe("adventure map", () => {
  it("offers a spectator the course and keeps crowded stops accessible with a keyboard", () => {
    const select = vi.fn();
    render(scene({ players: [player, { seasonPlayerId: "q", username: "Ash", position: 2 }], onSelectCell: select }));
    expect(screen.getByRole("button", { name: t.board.adventure.route }).getAttribute("aria-expanded")).toBe("false");
    expect(within(screen.getByRole("navigation", { name: t.board.adventure.biomes })).getAllByRole("button")).toHaveLength(2);
    expect(screen.getByRole("button", { name: /Cell 2 .*Moss, Ash/ }).textContent).toBe("2");
    expect(screen.getByRole("button", { name: "Players on cell 2" }).textContent).toContain("+1");
    const edge = screen.getByRole("button", { name: /^Cell 5 ·/ });
    fireEvent.keyDown(edge, { key: "ArrowRight" });
    const next = screen.getByRole("button", { name: /^Cell 6 ·/ });
    expect(document.activeElement).toBe(next);
    fireEvent.click(next);
    expect(select).toHaveBeenCalledWith(6);
  });

  it("lets the player inspect every marker on a shared stop and return to their place", async () => {
    const select = vi.fn();
    const object: BoardObjectView = {
      instanceId: "gate", cell: 2, key: "gate", glyph: null, polarity: "negative", art: NO_ART,
      name: { en: "Gate", ru: "Gate", uk: "Gate" }, ruleText: { en: "Stop here.", ru: "", uk: "" }, owner: null,
    };
    render(scene({ onSelectCell: select, objects: [object], compact: true }));
    const players = screen.getByRole("button", { name: "Players on cell 2" });
    fireEvent.click(players);
    expect(within(screen.getByRole("dialog")).getByRole("link", { name: "Moss" }).getAttribute("href")).toBe("/players/Moss");
    fireEvent.keyDown(window, { key: "Escape" });
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    expect(document.activeElement).toBe(players);
    const objects = screen.getByRole("button", { name: "Objects on cell 2" });
    fireEvent.click(objects);
    expect(within(screen.getByRole("dialog")).getByText("Stop here.")).toBeTruthy();
    fireEvent.click(within(screen.getByRole("dialog")).getByRole("button", { name: t.core.dashboard.close }));
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    expect(document.activeElement).toBe(objects);
    expect(select).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole("button", { name: /^Cell 2 ·/ }));
    expect(select).toHaveBeenCalledExactlyOnceWith(2);
  });

  it("returns to the numbered stop when the inspected token has moved", async () => {
    const view = render(scene());
    fireEvent.click(screen.getByRole("button", { name: "Players on cell 2" }));
    view.rerender(scene({ players: [{ ...player, position: 9 }] }));
    expect(screen.getByRole("dialog").textContent).toContain(t.board.cell.nobody);
    fireEvent.keyDown(window, { key: "Escape" });
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    expect(document.activeElement).toBe(screen.getByRole("button", { name: /^Cell 2 ·/ }));
  });

  it("opens the current landscape and the right season's guide from the map", async () => {
    const onReferenceOpenChange = vi.fn();
    const { unmount } = render(scene({ initialPosition: 9, rulesHref: "/seasons/fantasy/rules", onReferenceOpenChange }));
    fireEvent.click(screen.getByRole("button", { name: "About " + t.board.adventure.landscapes.forge }));
    expect(within(screen.getByRole("dialog")).getByText(t.board.reference.landscapes.forge)).toBeTruthy();
    fireEvent.keyDown(window, { key: "Escape" });
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    fireEvent.click(screen.getByRole("button", { name: t.board.reference.guide }));
    const guide = screen.getByRole("dialog");
    expect(within(guide).getByText(t.board.reference.flow)).toBeTruthy();
    expect(within(guide).getByRole("link", { name: t.board.reference.rules }).getAttribute("href")).toBe("/seasons/fantasy/rules");
    unmount();
    expect(onReferenceOpenChange.mock.calls).toEqual([[true], [false], [true], [false]]);
  });

  it("lets the player resume following from a linked sector", () => {
    render(scene({ initialPosition: 9, focusPlayerId: "p" }));
    expect(screen.getByRole("heading").textContent).toBe(t.board.adventure.landscapes.forge);
    fireEvent.click(screen.getByRole("button", { name: t.board.adventure.locate }));
    expect(screen.getByRole("heading").textContent).toBe(t.board.adventure.landscapes.elderwood);
  });

  it("uses the host's biome sequence and keeps the player's location visible while exploring", () => {
    const longer = Array.from({ length: 36 }, (_, position) => ({ position, cellType: "normal" as const }));
    render(scene({ compact: true, focusPlayerId: player.seasonPlayerId, cells: longer,
      route: { template: "waterways", stopsPerSector: 4, biomes: [{ slot: 2, weight: 1 }, { slot: 0, weight: 2 }] } }));
    const route = within(screen.getByRole("navigation", { name: t.board.adventure.biomes }));
    const [marsh, grove] = route.getAllByRole("button");
    expect(marsh.textContent).toContain(t.board.adventure.landscapes.moonmarsh);
    expect(marsh.textContent).toContain("Moss is on cell 2");
    expect(marsh.getAttribute("aria-current")).toBe("location");
    expect(grove.textContent).toContain(t.board.adventure.landscapes.elderwood);
    fireEvent.click(grove);
    expect(screen.getByRole("heading").textContent).toBe(t.board.adventure.landscapes.elderwood);
    expect(grove.getAttribute("aria-current")).toBe("location");
    expect(marsh.textContent).toContain("Moss is on cell 2");
    fireEvent.click(screen.getByRole("button", { name: t.board.adventure.locate }));
    expect(marsh.getAttribute("aria-current")).toBe("location");
  });

  it("lets a spectator follow a participant and drill down from the route overview", () => {
    render(scene({ players: [player, { seasonPlayerId: "other", username: "River", position: 9 }] }));
    fireEvent.change(screen.getByRole("combobox", { name: t.board.adventure.follow }), { target: { value: "other" } });
    expect(screen.getByRole("button", { name: /Cell 9 .*River/ })).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: t.board.adventure.route }));
    fireEvent.click(screen.getByRole("button", { name: /Explore sector 1 · Elderwood/ }));
    expect(document.activeElement).toBe(screen.getByRole("button", { name: /^Cell 0 ·/ }));
  });

  it("announces a real shield on landing and skips to the confirmed endpoint once", () => {
    const done = vi.fn();
    render(scene({ journey: move, focusPlayerId: "p", onJourneyComplete: done }));
    expect(screen.getByRole("status").textContent).not.toContain(t.board.adventure.absorbed);
    fireEvent.click(screen.getByRole("button", { name: t.board.adventure.skip }));
    expect(done).toHaveBeenCalledExactlyOnceWith("m");
    expect(screen.getByRole("status").textContent).toContain(t.board.adventure.absorbed);
  });

  it("settles a reduced-motion journey immediately without disclosing hidden consequences", () => {
    const done = vi.fn();
    settings.reduced = true;
    render(scene({ journey: { ...move, landing: "hidden" }, onJourneyComplete: done }));
    expect(done).toHaveBeenCalledExactlyOnceWith("m");
    expect(screen.queryByRole("button", { name: t.board.adventure.skip })).toBeNull();
    expect(screen.getByRole("status").textContent).not.toContain("penalty");
    expect(screen.getByRole("status").textContent).not.toContain(t.board.adventure.absorbed);
  });

  it("finishes once when skipping the last frame and retires the result when the player moves on", async () => {
    vi.useFakeTimers();
    const done = vi.fn();
    const short = { ...move, to: 3, segments: [{ kind: "walk" as const, from: 2, to: 3, steps: 1 }] };
    const view = render(scene({ journey: short, onJourneyComplete: done }));
    await act(() => vi.advanceTimersByTimeAsync(90));
    expect(screen.getByRole("status").textContent).toContain(t.board.adventure.absorbed);
    fireEvent.click(screen.getByRole("button", { name: t.board.adventure.skip }));
    await act(() => vi.advanceTimersByTimeAsync(300));
    expect(done).toHaveBeenCalledExactlyOnceWith(short.id);
    view.rerender(scene({ players: [{ ...player, position: short.to }] }));
    expect(screen.getByRole("status").textContent).toContain(t.board.adventure.absorbed);
    view.rerender(scene({ players: [{ ...player, position: short.to + 1 }] }));
    expect(screen.queryByRole("status")).toBeNull();
  });

  it("lets a traveller cross a sector boundary and finishes without user input", async () => {
    const done = vi.fn();
    vi.useFakeTimers();
    render(scene({ journey: move, focusPlayerId: "p", onJourneyComplete: done }));
    for (let i = 0; i < 6; i++) await act(() => vi.advanceTimersByTimeAsync(200));
    expect(screen.getByRole("heading").textContent).toBe(t.board.adventure.landscapes.forge);
    await act(() => vi.advanceTimersByTimeAsync(300));
    expect(done).toHaveBeenCalledExactlyOnceWith("m");
  });
});
