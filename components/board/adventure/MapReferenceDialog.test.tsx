// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { NO_ART, type BoardObjectView } from "@/lib/engine/types";
import { I18nProvider } from "@/lib/i18n/client";
import type { Locale } from "@/lib/i18n/config";
import { getDictionary } from "@/lib/i18n/dictionaries";
import { format } from "@/lib/i18n/format";
import { StrictMode, type ComponentProps } from "react";
import { MapReferenceDialog, type MapReferenceTarget } from "./MapReferenceDialog";

const inspect = vi.hoisted(() => vi.fn());
vi.mock("@/lib/modules/iee/actions/peer-inventory", () => ({ getPeerInventoryAction: inspect }));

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
function card(target: MapReferenceTarget | null, extra: Partial<ComponentProps<typeof MapReferenceDialog>> = {}, locale: Locale = "en") {
  return <I18nProvider locale={locale} t={getDictionary(locale)}>
    <MapReferenceDialog target={target} cells={cells} players={[]} objects={[]} loop={false}
      rulesHref="/seasons/elder-run/rules" onClose={() => {}} {...extra} />
  </I18nProvider>;
}
afterEach(() => { cleanup(); vi.unstubAllGlobals(); inspect.mockReset(); });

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

  it("opens one read-only bag, follows the selected player and returns focus to the token on Escape", async () => {
    const player = { seasonPlayerId: "p", username: "alice", displayName: "Alice", position: 1, canInspectInventory: true,
      currentGame: { title: "Crossing", platform: null, genres: [], description: null } };
    const target = { kind: "players", position: 1, peerId: "p" } as const;
    const onClose = vi.fn();
    const view = (open: boolean, players = [player]) => (
      <StrictMode>
        <button>Token</button>
        {card(open ? target : null, { players, onClose })}
      </StrictMode>
    );
    const { rerender } = render(view(false));
    const token = screen.getByRole("button");
    token.focus();
    inspect.mockResolvedValueOnce({ items: [], statuses: [], itemsHidden: true });
    rerender(view(true));
    const peer = t.iee.panel.peer;
    const dialog = within(screen.getByRole("dialog", { name: format(peer.title, { name: "Alice" }) }));
    await dialog.findByText(peer.hidden);
    expect(dialog.getByText(peer.readOnly)).toBeTruthy();
    expect(dialog.getByRole("link", { name: "@alice" }).getAttribute("href")).toBe("/players/alice");
    expect(dialog.getByText("Crossing")).toBeTruthy();
    rerender(view(true, [
      { ...player, position: 2 },
      { ...player, seasonPlayerId: "q", username: "bob", displayName: "Bob" },
    ]));
    expect(dialog.getByText("#2")).toBeTruthy();
    expect(inspect).toHaveBeenCalledExactlyOnceWith("p");
    inspect.mockResolvedValueOnce(null);
    fireEvent.click(dialog.getByRole("button", { name: peer.refresh }));
    await dialog.findByText(peer.unavailable);
    expect(inspect).toHaveBeenLastCalledWith("p");
    fireEvent.keyDown(window, { key: "Escape" });
    expect(onClose).toHaveBeenCalledOnce();
    rerender(view(false));
    await waitFor(() => expect(document.activeElement).toBe(token));
    expect(screen.queryByRole("dialog")).toBeNull();
  });

  it("only requests permitted inventories and ignores late responses when access disappears", async () => {
    const player = { seasonPlayerId: "p", username: "alice", position: 1 };
    const target = { kind: "players", position: 1, peerId: "p" } as const;
    const publicView = card(target, { players: [player] });
    const { rerender } = render(publicView);
    expect(screen.getByRole("link", { name: "alice" })).toBeTruthy();
    expect(inspect).not.toHaveBeenCalled();
    const pending = Promise.withResolvers<null>();
    inspect.mockReturnValueOnce(pending.promise);
    rerender(card(target, { players: [{ ...player, canInspectInventory: true }] }));
    expect(screen.getByText(t.iee.panel.peer.loading)).toBeTruthy();
    rerender(publicView);
    await act(async () => pending.resolve(null));
    expect(screen.queryByText(t.iee.panel.peer.unavailable)).toBeNull();
    expect(screen.getByRole("link", { name: "alice" })).toBeTruthy();
    expect(inspect).toHaveBeenCalledExactlyOnceWith("p");
  });

  it("waits for a selection on a shared stop and returns to that player's button", async () => {
    const players = ["alice", "bob"].map((username) => ({
      seasonPlayerId: `id-${username}`, username, position: 1, canInspectInventory: true,
    }));
    render(card({ kind: "players", position: 1 }, { players }));
    const picker = screen.getByRole("dialog");
    const name = format(t.iee.panel.peer.title, { name: "bob" });
    const button = within(picker).getByRole("button", { name });
    expect(within(picker).getByRole("button", { name: format(t.iee.panel.peer.title, { name: "alice" }) })).toBeTruthy();
    expect(inspect).not.toHaveBeenCalled();
    inspect.mockResolvedValueOnce({ items: [], statuses: [], itemsHidden: false });
    button.focus();
    fireEvent.click(button);
    await within(screen.getByRole("dialog", { name })).findByText(t.iee.panel.peer.empty);
    expect(inspect).toHaveBeenCalledExactlyOnceWith("id-bob");
    fireEvent.keyDown(window, { key: "Escape" });
    await waitFor(() => expect(document.activeElement).toBe(button));
    expect(screen.getByRole("dialog")).toBe(picker);
  });
});
