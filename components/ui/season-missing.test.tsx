// @vitest-environment node
import Link from "next/link";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";

import { getDictionary } from "@/lib/i18n/dictionaries";
import { format } from "@/lib/i18n/format";

import { EmptyState } from "./page-header";
import { SeasonMissing } from "./season-missing";

const publicSeasons = vi.hoisted(() => vi.fn());
vi.mock("@/lib/modules/season/repository/seasons", () => ({
  listPublicSeasons: publicSeasons,
}));

vi.mock("@/lib/infrastructure/auth/session", () => ({
  getCurrentUser: async () => null,
}));

vi.mock("next/headers", () => ({
  cookies: async () => ({ get: () => undefined }),
  headers: async () => ({ get: () => null }),
}));

const t = getDictionary("en");
const copy = t.board.missing;

describe("SeasonMissing", () => {
  it("points first-time visitors to players when there is no public season", async () => {
    publicSeasons.mockResolvedValueOnce([]);
    const html = renderToStaticMarkup(await SeasonMissing());
    expect(html).toContain(copy.title);
    expect(html).toContain(copy.text);
    expect(html).toContain('href="/players"');
    expect(html).not.toContain('href="/seasons"');
  });

  it("opens a real season instead of looping back to another missing-season page", async () => {
    publicSeasons.mockResolvedValueOnce([
      { title: "Solstice", slug: "solstice", status: "finished" },
      { title: "Winter", slug: "winter", status: "archived" },
    ]);
    const html = renderToStaticMarkup(await SeasonMissing());
    expect(html).toContain(format(copy.betweenText, { season: "Solstice" }));
    expect(html).toContain(copy.openResults);
    expect(html).toContain('href="/seasons/solstice"');
    expect(html).toContain('href="/seasons"');
    for (const path of ["board", "leaderboard", "feed", "rules"]) {
      expect(html).not.toContain(`href="/${path}"`);
    }
  });

  it("keeps a paused run reachable ahead of finished seasons", async () => {
    publicSeasons.mockResolvedValueOnce([
      { title: "Sprint", slug: "sprint", status: "finished" },
      { title: "Endurance", slug: "endurance", status: "paused" },
    ]);
    const html = renderToStaticMarkup(await SeasonMissing());
    expect(html).toContain(copy.paused);
    expect(html).toContain(copy.openSeason);
    expect(html).toContain('href="/seasons/endurance"');
    expect(html).not.toContain(copy.openResults);
  });
});

describe("EmptyState", () => {
  it("includes the action within the panel after the message", () => {
    const html = renderToStaticMarkup(
      <EmptyState action={<Link href="/seasons">{t.core.nav.seasons}</Link>}>
        {t.core.dashboard.noActiveSeason}
      </EmptyState>,
    );
    expect(html).toContain(t.core.dashboard.noActiveSeason);
    expect(html).toContain('href="/seasons"');
    expect(html.indexOf("</p>")).toBeLessThan(html.indexOf("<a "));
  });
});
