// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

import { I18nProvider } from "@/lib/i18n/client";
import { getDictionary } from "@/lib/i18n/dictionaries";
import { format } from "@/lib/i18n/format";
import { onChatDraft } from "@/components/chat/draft";
import { GameCompany } from "./GameCompany";
import { GameTipControls } from "./GameTipControls";

const action = vi.hoisted(() => vi.fn());
vi.mock("@/lib/modules/player/actions/game-tips", () => ({ gameTipAction: action }));
const t = getDictionary("en");
const c = t.core.dashboard.company;

afterEach(() => {
  action.mockReset();
  cleanup();
});

describe("help from runners with the same game", () => {
  it("brings tips forward, keeps them folded and prepares a question only on request", () => {
    const peers = [
      { username: "leaf", displayName: "Leaf", passed: false, tip: null },
      { username: "sky", displayName: null, passed: true, tip: null },
      { username: "bee", displayName: null, passed: true, tip: "Look upstairs." },
    ];
    const drafts = vi.fn();
    const release = onChatDraft(drafts);
    try {
      render(<I18nProvider t={t} locale="en"><GameCompany peers={peers} title="Orchard" /></I18nProvider>);
      expect(screen.getByRole("link", { name: "bee" }).getAttribute("href")).toBe("/players/bee");
      const tip = screen.getByText("Look upstairs.").closest("details")!;
      expect(tip.open).toBe(false);
      fireEvent.click(screen.getByText(format(c.reveal, { name: "bee" })));
      expect(tip.open).toBe(true);
      const others = screen.getByText(format(c.more, { count: 1 }));
      fireEvent.click(others);
      expect(within(others.closest("details")!).getByRole("link", { name: "sky" })).toBeTruthy();
      expect(drafts).not.toHaveBeenCalled();
      fireEvent.click(screen.getByRole("button", { name: c.ask }));
      expect(drafts).toHaveBeenCalledExactlyOnceWith({ text: format(c.askDraft, { title: "Orchard" }) });
    } finally {
      release();
    }
  });

  it("keeps a failed draft, updates only on explicit submit, and confirms withdrawal", async () => {
    action.mockResolvedValueOnce({ error: "Try again" }).mockResolvedValueOnce({ ok: "share" }).mockResolvedValueOnce({ ok: "remove" });
    render(<I18nProvider t={t} locale="en">
      <GameTipControls rollId="r1" title="Orchard" editor={{ body: "First tip", canShare: true }} />
    </I18nProvider>);
    fireEvent.click(screen.getByText(c.edit));
    const input = screen.getByRole("textbox", { name: c.prompt }) as HTMLTextAreaElement;
    const save = screen.getByRole("button", { name: c.save }) as HTMLButtonElement;
    expect(save.disabled).toBe(true);
    expect(input.maxLength).toBe(240);
    fireEvent.change(input, { target: { value: "Try the bridge." } });
    expect(action).not.toHaveBeenCalled();
    await act(async () => { fireEvent.click(save); });
    expect(screen.getByRole("alert").textContent).toBe("Try again");
    expect(input.value).toBe("Try the bridge.");
    await act(async () => { fireEvent.click(save); });
    expect(screen.getByText(c.shared)).toBeTruthy();
    expect(Object.fromEntries(action.mock.calls[1][1])).toEqual({ rollId: "r1", intent: "share", tip: "Try the bridge." });
    fireEvent.click(screen.getByRole("button", { name: c.remove }));
    const dialog = within(screen.getByRole("dialog"));
    expect(dialog.getByText(c.confirm)).toBeTruthy();
    expect(action).toHaveBeenCalledTimes(2);
    await act(async () => { fireEvent.click(dialog.getAllByRole("button").at(-1)!); });
    expect(Object.fromEntries(action.mock.calls[2][1])).toEqual({ rollId: "r1", intent: "remove" });
    expect(screen.getByText(c.removed)).toBeTruthy();
  });
});
