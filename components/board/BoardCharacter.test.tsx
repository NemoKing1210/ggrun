// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

import { I18nProvider } from "@/lib/i18n/client";
import { getDictionary } from "@/lib/i18n/dictionaries";
import { coreRegistry } from "@/lib/modules/iee/registry";
import { BoardCharacter, type BoardCharacterProps } from "./BoardCharacter";

vi.mock("@/lib/modules/iee/actions", () => ({ useItemAction: vi.fn(), pickGamesAction: vi.fn() }));
vi.mock("@/lib/modules/iee/actions/peer-inventory", () => ({ getPeerInventoryAction: vi.fn() }));

const t = getDictionary("en");
const viewer = { id: "one", username: "lin", displayName: "Lin", avatarUrl: null, isStaff: false };
const participant: BoardCharacterProps["participant"] = {
  position: 0, finish: 119, balancePoints: 27, status: "active", gameTitle: "New Journey", effects: [],
};
function mount(props: BoardCharacterProps) {
  render(
    <I18nProvider locale="en" t={t}>
      <BoardCharacter {...props} />
      <button type="button">Map</button>
    </I18nProvider>,
  );
}

afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

describe("board character", () => {
  it("offers a sign-in link for guests", () => {
    mount({ viewer: null });
    expect(screen.getByRole("link", { name: t.core.nav.login }).getAttribute("href")).toBe("/login");
    expect(screen.queryByRole("button", { name: /Character/ })).toBeNull();
  });

  it("keeps the profile link available to spectators and dismisses on outside input", () => {
    mount({ viewer });
    const trigger = screen.getByRole("button", { name: /Character.*Lin/ });
    fireEvent.click(trigger);
    const link = screen.getByRole("link", { name: /Open profile/ });
    expect(link.getAttribute("href")).toBe("/players/lin");
    expect(screen.queryByRole("button", { name: /Open bag/ })).toBeNull();
    const outside = screen.getByRole("button", { name: "Map" });
    fireEvent.pointerDown(outside);
    expect(trigger.getAttribute("aria-expanded")).toBe("false");
    fireEvent.click(trigger);
    act(() => outside.focus());
    expect(screen.queryByRole("region")).toBeNull();
  });

  it("shows cell zero, balance and the game even when there is no inventory", () => {
    mount({ viewer, participant });
    fireEvent.click(screen.getByRole("button", { name: /Character/ }));
    const panel = within(screen.getByRole("region"));
    expect(panel.getByText("#0").textContent).toContain("/ 119");
    expect(panel.getByText("27").textContent).toBe("27");
    expect(panel.getByText("New Journey").textContent).toBe("New Journey");
    expect(panel.queryByRole("button", { name: /Open bag/ })).toBeNull();
  });

  it("opens the real inventory and returns focus one level at a time on Escape", () => {
    vi.useFakeTimers();
    const view = coreRegistry().viewsByKey().speed_boots!;
    mount({ viewer, participant: {
      ...participant,
      inventory: {
        items: [{ id: "boots", chargesLeft: 1, source: "cell", view }],
        targets: [], statuses: [], allowTargeting: false,
      },
    } });
    const trigger = screen.getByRole("button", { name: /Character/ });
    fireEvent.click(trigger);
    const bag = screen.getByRole("button", { name: /Open bag/ });
    bag.focus();
    fireEvent.click(bag);
    const dialog = screen.getByRole("dialog", { name: t.iee.panel.inventory });
    const hero = within(dialog).getByRole("button", { name: t.iee.panel.heroes.pilot });
    fireEvent.pointerDown(hero);
    expect(within(dialog).getByText(view.ruleText.en).textContent).toBe(view.ruleText.en);
    fireEvent.keyDown(dialog, { key: "Escape" });
    act(() => vi.runOnlyPendingTimers());
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(document.activeElement).toBe(bag);
    fireEvent.keyDown(bag, { key: "Escape" });
    expect(document.activeElement).toBe(trigger);
    expect(trigger.getAttribute("aria-expanded")).toBe("false");
  });
});
