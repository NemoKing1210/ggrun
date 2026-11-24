// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { NO_ART, type BoardObjectView } from "@/lib/engine/types";
import { I18nProvider } from "@/lib/i18n/client";
import type { Locale } from "@/lib/i18n/config";
import { getDictionary } from "@/lib/i18n/dictionaries";
import type { ComponentProps } from "react";
import { MapReferenceDialog, type MapReferenceTarget } from "./MapReferenceDialog";

const cells = [
  { position: 0, cellType: "start" },
  { position: 1, cellType: "teleport", label: "Waystone" },
  { position: 2, cellType: "normal" },
] as const;
const mapObject: BoardObjectView = {
  instanceId: "trap-1", cell: 1, key: "snare", glyph: null, polarity: "negative", art: NO_ART,
  name: { en: "Snare", ru: "Силки", uk: "Сильце" },
  ruleText: { en: "Stops the next rival.", ru: "Останавливает соперника.", uk: "Зупиняє суперника." },
  owner: { username: "alice", displayName: "Alice" },
};
const t = getDictionary("en");
function card(target: MapReferenceTarget, extra: Partial<ComponentProps<typeof MapReferenceDialog>> = {}, locale: Locale = "en") {
  return <I18nProvider locale={locale} t={getDictionary(locale)}>
    <MapReferenceDialog target={target} cells={cells} players={[]} objects={[]} loop={false}
      rulesHref="/seasons/elder-run/rules" onClose={() => {}} {...extra} />
  </I18nProvider>;
}
afterEach(() => { cleanup(); vi.unstubAllGlobals(); });

describe("map reference", () => {
  it("explains the turn and the cell types on this season’s course, with a link to its rules", () => {
    const onClose = vi.fn();
    const { rerender } = render(card({ kind: "guide" }, { loop: true, onClose }));
    const dialog = within(screen.getByRole("dialog", { name: t.board.reference.guide }));
    expect(dialog.getByText(t.board.reference.flow)).toBeTruthy();
    expect(dialog.getByText(t.rules.loopHintActive, { exact: false })).toBeTruthy();
    expect(dialog.getByText(t.core.cellTypes.teleport)).toBeTruthy();
    expect(dialog.queryByText(t.core.cellTypes.bonus)).toBeNull();
    expect(dialog.getByRole("link", { name: t.board.reference.rules }).getAttribute("href")).toBe("/seasons/elder-run/rules");
    fireEvent.click(dialog.getByRole("button", { name: t.core.dashboard.close }));
    expect(onClose).toHaveBeenCalledOnce();
    rerender(card({ kind: "guide" }));
    expect(dialog.getByText(t.rules.loopHintLinear, { exact: false })).toBeTruthy();
  });

  it("describes the chosen landmark in the current language and lists only its actual stops", () => {
    const uk = getDictionary("uk");
    render(card({ kind: "landmark", landscape: "forge", from: 1, to: 2 }, {}, "uk"));
    const dialog = within(screen.getByRole("dialog", { name: uk.board.adventure.landscapes.forge }));
    expect(dialog.getByText(uk.board.reference.landscapes.forge)).toBeTruthy();
    expect(dialog.getByText("Waystone", { exact: false }).textContent).toContain(uk.core.cellTypes.teleport);
    expect(dialog.queryByText(uk.core.cellTypes.start)).toBeNull();
  });

  it("lists each placed item with its actual localized rule and owner, then updates as it leaves", () => {
    const ru = getDictionary("ru");
    const target = { kind: "objects", position: 1 } as const;
    const { rerender } = render(card(target, { objects: [
      mapObject,
      { ...mapObject, instanceId: "trap-2", owner: null, ruleText: { en: "", uk: "", ru: "Ещё один эффект." } },
      { ...mapObject, instanceId: "elsewhere", cell: 2, ruleText: { en: "", uk: "", ru: "Другая клетка" } },
    ] }, "ru"));
    expect(screen.getByText("Останавливает соперника.")).toBeTruthy();
    expect(screen.getByText("Ещё один эффект.")).toBeTruthy();
    expect(screen.queryByText("Другая клетка")).toBeNull();
    expect(screen.getByRole("link", { name: "Поставил Alice" }).getAttribute("href")).toBe("/players/alice");
    expect(screen.getByText(ru.board.cell.objectByGone)).toBeTruthy();
    rerender(card(target, {}, "ru"));
    expect(screen.getByText(ru.board.reference.emptyObjects)).toBeTruthy();
  });

  it("shows public game details for the matching players and updates a crowded stop as players move", () => {
    const player = { seasonPlayerId: "p", username: "alice", displayName: "Alice", position: 1,
      status: "active" as const, balancePoints: 0, streakPass: 3,
      currentGame: { title: "Crossing", platform: "PC", genres: ["Adventure"], description: "Sail across a silent sea." } };
    const target = { kind: "players", position: 1 } as const;
    const { rerender } = render(card(target, { players: [player,
      { ...player, seasonPlayerId: "q", username: "ash", displayName: "Ash", currentGame: null },
      { ...player, seasonPlayerId: "r", username: "bob", displayName: "Bob", position: 2 },
    ] }));
    expect(screen.getByRole("link", { name: "Alice" }).getAttribute("href")).toBe("/players/alice");
    expect(screen.queryByRole("link", { name: "Bob" })).toBeNull();
    expect(screen.getByText(t.board.roster.noGame, { exact: false })).toBeTruthy();
    const gameTitle = screen.getByText("Crossing");
    fireEvent.click(gameTitle);
    expect(gameTitle.closest("details")?.open).toBe(true);
    expect(screen.getByText("PC · Adventure")).toBeTruthy();
    expect(screen.getByText("Sail across a silent sea.")).toBeTruthy();
    rerender(card(target, { players: [{ ...player, lastSeenAt: null, currentGame: { title: null, platform: null, genres: [], description: null } }] }));
    expect(screen.getByText(t.board.live.unknownGame)).toBeTruthy();
    vi.stubGlobal("ResizeObserver", class { observe() {} disconnect() {} });
    fireEvent.focus(screen.getByRole("img", { name: "Alice" }).closest("a")!);
    expect(screen.getByRole("tooltip").textContent).toBe(t.profile.presence.never);
    rerender(card(target, { players: [{ ...player, position: 2 }] }));
    expect(screen.getByText(t.board.cell.nobody)).toBeTruthy();
  });
});
