// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { I18nProvider } from "@/lib/i18n/client";
import { getDictionary } from "@/lib/i18n/dictionaries";
import type { EntryView } from "@/lib/engine";
import { coreRegistry } from "@/lib/modules/iee/registry";

import { InventoryLauncher } from "./InventoryLauncher";
import {
  InventoryPanel,
  type InventoryRow,
  type StatusRow,
  type TargetRow,
} from "./InventoryPanel";

const t = getDictionary("en");
const p = t.iee.panel;

/** The entries as the dashboard hands them over — views, never the catalog. */
const VIEWS = coreRegistry().viewsByKey();
const view = (key: string, over: Partial<EntryView> = {}): EntryView => ({ ...VIEWS[key]!, ...over });

const actions = vi.hoisted(() => ({ inspect: vi.fn(), useItem: vi.fn(), pickGames: vi.fn(async (_id: string, _q: string) => [] as { id: string; title: string }[]) }));

vi.mock("@/lib/modules/iee/actions/peer-inventory", () => ({ getPeerInventoryAction: actions.inspect }));

vi.mock("@/lib/modules/iee/actions", () => ({
  useItemAction: actions.useItem,
  pickGamesAction: actions.pickGames,
}));

/** `speed_boots`: used on yourself, before a roll. */
const itemRow = (over: Partial<InventoryRow> = {}): InventoryRow => ({
  id: "i1",
  chargesLeft: 1,
  source: "cell",
  view: view("speed_boots"),
  ...over,
});
/** `hex_scroll`: used on another player, any time. */
const otherItem = (over: Partial<InventoryRow> = {}): InventoryRow => itemRow({ view: view("hex_scroll"), ...over });

/** `unlucky`: three rolls long. */
const statusRow = (over: Partial<StatusRow> = {}): StatusRow => ({
  id: "s1",
  remaining: 2,
  castByUsername: null,
  view: view("unlucky"),
  ...over,
});

const targetRow = (over: Partial<TargetRow> = {}): TargetRow => ({
  seasonPlayerId: "sp2",
  username: "bob",
  displayName: "Bob",
  avatarUrl: null,
  position: 3,
  targetable: true,
  ...over,
});

function panel(over: Partial<React.ComponentProps<typeof InventoryPanel>>) {
  return (
    <I18nProvider locale="en" t={t}>
      <InventoryPanel items={[]} statuses={[]} targets={[]} allowTargeting {...over} />
    </I18nProvider>
  );
}

function renderPanel(over: Partial<React.ComponentProps<typeof InventoryPanel>> = {}) {
  return render(panel(over));
}

beforeEach(() => {
  actions.inspect.mockReset();
  actions.useItem.mockReset();
  actions.useItem.mockResolvedValue({ ok: "self_item" });
});

afterEach(() => cleanup());

describe("InventoryLauncher", () => {
  function launcher(over: Partial<React.ComponentProps<typeof InventoryLauncher>> = {}) {
    return (
      <I18nProvider locale="en" t={t}>
        <InventoryLauncher items={[]} statuses={[]} targets={[]} allowTargeting userId="user-1" {...over} />
      </I18nProvider>
    );
  }

  const opener = () => screen.getByRole("button", { name: /Open bag/ });
  const bag = () => within(screen.getByRole("dialog", { name: p.inventory }));
  const meter = () => bag().getByRole("meter", { name: p.condition });
  afterEach(() => {
    vi.restoreAllMocks();
    window.localStorage.clear();
  });

  it("keeps slots and actions in the bag and starts calm without effects", async () => {
    render(launcher({ items: [itemRow()] }));
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(screen.queryByRole("button", { name: p.use })).toBeNull();
    const trigger = opener();
    expect(trigger.getAttribute("aria-haspopup")).toBe("dialog");
    trigger.focus();
    fireEvent.click(trigger);
    expect(meter().getAttribute("aria-valuetext")).toBe(p.moods.neutral);
    expect(bag().getByRole("button", { name: p.use })).toBeTruthy();
    fireEvent.click(bag().getByRole("button", { name: t.core.dashboard.close }));
    await waitFor(() => {
      expect(screen.queryByRole("dialog")).toBeNull();
      expect(document.activeElement).toBe(trigger);
    });
    expect(actions.useItem).not.toHaveBeenCalled();
  });

  it("updates the selected character across all five moods as active effects change", () => {
    const { rerender } = render(launcher());
    fireEvent.click(opener());
    fireEvent.click(bag().getByRole("button", { name: p.heroes.fox }));
    const effects = (key: string, count: number) => Array.from({ length: count }, (_, i) =>
      statusRow({ id: key + i, view: view(key) }),
    );
    for (const [positive, negative, level, mood] of [
      [0, 4, -2, "misery"],
      [1, 2, -1, "sad"],
      [2, 2, 0, "neutral"],
      [3, 2, 1, "happy"],
      [4, 0, 2, "bliss"],
    ] as const) {
      rerender(launcher({ statuses: [...effects("lucky", positive), ...effects("unlucky", negative)] }));
      expect(meter().getAttribute("aria-valuenow")).toBe(String(level));
      expect(bag().getByRole("img", { name: `${p.heroes.fox} · ${p.moods[mood]}` })).toBeTruthy();
    }
    expect(actions.useItem).not.toHaveBeenCalled();
  });

  it("remembers the character across seasons without sharing it with another account", () => {
    const { unmount } = render(launcher({ selfId: "season-one" }));
    fireEvent.click(opener());
    fireEvent.click(bag().getByRole("button", { name: p.heroes.pilot }));
    unmount();
    const { rerender } = render(launcher({ selfId: "season-two" }));
    fireEvent.click(opener());
    expect(bag().getByRole("button", { name: p.heroes.pilot, pressed: true })).toBeTruthy();
    rerender(launcher({ userId: "user-2" }));
    expect(bag().getByRole("button", { name: p.heroes.mechanic, pressed: true })).toBeTruthy();
  });

  it("allows choosing a character even when the browser denies storage", () => {
    const deny = () => { throw new DOMException("Blocked", "SecurityError"); };
    vi.spyOn(Storage.prototype, "getItem").mockImplementation(deny);
    vi.spyOn(Storage.prototype, "setItem").mockImplementation(deny);
    render(launcher());
    fireEvent.click(opener());
    fireEvent.click(bag().getByRole("button", { name: p.heroes.pilot }));
    expect(bag().getByRole("button", { name: p.heroes.pilot, pressed: true })).toBeTruthy();
  });

  it.each(["hex_scroll", "trade_scroll"])("inspects the recipient without spending %s until the explicit use", async (key) => {
    actions.inspect.mockResolvedValue({
      items: [{ view: view("speed_boots"), chargesLeft: 2 }],
      statuses: [{ view: view("unlucky"), remaining: 2 }],
      itemsHidden: false,
    });
    render(launcher({
      items: [itemRow({ id: "my-scroll", view: view(key) }), itemRow({ id: "spare" })],
      targets: [targetRow()],
    }));
    fireEvent.click(opener());
    fireEvent.click(bag().getByRole("button", { name: p.use }));
    const picker = within(screen.getByRole("dialog", { name: p.targetTitle }));
    const inspect = picker.getByRole("button", { name: "Inventory · Bob" });
    expect(actions.inspect).not.toHaveBeenCalled();
    inspect.focus();
    fireEvent.click(inspect);
    const dialog = screen.getByRole("dialog", { name: "Inventory · Bob" });
    const peer = within(dialog);
    await peer.findByRole("button", { name: /Boots of Speed/ });
    expect(actions.inspect).toHaveBeenCalledExactlyOnceWith("sp2");
    expect(peer.getByText(p.usesLeft.replace("{count}", "2"))).toBeTruthy();
    expect(peer.getByRole("meter").getAttribute("aria-valuenow")).toBe("-1");
    expect(dialog.querySelector("form")).toBeNull();
    fireEvent.click(peer.getByRole("button", { name: /Unlucky/ }));
    expect(peer.getByRole("heading", { name: "Unlucky" })).toBeTruthy();
    expect(peer.queryByText(p.fromCell)).toBeNull();
    expect(peer.getByText(p.expiresIn.replace("{count}", "2"))).toBeTruthy();
    fireEvent.keyDown(window, { key: "Escape" });
    await waitFor(() => expect(document.activeElement).toBe(inspect));
    expect(screen.getAllByRole("dialog")).toHaveLength(2);
    expect(actions.useItem).not.toHaveBeenCalled();
    fireEvent.click(picker.getByRole("button", { name: "Use · Bob" }));
    await waitFor(() => expect(actions.useItem).toHaveBeenCalledTimes(1));
    expect(Object.fromEntries(actions.useItem.mock.calls[0][1] as FormData)).toEqual({
      inventoryId: "my-scroll", targetSeasonPlayerId: "sp2",
    });
  });

  it("shows failed uses in the target picker and dismisses only that picker on Escape", async () => {
    actions.useItem.mockResolvedValue({ error: "Target moved" });
    render(launcher({ items: [otherItem()], targets: [targetRow()] }));
    fireEvent.click(opener());
    const use = bag().getByRole("button", { name: p.use });
    use.focus();
    fireEvent.click(use);
    const picker = within(screen.getByRole("dialog", { name: p.targetTitle }));
    fireEvent.click(picker.getByRole("button", { name: "Use · Bob" }));
    await waitFor(() => expect(picker.getByRole("alert").textContent).toBe("Target moved"));
    fireEvent.keyDown(window, { key: "Escape" });
    await waitFor(() => {
      expect(screen.queryByRole("dialog", { name: p.targetTitle })).toBeNull();
      expect(bag().getByRole("button", { name: p.use })).toBe(document.activeElement);
    });
    expect(document.body.style.overflow).toBe("hidden");
    fireEvent.keyDown(window, { key: "Escape" });
    await waitFor(() => {
      expect(screen.queryByRole("dialog")).toBeNull();
      expect(document.body.style.overflow).toBe("");
    });
  });
});

describe("InventoryPanel empty states", () => {
  it("draws empty slots for both halves", () => {
    renderPanel();
    expect(screen.getByText(p.empty)).toBeTruthy();
    expect(screen.getByText(p.statusesEmpty)).toBeTruthy();
  });
});

describe("InventoryPanel slot inspection", () => {
  it("keeps effect durations visible while inspecting an item and never uses an effect", () => {
    renderPanel({ items: [itemRow()], statuses: [statusRow({ castByUsername: "bob" })] });
    expect(screen.getByRole("region", { name: p.heading })).toBeTruthy();
    expect(screen.getByRole("region", { name: p.statusesHeading })).toBeTruthy();
    const item = screen.getByRole("button", { name: /Boots of Speed/, pressed: true });
    const effect = screen.getByRole("button", { name: /Unlucky/, pressed: false });
    expect(effect.textContent).toContain(p.expiresIn.replace("{count}", "2"));
    fireEvent.click(effect);
    expect(screen.getByRole("heading", { name: "Unlucky" })).toBeTruthy();
    expect(screen.getByText(VIEWS.unlucky!.ruleText.en)).toBeTruthy();
    expect(screen.getByText(p.castBy.replace("{name}", "bob"))).toBeTruthy();
    expect(screen.queryByRole("button", { name: p.use })).toBeNull();
    fireEvent.click(item);
    expect(screen.getByRole("button", { name: p.use })).toBeTruthy();
    expect(actions.useItem).not.toHaveBeenCalled();
  });

  it("uses the selected instance even if identical items change order", async () => {
    const first = itemRow();
    const second = itemRow({ id: "spare", chargesLeft: 2 });
    const { rerender } = renderPanel({ items: [first, second] });
    fireEvent.click(screen.getByRole("button", { name: /Boots of Speed/, pressed: false }));
    rerender(panel({ items: [second, first] }));
    expect(screen.getByText(p.usesLeft.replace("{count}", "2"))).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: p.use }));
    await waitFor(() => expect(actions.useItem).toHaveBeenCalledTimes(1));
    expect((actions.useItem.mock.calls[0][1] as FormData).get("inventoryId")).toBe("spare");
  });

  it("falls back to a live instance after removal, without transferring its target picker", async () => {
    const { rerender } = renderPanel({ items: [otherItem(), itemRow({ id: "spare" })], targets: [targetRow()] });
    fireEvent.click(screen.getByRole("button", { name: p.use }));
    expect(screen.getByRole("dialog", { name: p.targetTitle })).toBeTruthy();
    rerender(panel({ items: [itemRow({ id: "spare" })] }));
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    expect(screen.getByRole("button", { name: /Boots of Speed/, pressed: true })).toBeTruthy();
    expect(actions.useItem).not.toHaveBeenCalled();
  });

  it("shows why a use is blocked before and during a game or after the run ends", () => {
    const boots = view("speed_boots");
    const during = itemRow({ id: "during", view: { ...boots, usage: { ...boots.usage!, window: "on_open_roll" } } });
    const { rerender } = renderPanel({ items: [itemRow()], hasOpenRoll: true });
    const use = () => screen.getByRole("button", { name: p.use }) as HTMLButtonElement;
    expect(use().disabled).toBe(true);
    expect(screen.getByText(p.beforeGame)).toBeTruthy();
    rerender(panel({ items: [during], hasOpenRoll: false }));
    expect(use().disabled).toBe(true);
    expect(screen.getByText(p.duringGame)).toBeTruthy();
    rerender(panel({ items: [during], hasOpenRoll: true }));
    expect(use().disabled).toBe(false);
    rerender(panel({ items: [during], hasOpenRoll: true, inactive: true }));
    expect(use().disabled).toBe(true);
    expect(screen.getByText(p.inactive)).toBeTruthy();
  });
});

describe("InventoryPanel items", () => {
  it("renders the entry's name, its rule text and the window vocabulary", () => {
    renderPanel({ items: [itemRow()] });
    expect(screen.getByRole("heading", { name: "Boots of Speed" })).toBeTruthy();
    expect(screen.getByText(VIEWS.speed_boots!.ruleText.en)).toBeTruthy();
    expect(screen.getByText(t.iee.admin.window.before_roll)).toBeTruthy();
  });

  it("speaks the reader's language", () => {
    render(
      <I18nProvider locale="ru" t={getDictionary("ru")}>
        <InventoryPanel items={[itemRow()]} statuses={[]} targets={[]} allowTargeting />
      </I18nProvider>,
    );
    expect(screen.getByRole("heading", { name: VIEWS.speed_boots!.name.ru })).toBeTruthy();
    expect(screen.getByText(VIEWS.speed_boots!.ruleText.ru)).toBeTruthy();
  });

  // Passive items arrive with a later wave; the panel already badges them.
  it("badges a passive item instead of offering use", () => {
    const speed_boots = view("speed_boots");
    const passive = { ...speed_boots, usage: { ...speed_boots.usage!, activation: "passive" as const } };
    renderPanel({ items: [itemRow({ view: passive })] });
    expect(screen.getByText(p.passive)).toBeTruthy();
    expect(screen.getByText(p.passiveMeta)).toBeTruthy();
    expect(screen.queryByRole("button", { name: p.use })).toBeNull();
  });

  it("draws a cursed item in the penalty's colours, says it works by itself, and offers no use (spec §7.5)", () => {
    const speed_boots = view("speed_boots");
    const cursed: EntryView = {
      ...speed_boots,
      character: "penalty",
      polarity: "negative",
      usage: { ...speed_boots.usage!, activation: "cursed", target: "none" },
    };
    renderPanel({ items: [itemRow({ view: cursed, chargesLeft: 1 })] });
    expect(screen.getByText(p.cursed)).toBeTruthy();
    expect(screen.getByText(p.cursedMeta)).toBeTruthy();
    expect(screen.queryByText(t.iee.admin.window.before_roll)).toBeNull();
    expect(screen.queryByRole("button", { name: p.use })).toBeNull();
  });

  it("a reaction item says it waits for the dice and offers no use from here (wave B, spec §7.4)", () => {
    const speed_boots = view("speed_boots");
    const coin: EntryView = { ...speed_boots, key: "coin", usage: { ...speed_boots.usage!, window: "after_dice" } };
    renderPanel({ items: [itemRow({ view: coin })] });
    expect(screen.getByText(p.reactionMeta)).toBeTruthy();
    expect(screen.queryByText(t.iee.admin.window.after_dice)).toBeNull();
    // It is no passive item: it is used, just in the window.
    expect(screen.queryByText(p.passive)).toBeNull();
    expect(screen.queryByRole("button", { name: p.use })).toBeNull();
  });

  it("shows a charges badge only above one charge", () => {
    const { unmount } = renderPanel({ items: [itemRow({ chargesLeft: 1 })] });
    expect(screen.queryByText(p.charges.replace("{count}", "1"))).toBeNull();
    unmount();
    renderPanel({ items: [itemRow({ chargesLeft: 3 })] });
    expect(screen.getByText(p.charges.replace("{count}", "3"))).toBeTruthy();
  });

  it("submits a self-targeted item through the action with its id", async () => {
    renderPanel({ items: [itemRow({ id: "inv-7" })] });
    fireEvent.click(screen.getByRole("button", { name: p.use }));
    await waitFor(() => expect(actions.useItem).toHaveBeenCalledTimes(1));
    const formData = actions.useItem.mock.calls[0][1] as FormData;
    expect(formData.get("inventoryId")).toBe("inv-7");
  });

  it("opens the target picker for an other-targeted item", () => {
    renderPanel({ items: [otherItem({ id: "inv-9" })], targets: [targetRow()] });
    fireEvent.click(screen.getByRole("button", { name: p.use }));
    expect(screen.getByText(p.targetTitle)).toBeTruthy();
    expect(screen.getByText("Bob")).toBeTruthy();
  });

  it("blocks other-targeted items when targeting is disabled", () => {
    renderPanel({
      items: [otherItem()],
      allowTargeting: false,
      targets: [targetRow()],
    });
    const button = screen.getByRole("button", { name: p.use });
    expect((button as HTMLButtonElement).disabled).toBe(true);
    expect(button.getAttribute("title")).toBe(p.targetingDisabled);
  });

  it("surfaces an action error", async () => {
    actions.useItem.mockResolvedValue({ error: "already used" });
    renderPanel({ items: [itemRow()] });
    fireEvent.click(screen.getByRole("button", { name: p.use }));
    await waitFor(() => expect(screen.getByRole("alert").textContent).toContain("already used"));
  });
});

describe("InventoryPanel target picker", () => {
  it("lets a holder target themselves with an anyone item even when rivals are disabled", async () => {
    const boots = view("speed_boots");
    const anyone = itemRow({ view: { ...boots, usage: { ...boots.usage!, target: "any" } } });
    renderPanel({ items: [anyone], targets: [targetRow()], selfId: "self-id", allowTargeting: false });
    fireEvent.click(screen.getByRole("button", { name: p.use }));
    expect(screen.queryByText("Bob")).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: p.targetSelf }));
    await waitFor(() => expect(actions.useItem).toHaveBeenCalledTimes(1));
    expect((actions.useItem.mock.calls[0][1] as FormData).get("targetSeasonPlayerId")).toBe("self-id");
  });

  it("respects position filters when aiming at the holder", () => {
    const boots = view("speed_boots");
    const leaderOnly = itemRow({ view: { ...boots, usage: { ...boots.usage!, target: "any", filter: "leader" } } });
    renderPanel({ items: [leaderOnly], selfId: "me", selfPosition: 3, targets: [targetRow({ position: 4 })] });
    fireEvent.click(screen.getByRole("button", { name: p.use }));
    expect(screen.queryByRole("button", { name: p.targetSelf })).toBeNull();
    expect(screen.getByRole("button", { name: "Use · Bob" })).toBeTruthy();
  });

  it("submits the chosen target with both ids", async () => {
    renderPanel({
      items: [otherItem({ id: "inv-9" })],
      targets: [targetRow({ seasonPlayerId: "sp2" })],
    });
    fireEvent.click(screen.getByRole("button", { name: p.use }));
    fireEvent.click(screen.getByRole("button", { name: "Use · Bob" }));
    await waitFor(() => expect(actions.useItem).toHaveBeenCalledTimes(1));
    const formData = actions.useItem.mock.calls[0][1] as FormData;
    expect(formData.get("inventoryId")).toBe("inv-9");
    expect(formData.get("targetSeasonPlayerId")).toBe("sp2");
  });

  it("disables a protected target and explains why", () => {
    renderPanel({
      items: [otherItem()],
      targets: [targetRow({ targetable: false })],
    });
    fireEvent.click(screen.getByRole("button", { name: p.use }));
    const target = screen.getByRole("button", { name: "Use · Bob" }) as HTMLButtonElement;
    expect(target.disabled).toBe(true);
    expect(screen.getByText(p.targetProtected)).toBeTruthy();
    expect((screen.getByRole("button", { name: "Inventory · Bob" }) as HTMLButtonElement).disabled).toBe(false);
  });

  it("disables a rival out of reach and says so (wave B, spec §6.13)", () => {
    renderPanel({
      items: [otherItem()],
      targets: [targetRow({ untargetable: true }), targetRow({ seasonPlayerId: "sp3", username: "cid", displayName: "Cid" })],
    });
    fireEvent.click(screen.getByRole("button", { name: p.use }));
    expect((screen.getByRole("button", { name: "Use · Bob" }) as HTMLButtonElement).disabled).toBe(true);
    expect((screen.getByRole("button", { name: "Use · Cid" }) as HTMLButtonElement).disabled).toBe(false);
    expect(screen.getByText(p.targetOutOfReach)).toBeTruthy();
  });

  it("greys every use out while the player is kept from items, and says why (wave B, spec §6.13)", () => {
    renderPanel({ items: [itemRow(), otherItem({ id: "i2" })], forbidden: true });
    expect(screen.getByText(p.forbidden)).toBeTruthy();
    for (const button of screen.getAllByRole("button", { name: p.use })) expect((button as HTMLButtonElement).disabled).toBe(true);
  });

  it("greys every use out while a choice waits, and sends the player to it (wave B, spec §7.6)", () => {
    renderPanel({ items: [itemRow(), otherItem({ id: "i2" })], deciding: true });
    expect(screen.getByText(p.deciding)).toBeTruthy();
    for (const button of screen.getAllByRole("button", { name: p.use })) {
      expect((button as HTMLButtonElement).disabled).toBe(true);
      expect(button.getAttribute("title")).toBe(p.deciding);
    }
  });

  it("shows an empty hint when there is nobody to target", () => {
    renderPanel({ items: [otherItem()], targets: [] });
    fireEvent.click(screen.getByRole("button", { name: p.use }));
    expect(screen.getByText(p.targetNone)).toBeTruthy();
  });
});

describe("InventoryPanel — picks and target filters (spec §6.10)", () => {
  const speed_boots = view("speed_boots");
  const amulet: EntryView = {
    ...speed_boots,
    key: "amulet",
    usage: { ...speed_boots.usage!, target: "self", choice: { what: "any", character: "penalty", entryId: null, rarity: null } },
  };

  it("an item that asks for a pick lists the player's own it may take, and sends the one picked", async () => {
    renderPanel({
      items: [itemRow({ id: "inv-a", view: amulet })],
      statuses: [statusRow({ id: "s-bad", view: view("unlucky") }), statusRow({ id: "s-good", view: view("lucky") })],
    });
    fireEvent.click(screen.getByRole("button", { name: p.use }));
    const choices = within(screen.getByRole("dialog", { name: p.choiceTitle }));
    // Lucky is a bonus, so the amulet cannot remove it.
    expect(choices.queryByRole("button", { name: /Lucky/ })).toBeNull();
    fireEvent.click(choices.getByRole("button", { name: /Unlucky/ }));
    await waitFor(() => expect(actions.useItem).toHaveBeenCalledTimes(1));
    const formData = actions.useItem.mock.calls[0][1] as FormData;
    expect(formData.get("inventoryId")).toBe("inv-a");
    expect(formData.get("choiceInstanceId")).toBe("s-bad");
  });

  it("says so when there is nothing to pick", () => {
    renderPanel({ items: [itemRow({ view: amulet })], statuses: [statusRow({ view: view("lucky") })] });
    fireEvent.click(screen.getByRole("button", { name: p.use }));
    expect(screen.getByText(p.choiceNone)).toBeTruthy();
  });

  it("a filtered item offers only the players its filter allows, and says whom it reaches", () => {
    const hex = view("hex_scroll");
    const magnet: EntryView = { ...hex, usage: { ...hex.usage!, filter: "ahead" } };
    render(
      <I18nProvider locale="en" t={t}>
        <InventoryPanel
          items={[itemRow({ view: magnet })]}
          statuses={[]}
          targets={[targetRow({ seasonPlayerId: "sp-ahead", displayName: "Ahead", position: 12 }), targetRow({ seasonPlayerId: "sp-behind", displayName: "Behind", position: 2 })]}
          allowTargeting
          selfPosition={5}
        />
      </I18nProvider>,
    );
    expect(screen.getByText(p.filter.ahead)).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: p.use }));
    expect(screen.getByText("Ahead")).toBeTruthy();
    expect(screen.queryByText("Behind")).toBeNull();
  });
});

describe("InventoryPanel — a pick for the next game (wave C, spec §6.16)", () => {
  const boots = view("speed_boots");
  const asking = (pick: "genre" | "years" | "game"): EntryView => ({ ...boots, key: `pick_${pick}`, usage: { ...boots.usage!, target: "self", pick } });

  it("a genre: lists the pool's genres, and sends the one picked", async () => {
    renderPanel({ items: [itemRow({ id: "inv-g", view: asking("genre"), pick: { kind: "genre", options: ["horror", "rpg"] } })] });
    fireEvent.click(screen.getByRole("button", { name: p.use }));
    expect(screen.getByText(p.pickTitle.genre)).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "rpg" }));
    await waitFor(() => expect(actions.useItem).toHaveBeenCalledTimes(1));
    const formData = actions.useItem.mock.calls[0][1] as FormData;
    expect([formData.get("inventoryId"), formData.get("pickedGenre")]).toEqual(["inv-g", "rpg"]);
  });

  it("a decade: lists the pool's decades, and sends the span", async () => {
    renderPanel({ items: [itemRow({ id: "inv-y", view: asking("years"), pick: { kind: "years", options: [1990, 2000] } })] });
    fireEvent.click(screen.getByRole("button", { name: p.use }));
    fireEvent.click(screen.getByRole("button", { name: "1990–1999" }));
    await waitFor(() => expect(actions.useItem).toHaveBeenCalledTimes(1));
    expect((actions.useItem.mock.calls[0][1] as FormData).get("pickedYears")).toBe("1990-1999");
  });

  it("a game: searched for by title as the player types, and the one picked sent", async () => {
    actions.pickGames.mockImplementation(async (_id: string, q: string) =>
      [{ id: "g-1", title: "Celeste" }, { id: "g-2", title: "Hades" }].filter((g) => g.title.toLowerCase().includes(q.toLowerCase())),
    );
    renderPanel({ items: [itemRow({ id: "inv-f", view: asking("game"), pick: { kind: "game" } })] });
    fireEvent.click(screen.getByRole("button", { name: p.use }));
    expect(screen.getByText(p.pickSearching)).toBeTruthy();
    await waitFor(() => expect(screen.getByRole("button", { name: "Hades" })).toBeTruthy());
    expect(actions.pickGames).toHaveBeenCalledWith("inv-f", "");
    fireEvent.change(screen.getByRole("searchbox", { name: p.pickSearch }), { target: { value: "cel" } });
    await waitFor(() => expect(screen.queryByRole("button", { name: "Hades" })).toBeNull());
    expect(actions.pickGames).toHaveBeenLastCalledWith("inv-f", "cel");
    fireEvent.click(screen.getByRole("button", { name: "Celeste" }));
    await waitFor(() => expect(actions.useItem).toHaveBeenCalledTimes(1));
    expect((actions.useItem.mock.calls[0][1] as FormData).get("pickedGameId")).toBe("g-1");
  });

  it("says so when the pool offers nothing to pick", () => {
    renderPanel({ items: [itemRow({ view: asking("genre"), pick: { kind: "genre", options: [] } })] });
    fireEvent.click(screen.getByRole("button", { name: p.use }));
    expect(screen.getByText(p.pickNone)).toBeTruthy();
  });
});

describe("InventoryPanel — a cell to stand on (wave D, spec §6.18)", () => {
  const boots = view("speed_boots");
  const mine: EntryView = { ...boots, key: "mine", usage: { ...boots.usage!, target: "self", pick: "cell" } };

  it("lists the free cells, says what everyone will see, and sends the one picked", async () => {
    renderPanel({ items: [itemRow({ id: "inv-m", view: mine, pick: { kind: "cell", options: [3, 14, 27] } })] });
    fireEvent.click(screen.getByRole("button", { name: p.use }));
    expect(screen.getByText(p.pickTitle.cell)).toBeTruthy();
    expect(screen.getByText(p.pickCellHint)).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Cell 14" }));
    await waitFor(() => expect(actions.useItem).toHaveBeenCalledTimes(1));
    const formData = actions.useItem.mock.calls[0][1] as FormData;
    expect([formData.get("inventoryId"), formData.get("pickedCell")]).toEqual(["inv-m", "14"]);
  });

  it("says so when no cell is free", () => {
    renderPanel({ items: [itemRow({ view: mine, pick: { kind: "cell", options: [] } })] });
    fireEvent.click(screen.getByRole("button", { name: p.use }));
    expect(screen.getByText(p.pickCellNone)).toBeTruthy();
  });
});

describe("InventoryPanel — picks from the season's catalog (spec §6.12)", () => {
  const speed_boots = view("speed_boots");
  const joker: EntryView = {
    ...speed_boots,
    key: "joker",
    usage: { ...speed_boots.usage!, target: "self", entryChoice: { rarity: ["common"], activation: "active" } },
  };
  const offers = [view("speed_boots"), view("hex_scroll")];

  it("lists what the season offers, and sends the one picked", async () => {
    renderPanel({ items: [itemRow({ id: "inv-j", view: joker, entryOptions: offers })] });
    fireEvent.click(screen.getByRole("button", { name: p.use }));
    expect(screen.getByText(p.entryTitle)).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: /Hex Scroll/ }));
    await waitFor(() => expect(actions.useItem).toHaveBeenCalledTimes(1));
    const formData = actions.useItem.mock.calls[0][1] as FormData;
    expect(formData.get("inventoryId")).toBe("inv-j");
    expect(formData.get("chosenEntryId")).toBe(VIEWS.hex_scroll!.entryId);
    expect(formData.get("choiceInstanceId")).toBeNull();
  });

  it("says so when the season offers nothing", () => {
    renderPanel({ items: [itemRow({ view: joker, entryOptions: [] })] });
    fireEvent.click(screen.getByRole("button", { name: p.use }));
    expect(screen.getByText(p.entryNone)).toBeTruthy();
  });

  it("a pick of one's own, then one of the catalog: the first step moves on, the last sends both", async () => {
    const stone: EntryView = {
      ...joker,
      key: "stone",
      usage: { ...joker.usage!, choice: { what: "item", character: "bonus", entryId: null, rarity: ["common"] } },
    };
    renderPanel({
      items: [
        itemRow({ id: "inv-s", view: stone, entryOptions: offers }),
        itemRow({ id: "inv-b", view: view("speed_boots") }),
        itemRow({ id: "inv-r", view: view("cleansing_salve") }),
      ],
    });
    fireEvent.click(screen.getByRole("button", { name: p.use }));
    const choices = within(screen.getByRole("dialog", { name: p.choiceTitle }));
    // The stone cannot turn the rare salve.
    expect(choices.queryByRole("button", { name: /Cleansing Salve/ })).toBeNull();
    fireEvent.click(choices.getByRole("button", { name: /Boots of Speed/ }));
    expect(actions.useItem).not.toHaveBeenCalled();
    expect(screen.getByText(p.entryTitle)).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: /Hex Scroll/ }));
    await waitFor(() => expect(actions.useItem).toHaveBeenCalledTimes(1));
    const formData = actions.useItem.mock.calls[0][1] as FormData;
    expect([formData.get("inventoryId"), formData.get("choiceInstanceId"), formData.get("chosenEntryId")]).toEqual([
      "inv-s",
      "inv-b",
      VIEWS.hex_scroll!.entryId,
    ]);
  });

  it("an aimed item that also picks asks whom first", async () => {
    const hex = view("hex_scroll");
    const aimed: EntryView = { ...hex, key: "aimed", usage: { ...hex.usage!, entryChoice: { rarity: null, activation: null } } };
    renderPanel({ items: [itemRow({ id: "inv-x", view: aimed, entryOptions: offers })], targets: [targetRow({ seasonPlayerId: "sp2" })] });
    fireEvent.click(screen.getByRole("button", { name: p.use }));
    fireEvent.click(screen.getByRole("button", { name: "Select · Bob" }));
    expect(screen.getByText(p.entryTitle)).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: /Boots of Speed/ }));
    await waitFor(() => expect(actions.useItem).toHaveBeenCalledTimes(1));
    const formData = actions.useItem.mock.calls[0][1] as FormData;
    expect([formData.get("targetSeasonPlayerId"), formData.get("chosenEntryId")]).toEqual(["sp2", VIEWS.speed_boots!.entryId]);
  });
});

describe("InventoryPanel statuses", () => {
  it("renders a rolls-left meter with one pip per roll the season gives it", () => {
    renderPanel({ statuses: [statusRow({ remaining: 2 })] });
    const meter = screen.getByTitle(p.expiresIn.replace("{count}", "2"));
    expect(meter.querySelectorAll("span.w-1\\.5").length).toBe(3);
  });

  it("renders a triggers-left meter", () => {
    const ward = view("ward", { duration: { unit: "triggers", count: 5 } });
    renderPanel({ statuses: [statusRow({ remaining: 4, view: ward })] });
    const meter = screen.getByTitle(p.expiresCharges.replace("{count}", "4"));
    expect(meter.querySelectorAll("span.w-1\\.5").length).toBe(5);
  });

  it("counts moves and passed games in their own words", () => {
    const moves = view("tailwind", { duration: { unit: "moves", count: 2 } });
    const passed = view("momentum", { duration: { unit: "passed_games", count: 3 } });
    renderPanel({ statuses: [statusRow({ id: "a", remaining: 1, view: moves }), statusRow({ id: "b", remaining: 3, view: passed })] });
    expect(screen.getByTitle(p.expiresMoves.replace("{count}", "1"))).toBeTruthy();
    expect(screen.getByTitle(p.expiresPassed.replace("{count}", "3"))).toBeTruthy();
  });

  it("labels a status with no counter as permanent", () => {
    const forever = view("tailwind", { duration: { unit: "permanent", count: null } });
    renderPanel({ statuses: [statusRow({ remaining: null, view: forever })] });
    expect(screen.getByText(p.permanent)).toBeTruthy();
  });

  it("does not draw pips when the season shortened the duration after the grant", () => {
    renderPanel({ statuses: [statusRow({ remaining: 5 })] });
    const meter = screen.getByTitle(p.expiresIn.replace("{count}", "5"));
    expect(meter.querySelectorAll("span.w-1\\.5").length).toBe(0);
  });

  it("shows the polarity badge from the entry", () => {
    renderPanel({ statuses: [statusRow()] });
    expect(screen.getByText(t.iee.polarity.negative)).toBeTruthy();
    cleanup();
    renderPanel({ statuses: [statusRow({ view: view("lucky") })] });
    expect(screen.getByText(t.iee.polarity.positive)).toBeTruthy();
  });

  it("credits the caster or the source cell", () => {
    const { unmount } = renderPanel({ statuses: [statusRow({ castByUsername: "bob" })] });
    expect(screen.getByText(p.castBy.replace("{name}", "bob"))).toBeTruthy();
    unmount();
    renderPanel({ statuses: [statusRow()] });
    expect(screen.getByText(p.fromCell)).toBeTruthy();
  });
});
