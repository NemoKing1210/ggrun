// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";

import { NO_ART } from "@/lib/engine/types";
import { I18nProvider } from "@/lib/i18n/client";
import { getDictionary } from "@/lib/i18n/dictionaries";
import { RuleCatalog } from "./RuleCatalog";

const t = getDictionary("ru");

afterEach(cleanup);

describe("Rule catalog search", () => {
  it("matches the localized name and description, handles missing matches and resets", () => {
    render(
      <I18nProvider locale="ru" t={t}>
        <RuleCatalog rows={[
          { key: "push", name: "Порыв ветра", description: "Шаг вперёд", glyph: null, art: NO_ART, kind: "effect", polarity: "positive", rarity: "common" },
          { key: "pull", name: "Якорь", description: "Шаг назад", glyph: null, art: NO_ART, kind: "item", polarity: "negative", rarity: "rare" },
        ]} />
      </I18nProvider>,
    );
    const input = screen.getByRole("searchbox", { name: t.rules.search });
    fireEvent.change(input, { target: { value: " ВЕТРА   вперед " } });
    expect(screen.getByText("Порыв ветра")).toBeTruthy();
    expect(screen.queryByText("Якорь")).toBeNull();
    fireEvent.change(input, { target: { value: "назад" } });
    expect(screen.getByText("Якорь")).toBeTruthy();
    expect(screen.queryByText("Порыв ветра")).toBeNull();
    fireEvent.change(input, { target: { value: "xyz" } });
    expect(screen.getByRole("status").textContent).toBe(t.rules.noMatches);
    fireEvent.click(screen.getByRole("button", { name: t.rules.clear }));
    expect(screen.getAllByRole("listitem")).toHaveLength(2);
  });
});
