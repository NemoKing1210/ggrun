import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";

import { LOCALES, type Locale } from "@/lib/i18n/config";
import { getDictionary } from "@/lib/i18n/dictionaries";
import { format } from "@/lib/i18n/format";
import type { SeasonMemory } from "@/lib/modules/player/service/season-memory";
import { SeasonMemoryCard } from "./SeasonMemoryCard";

const memory: SeasonMemory = {
  slug: "cove", title: "Cove", position: 4, finishedAt: null,
  runs: [{ slug: "cove", title: "Cove" }],
  steps: [], games: [], milestones: undefined, lighthouse: undefined, moments: undefined,
  completedChallenges: [], showReviewLink: false,
};
function render(locale: Locale, changes: Partial<SeasonMemory> = {}) {
  return renderToStaticMarkup(<SeasonMemoryCard
    username="Ada" memory={{ ...memory, ...changes }} labels={getDictionary(locale).profile.memory} locale={locale}
  />);
}

describe("SeasonMemoryCard", () => {
  it.each(LOCALES)("links an unfinished route to its last cell without claiming a finish in %s", (locale) => {
    const m = getDictionary(locale).profile.memory;
    const html = render(locale);
    expect(html).toContain('id="season-memory"');
    expect(html).toContain('href="/seasons/cove/board?cell=4#adventure-map"');
    expect(html).toContain(format(m.lastCell, { position: 4 }));
    expect(html).toContain(m.noMoves);
    expect(html).toContain(m.noGames);
    expect(html).not.toContain(m.switchRun);
    expect(html).not.toContain(m.lit);
    expect(html).not.toContain(m.checkpoints);
    expect(html).not.toContain(m.moments.heading);
    expect(html).not.toContain(getDictionary(locale).board.expedition.heading);
    expect(html).not.toContain("hq-challenges");
  });

  it.each(LOCALES)("links the shared expedition result without claiming personal credit in %s", (locale) => {
    const text = getDictionary(locale).board.expedition;
    const html = render(locale, { achievements: [
      { kind: "bridge", position: 7, completed: true, contributed: false },
    ] });
    expect(html).toContain(text.heading);
    expect(html).toContain(text.bridge.name);
    expect(html).toContain(text.bridge.completed);
    expect(html).toContain('href="/seasons/cove/board?cell=7#adventure-map"');
    expect(html).not.toContain(text.contributed);
  });

  it("credits the owner for helping at a site the team has yet to complete", () => {
    const text = getDictionary("en").board.expedition;
    const html = render("en", { achievements: [
      { kind: "observatory", position: 15, completed: false, contributed: true },
    ] });
    expect(html).toContain(text.observatory.name);
    expect(html).toContain(text.contributed);
    expect(html).toContain('href="/seasons/cove/board?cell=15#adventure-map"');
    expect(html).not.toContain(text.observatory.completed);
  });

  it("keeps personal highlights in the owner's keepsake without an invitation to keep playing", () => {
    const labels = getDictionary("en").profile.memory.moments;
    const html = render("en", { moments: {
      count: 1, afterDrop: true, highlights: [{ title: "First", coverUrl: null, first: true, comeback: false }],
    } });
    expect(html).toContain(labels.heading);
    expect(html).toContain(labels.first);
    expect(html).toContain(format(labels.total, { count: 1 }));
    expect(html).not.toContain(labels.returnHint);
    expect(html).not.toContain(format(labels.goal, { count: 1, target: 3 }));
  });

  it("distinguishes a stamp from a visited chapter and links both to their own region", () => {
    const html = render("en", { milestones: {
      positions: [6, 12, 18], reached: [6, 12],
      chapters: [
        { position: 6, theme: "fantasy", slot: 1, track: "mastery", stamped: true },
        { position: 12, theme: "fantasy", slot: 2, track: "discovery" },
        { position: 18, theme: "fantasy", slot: 3, track: "community" },
      ],
    } });
    expect(html).toContain("Stamp · Dwarven Forge");
    expect(html).toContain("Moonlit Mire");
    expect(html).not.toContain("Stamp · Moonlit Mire");
    expect(html).not.toContain("High Citadel");
    expect(html).toContain("cell=6#adventure-map");
    expect(html).toContain("cell=12#adventure-map");
  });

  it("links seasons and only the recorded checkpoints, retaining the personal light", () => {
    const m = getDictionary("en").profile.memory;
    const finishedAt = new Date("2026-03-02T12:00:00Z");
    const html = render("en", {
      runs: [...memory.runs, { slug: "second run", title: "Second" }],
      position: 19, finishedAt,
      completedChallenges: ["Trophy hunt"], showReviewLink: true,
      milestones: { positions: [6, 12, 18], reached: [6, 18] },
      lighthouse: { contributed: true, lit: true, contributors: 2, target: 2 },
    });
    expect(html).toContain('href="/players/Ada?run=second%20run#season-memory"');
    expect(html).toContain('aria-current="page"');
    expect(html).toContain(format(m.finish, { position: 19, date: new Intl.DateTimeFormat("en", { dateStyle: "medium" }).format(finishedAt) }));
    expect(html).toContain('href="/seasons/cove/board?cell=6#adventure-map"');
    expect(html).toContain('href="/seasons/cove/board?cell=18#adventure-map"');
    expect(html).not.toContain("cell=12");
    expect(html).toContain(m.lit);
    expect(html).toContain(m.contributed);
    expect(html).toContain("Trophy hunt");
    expect(html).toContain('href="/dashboard#hq-challenges"');
  });

  it("keeps every game and move in long routes, even a pass with no remaining title", () => {
    const m = getDictionary("en").profile.memory;
    const html = render("en", {
      games: [...Array.from({ length: 6 }, (_, index) => ({ title: `Game ${index}`, coverUrl: "/cover.webp" })), { title: null, coverUrl: null }],
      steps: Array.from({ length: 9 }, (_, index) => ({ from: index, to: index + 1 })),
      lighthouse: { contributed: false, lit: true, contributors: 8, target: 6 },
    });
    expect(html).toContain(m.moreGames);
    expect(html).toContain(m.removed);
    expect(html).toContain("Game 5");
    expect(html).toContain(m.moreMoves);
    expect(html).toContain(format(m.move, { from: 8, to: 9 }));
    expect(html).toContain(m.lit);
    expect(html).not.toContain(m.contributed);
  });
});
