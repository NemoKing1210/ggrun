// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";

import { I18nProvider } from "@/lib/i18n/client";
import { getDictionary } from "@/lib/i18n/dictionaries";
import type { GameSummary } from "@/components/dashboard/RollCard";

import { GamesHistory, type HistoryRoll } from "./GamesHistory";
import { onChatDraft } from "@/components/chat/draft";
import { format } from "@/lib/i18n/format";

const t = getDictionary("en");

class IntersectionObserverStub {
  observe() {}
  unobserve() {}
  disconnect() {}
  takeRecords() {
    return [];
  }
}

beforeAll(() => {
  vi.stubGlobal("IntersectionObserver", IntersectionObserverStub);
});

const game = (over: Partial<GameSummary> = {}): GameSummary => ({
  title: "Doom",
  platform: "PC",
  coverUrl: "/doom.png",
  genres: [],
  tags: [],
  metacritic: null,
  rating: null,
  releasedAt: null,
  esrb: null,
  description: null,
  playtimeHours: null,
  stores: null,
  website: null,
  externalSource: null,
  ...over,
});

const roll = (over: Partial<HistoryRoll> = {}): HistoryRoll => ({
  id: "r1",
  status: "passed",
  rolledAt: "2026-03-03T14:05:00.000Z",
  resolvedAt: "2026-03-03T15:20:00.000Z",
  game: game(),
  rating: null,
  notes: null,
  ...over,
});

function renderHistory(rolls: HistoryRoll[]) {
  return render(
    <I18nProvider locale="en" t={t}>
      <GamesHistory rolls={rolls} />
    </I18nProvider>,
  );
}

afterEach(() => cleanup());

describe("GamesHistory list", () => {
  it("never fills a new tip or a chat draft from the player's pass notes", () => {
    const c = t.core.dashboard.company;
    const drafts: string[] = [];
    const release = onChatDraft(({ text }) => drafts.push(text));
    try {
      renderHistory([roll({ notes: "The last room", tipEditor: { body: null, canShare: true } })]);
      fireEvent.click(screen.getByText(c.add));
      expect((screen.getByRole("textbox", { name: c.prompt }) as HTMLTextAreaElement).value).toBe("");
      expect(drafts).toEqual([]);
      fireEvent.click(screen.getByRole("button", { name: c.highlight }));
      expect(drafts).toEqual([format(c.highlightDraft, { title: "Doom" })]);
    } finally {
      release();
    }
  });

  it("renders nothing for an empty history", () => {
    const { container } = renderHistory([]);
    expect(container.querySelectorAll("li")).toHaveLength(0);
  });

  it("renders title, a localized status and the date range in device time", () => {
    renderHistory([roll({ status: "dropped" })]);
    expect(screen.getByText("Doom")).toBeTruthy();
    expect(screen.getByText(t.profile.rollStats.dropped)).toBeTruthy();
    const fmt = new Intl.DateTimeFormat("en", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" });
    const time = screen.getByText((_, el) => el?.tagName === "TIME" && el.textContent ===
      fmt.formatRange(new Date(roll().rolledAt), new Date(roll().resolvedAt!)));
    expect(time.getAttribute("datetime")).toBe("2026-03-03T14:05:00.000Z");
  });

  it("pairs moves by roll id, preserving unmatched moves without attaching them to a reroll", () => {
    const move = { id: "m", gameRollId: "r1", createdAt: roll().resolvedAt!, from: 6, to: 10, dice: [4], cell: null };
    render(<I18nProvider locale="en" t={t}>
      <GamesHistory rolls={[roll({ id: "r2", status: "rerolled" }), roll()]} boardPath="/seasons/test/board"
        moves={[{ ...move, id: "outside", gameRollId: null, to: 7 }, move]} />
    </I18nProvider>);
    expect(screen.getAllByRole("listitem")).toHaveLength(3);
    const destination = screen.getByRole("link", { name: /10/ });
    expect(destination.getAttribute("href")).toBe("/seasons/test/board?cell=10#adventure-map");
    expect(destination.closest("li")?.textContent).toContain(t.profile.rollStats.passed);
    expect(screen.getByText(t.profile.route.rerolled).closest("li")?.querySelector("a")).toBeNull();
    expect(screen.getByRole("link", { name: /7/ }).closest("li")?.textContent).not.toContain("Doom");
  });

  it("falls back to the missing-catalog notice when the game row is gone", () => {
    renderHistory([roll({ game: null })]);
    expect(screen.getByText(t.core.dashboard.missingCatalogEntry)).toBeTruthy();
    expect(screen.queryByRole("button", { name: t.core.gameInfo.details })).toBeNull();
  });

  it("uses the game cover when available and a placeholder otherwise", () => {
    const { container, unmount } = renderHistory([roll()]);
    expect(container.querySelector('img[src="/doom.png"]')).toBeTruthy();
    unmount();
    const { container: bare } = renderHistory([roll({ game: game({ coverUrl: null }) })]);
    expect(bare.querySelector("img")).toBeNull();
  });

  it("shows the platform chip and catalog meta badges", () => {
    renderHistory([roll({ game: game({ metacritic: 88 }) })]);
    expect(screen.getByText("PC")).toBeTruthy();
    expect(screen.getByText(`${t.core.gameInfo.metaLabel} 88`)).toBeTruthy();
  });

  it("shows the player rating only when present", () => {
    const { unmount } = renderHistory([roll({ rating: 7 })]);
    expect(screen.getByText("7/10")).toBeTruthy();
    unmount();
    renderHistory([roll({ rating: null })]);
    expect(screen.queryByText("7/10")).toBeNull();
  });

  it("quotes the notes when present", () => {
    renderHistory([roll({ notes: "Great run" })]);
    expect(screen.getByText("“Great run”")).toBeTruthy();
  });

  it("tones a dropped row as a danger state", () => {
    renderHistory([roll({ status: "dropped" })]);
    expect(screen.getByText(t.profile.rollStats.dropped).className).toContain("text-red-300");
  });
});

describe("GamesHistory — completion conditions (wave C, spec §6.17)", () => {
  it("each game shows what it was to be passed with, in the reader's language — Russian where it has none", () => {
    renderHistory([
      roll({ id: "r1", conditions: [{ id: "c-1", text: { ru: "Без смертей" }, from: null }] }),
      roll({ id: "r2", game: game({ title: "Quake" }) }),
    ]);
    const blocks = screen.getAllByRole("region", { name: t.iee.conditions.heading });
    expect(blocks).toHaveLength(1);
    expect(blocks[0]!.textContent).toContain("Без смертей");
  });
});

describe("GamesHistory details", () => {
  it("opens the details modal for the clicked roll", () => {
    renderHistory([roll({ id: "r1", game: game({ title: "Quake" }) })]);
    fireEvent.click(screen.getByRole("button", { name: t.core.gameInfo.details }));
    const dialog = screen.getByRole("dialog");
    expect(within(dialog).getByText("Quake")).toBeTruthy();
  });

  it("closes the details modal", async () => {
    renderHistory([roll()]);
    fireEvent.click(screen.getByRole("button", { name: t.core.gameInfo.details }));
    expect(screen.getByRole("dialog")).toBeTruthy();
    fireEvent.click(within(screen.getByRole("dialog")).getByRole("button", { name: t.core.gameInfo.close }));
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
  });
});
