import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";

import { LOCALES, type Locale } from "@/lib/i18n/config";
import { getDictionary } from "@/lib/i18n/dictionaries";
import { format } from "@/lib/i18n/format";
import type { SeasonMoments as Moments } from "@/lib/modules/player/service/season-moments";
import { SeasonMoments } from "./SeasonMoments";

function render(locale: Locale, moments: Moments, mode: "active" | "inactive" = "active") {
  const labels = getDictionary(locale).profile.memory;
  return renderToStaticMarkup(<SeasonMoments moments={moments} labels={labels} slug="day one" mode={mode} />);
}

describe("SeasonMoments", () => {
  it.each(LOCALES)("links the best landing and shows all earned titles once in %s", (locale) => {
    const labels = getDictionary(locale).profile.memory;
    const html = render(locale, {
      count: 1, afterDrop: true, highlights: [
        { title: "Lander", coverUrl: "/lander.webp", first: true, comeback: true, advance: { from: 6, to: 15 } },
      ],
    });
    expect(html.match(/Lander/g)).toHaveLength(1);
    expect(html).toContain(labels.moments.first);
    expect(html).toContain(labels.moments.comeback);
    expect(html).toContain(format(labels.moments.advance, { distance: 9 }));
    expect(html).toContain(format(labels.move, { from: 6, to: 15 }));
    expect(html).toContain('href="/seasons/day%20one/board?cell=15#adventure-map"');
    expect(html).not.toContain(labels.moments.returnHint);
  });

  it.each([[0, 1], [1, 3], [2, 3], [3, 5], [4, 5]])("keeps the next pass goal within reach at %i", (count, target) => {
    const labels = getDictionary("en").profile.memory.moments;
    const html = render("en", { count, afterDrop: false, highlights: [] });
    expect(html).toContain(format(labels.goal, { count, target }));
    expect(html).not.toContain(labels.returnHint);
    expect(html).not.toContain(labels.comeback);
  });

  it("keeps the total after the last target, and offers a way back only after a drop", () => {
    const labels = getDictionary("en").profile.memory;
    const data = {
      count: 7, afterDrop: true, highlights: [{ title: null, coverUrl: null, first: true, comeback: false }],
    };
    const html = render("en", data);
    expect(html).toContain(format(labels.moments.total, { count: 7 }));
    expect(html).toContain(labels.removed);
    expect(html).toContain(labels.moments.returnHint);
    expect(html).not.toContain("adventure-map");
    expect(render("en", data, "inactive")).not.toContain(labels.moments.returnHint);
    expect(render("en", { count: 0, afterDrop: true, highlights: [] }, "inactive")).toBe("");
  });
});
