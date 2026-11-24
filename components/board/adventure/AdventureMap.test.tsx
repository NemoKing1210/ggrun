// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { BoardJourney } from "@/lib/engine/types";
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
    expect(screen.getByRole("button", { name: t.board.adventure.route }).getAttribute("aria-expanded")).toBe("true");
    expect(screen.getByRole("button", { name: /Cell 2 .*Moss, Ash/ }).textContent).toContain("+1");
    const edge = screen.getByRole("button", { name: /^Cell 5 ·/ });
    fireEvent.keyDown(edge, { key: "ArrowRight" });
    const next = screen.getByRole("button", { name: /^Cell 6 ·/ });
    expect(document.activeElement).toBe(next);
    fireEvent.click(next);
    expect(select).toHaveBeenCalledWith(6);
  });

  it("lets the player resume following from a linked sector", () => {
    render(scene({ initialPosition: 9, focusPlayerId: "p" }));
    expect(screen.getByRole("heading").textContent).toBe(t.board.adventure.landscapes.forge);
    fireEvent.click(screen.getByRole("button", { name: t.board.adventure.locate }));
    expect(screen.getByRole("heading").textContent).toBe(t.board.adventure.landscapes.elderwood);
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
