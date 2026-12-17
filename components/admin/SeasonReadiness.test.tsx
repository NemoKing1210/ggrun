import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";

import { getDictionary } from "@/lib/i18n/dictionaries";
import { format } from "@/lib/i18n/format";
import { SeasonReadiness } from "./SeasonReadiness";

describe("SeasonReadiness", () => {
  const copy = getDictionary("en").admin.overview.readiness;
  it("adds no panel to a ready season", () => {
    expect(renderToStaticMarkup(<SeasonReadiness warnings={[]} seasonId="s" copy={copy} />)).toBe("");
  });

  it.each(["en", "ru", "uk"] as const)("shows actual jumps and links to the relevant editors in %s", (locale) => {
    const labels = getDictionary(locale).admin.overview.readiness;
    const html = renderToStaticMarkup(<SeasonReadiness warnings={[
      { code: "singleTemplate" },
      { code: "unavailableEvents", keys: ["photo", "video"] },
      { code: "longPortals", maxPass: 6, portals: [{ from: 4, to: 36 }] },
    ]} seasonId="s" copy={labels} />);
    expect(html).toContain(labels.singleTemplate);
    expect(html).toContain("photo, video");
    expect(html).toContain(format(labels.longPortals, { max: 6, portals: "4 → 36" }));
    expect(html).toContain('href="/admin/seasons/s?stage=iee"');
    expect(html).toContain('href="/admin/seasons/s/board"');
  });

  it("only links to challenge settings for an empty pool", () => {
    const html = renderToStaticMarkup(<SeasonReadiness warnings={[{ code: "noActiveEvents" }]} seasonId="s" copy={copy} />);
    expect(html).toContain(copy.noActiveEvents);
    expect(html).not.toContain("/board");
  });
});
