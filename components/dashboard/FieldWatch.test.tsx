// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

import type { AdventurePlayer } from "@/components/board/adventure/layout";
import { I18nProvider } from "@/lib/i18n/client";
import { getDictionary } from "@/lib/i18n/dictionaries";
import { format } from "@/lib/i18n/format";
import { FieldWatch } from "./FieldWatch";

const t = getDictionary("en");
const w = t.core.dashboard.watch;
const inspect = vi.hoisted(() => vi.fn());
vi.mock("@/lib/modules/iee/actions/peer-inventory", () => ({ getPeerInventoryAction: inspect }));
const self: AdventurePlayer = { seasonPlayerId: "self", username: "pilot", position: 4 };
const leader: AdventurePlayer = {
  seasonPlayerId: "leader", username: "sam", displayName: "Sam Lee", position: 7,
  currentGame: { title: "Night Flight", genres: [], description: null, platform: null },
};

function watch(players: AdventurePlayer[]) {
  const onWatch = vi.fn();
  const panel = (rows: AdventurePlayer[]) => (
    <I18nProvider locale="en" t={t}>
      <FieldWatch players={rows} selfId="self" onWatch={onWatch} />
    </I18nProvider>
  );
  const view = render(panel(players));
  return { onWatch, update: (rows: AdventurePlayer[]) => view.rerender(panel(rows)) };
}

afterEach(() => { cleanup(); inspect.mockReset(); });

describe("FieldWatch", () => {
  it("separates inspecting a player from following and distinguishes private drops from an empty bag", async () => {
    const { peer } = t.iee.panel;
    const { onWatch } = watch([{ ...self, canInspectInventory: true }, { ...leader, canInspectInventory: true }]);
    expect(screen.queryByRole("button", { name: /Inventory · pilot/ })).toBeNull();
    expect(inspect).not.toHaveBeenCalled();
    inspect.mockResolvedValueOnce({ items: [], statuses: [], itemsHidden: true });
    fireEvent.click(screen.getByRole("button", { name: "Inventory · Sam Lee" }));
    const dialog = within(screen.getByRole("dialog"));
    await dialog.findByText(peer.hidden);
    expect(dialog.getByText(peer.noEffects)).toBeTruthy();
    expect(within(dialog.getByRole("region", { name: t.iee.panel.heading })).queryByText("0")).toBeNull();
    expect(dialog.queryByText(peer.empty)).toBeNull();
    expect(onWatch).not.toHaveBeenCalled();
    expect(inspect).toHaveBeenCalledExactlyOnceWith("leader");

    inspect.mockResolvedValueOnce({ items: [], statuses: [], itemsHidden: false });
    fireEvent.click(dialog.getByRole("button", { name: peer.refresh }));
    await dialog.findByText(peer.empty);
    expect(dialog.queryByText(peer.hidden)).toBeNull();
    expect(inspect).toHaveBeenCalledTimes(2);
  });

  it("handles a failed read, retries and drops a stale response after permission changes", async () => {
    const { peer } = t.iee.panel;
    const { update } = watch([self, { ...leader, canInspectInventory: true }]);
    inspect.mockRejectedValueOnce(new Error("offline"));
    fireEvent.click(screen.getByRole("button", { name: "Inventory · Sam Lee" }));
    expect((await screen.findByRole("alert")).textContent).toBe(peer.error);
    const pending = Promise.withResolvers<null>();
    inspect.mockReturnValueOnce(pending.promise);
    fireEvent.click(screen.getByRole("button", { name: peer.refresh }));
    expect(screen.getByText(peer.loading)).toBeTruthy();
    update([self, { ...leader, seasonPlayerId: "new", displayName: "Jay", canInspectInventory: true }]);
    expect(screen.queryByRole("dialog")).toBeNull();
    inspect.mockResolvedValueOnce({ items: [], statuses: [], itemsHidden: false });
    fireEvent.click(screen.getByRole("button", { name: "Inventory · Jay" }));
    await screen.findByText(peer.empty);
    await act(async () => pending.resolve(null));
    expect(screen.getByText(peer.empty)).toBeTruthy();
    inspect.mockResolvedValueOnce(null);
    fireEvent.click(screen.getByRole("button", { name: peer.refresh }));
    await screen.findByText(peer.unavailable);
    expect(screen.queryByText(peer.empty)).toBeNull();
  });

  it("brings the viewer first, shows current assignments and follows by participant ID", () => {
    const { onWatch } = watch([leader, self]);
    const roster = within(screen.getByRole("region", { name: w.heading }));
    expect(roster.getByText("2")).toBeTruthy();
    const [mine, theirs] = roster.getAllByRole("button");
    expect(within(mine).getByText(t.core.dashboard.youHere)).toBeTruthy();
    expect(within(mine).getByText(w.noGame)).toBeTruthy();
    expect(within(theirs).getByText("Sam Lee")).toBeTruthy();
    expect(within(theirs).getByText("Night Flight")).toBeTruthy();
    expect(within(theirs).getByText("#7")).toBeTruthy();
    expect(within(theirs).getByText("+3")).toBeTruthy();
    fireEvent.click(theirs);
    fireEvent.click(mine);
    expect(onWatch.mock.calls).toEqual([["leader"], ["self"]]);
  });

  it("keeps a runner on each side in view before a crowded cell and retains the rest of the standings", () => {
    const runner = (name: string, position: number): AdventurePlayer => ({
      seasonPlayerId: name, username: name, position, status: "active",
    });
    const players = [
      { ...leader, status: "finished" as const, position: 5 },
      runner("far", 12), runner("ahead", 7), runner("tied", 7),
      runner("same", 4), runner("shared", 4), runner("behind", 1),
      { ...runner("out", 3), status: "withdrawn" as const },
    ];
    const { onWatch, update } = watch([...players, { ...self, status: "active" }]);
    const followInOrder = () => {
      onWatch.mockClear();
      for (const button of screen.getAllByRole("button")) fireEvent.click(button);
      return onWatch.mock.calls.map(([id]) => id);
    };
    expect(followInOrder()).toEqual(["self", "ahead", "behind", "same", "shared", "leader", "far", "tied", "out"]);
    expect(screen.getByText(t.core.playerStatuses.finished)).toBeTruthy();
    expect(screen.getByText(t.core.playerStatuses.withdrawn)).toBeTruthy();
    expect(screen.queryByText("Night Flight")).toBeNull();

    update([...players, { ...self, position: 8 }]);
    expect(followInOrder().slice(0, 3)).toEqual(["self", "far", "ahead"]);
    update([...players, { ...self, position: 0 }]);
    expect(followInOrder().slice(0, 2)).toEqual(["self", "behind"]);
    update([...players, { ...self, position: 14 }]);
    expect(followInOrder().slice(0, 2)).toEqual(["self", "far"]);
  });

  it("keeps standings order for spectators and only pins the viewer after finishing", () => {
    const rows = [leader, { seasonPlayerId: "fox", username: "fox", position: 5 }];
    const { update } = watch(rows);
    expect(within(screen.getAllByRole("listitem")[0]).getByText("Sam Lee")).toBeTruthy();
    update([...rows, { ...self, status: "finished" }]);
    const [mine, first, second] = screen.getAllByRole("listitem");
    expect(within(mine).getByText(t.core.dashboard.youHere)).toBeTruthy();
    expect(within(first).getByText("Sam Lee")).toBeTruthy();
    expect(within(second).getByText("fox")).toBeTruthy();
  });

  it("updates differences from the viewer after movement, including shared cells", () => {
    const { update } = watch([leader, self]);
    for (const [position, n] of [[4, "+3"], [7, "0"], [9, "-2"]] as const) {
      update([leader, { ...self, position }]);
      expect(screen.getByText(format(w.gap, { n }))).toBeTruthy();
    }
  });

  it("omits misleading gaps without a viewer and distinguishes a missing game title from no game", () => {
    const { update } = watch([
      { ...leader, currentGame: { ...leader.currentGame!, title: null } },
      { seasonPlayerId: "fox", username: "fox", status: "finished", position: 9 },
    ]);
    expect(screen.getByText(t.board.live.unknownGame)).toBeTruthy();
    expect(screen.getByText(t.core.playerStatuses.finished)).toBeTruthy();
    expect(screen.queryByText(/Cell difference/)).toBeNull();
    update([]);
    expect(screen.queryByRole("region", { name: w.heading })).toBeNull();
  });
});
