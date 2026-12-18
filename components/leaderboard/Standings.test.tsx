// @vitest-environment jsdom
import { cleanup, render, screen, within } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import type { ComponentProps } from "react";

import { I18nProvider } from "@/lib/i18n/client";
import { getDictionary } from "@/lib/i18n/dictionaries";
import { Standings } from "./Standings";

type Props = ComponentProps<typeof Standings>;
type Runner = Props["rows"][number];

const t = getDictionary("ru");
const labels = t.leaderboard;
function runner(username: string, position: number, status: Runner["status"] = "active"): Runner {
  return {
    id: `sp-${username}`, playerId: `user-${username}`, username, displayName: "Rival",
    avatarUrl: null, lastSeenAt: null, position, balancePoints: 1, streakPass: 3, streakDrop: 0, status,
  };
}

function standings(rows: Props["rows"], options: Partial<Props> = {}) {
  render(
    <I18nProvider locale="ru" t={t}>
      <Standings t={t} locale="ru" seasonSlug="old-run" boardSize={40} effects={new Map()}
        viewerId="user-ada" closed={false} rows={rows} linear {...options} />
    </I18nProvider>,
  );
}

afterEach(cleanup);

describe("Standings", () => {
  it("shows each active effect in the viewer's language only on its holder's row", () => {
    standings([runner("lee", 30), runner("ada", 16)], {
      effects: new Map([["sp-ada", [{
        effectKey: "shield", polarity: "positive", name: { en: "Shield", ru: "Щит", uk: "Щит" },
      }]]]),
    });
    expect(screen.getByText("Щит").closest("li")?.id).toBe("my-place");
    expect(screen.queryByText("Shield")).toBeNull();
  });

  it("uses the account ID for You and shows the gap to the adjacent runners in ranking order", () => {
    standings([runner("lee", 30), runner("bob", 21), runner("ada", 16), runner("kim", 15), runner("ed", 14)]);
    const personal = screen.getByText(labels.myPlace).closest("a")!;
    expect(personal.getAttribute("href")).toBe("#my-place");
    expect(personal.textContent).toContain("№3 из 5");
    expect(screen.getByText("Впереди вас · 5 кл.").closest("a")?.hash).toBe("#place-2");
    expect(screen.getByText("Позади вас · 1 кл.").closest("a")?.hash).toBe("#place-4");
    const table = within(screen.getByRole("list", { name: labels.pageTitle }));
    const rows = table.getAllByRole("listitem");
    expect(rows).toHaveLength(5);
    expect(rows[2].id).toBe("my-place");
    expect(table.getByText(labels.you).closest("a")?.pathname).toBe("/players/ada");
    expect(table.getByText(labels.stats.leader).closest("a")?.pathname).toBe("/players/lee");
    expect(screen.queryByText(labels.champion)).toBeNull();
    expect(within(rows[2]).getByRole("progressbar").getAttribute("aria-valuenow")).toBe("41");
    expect(within(rows[2]).getByRole("link", { name: "Показать клетку №16 на карте" }).getAttribute("href"))
      .toBe("/seasons/old-run/board?cell=16#adventure-map");
  });

  it("keeps the first finisher first, omits misleading gaps, and opens that season's memories", () => {
    standings([
      runner("ada", 39, "finished"),
      { ...runner("bob", 39, "finished"), balancePoints: 20 },
      runner("kim", 30),
    ], { closed: true });
    expect(screen.getByText(labels.champion).closest("a")?.getAttribute("href"))
      .toBe("/players/ada?run=old-run#season-memory");
    expect(screen.queryByText(labels.stats.leader)).toBeNull();
    expect(screen.queryByText(labels.sameCell)).toBeNull();
    expect(screen.getByText("Клетка №39").closest("a")?.hash).toBe("#place-2");
  });

  it("reports a shared cell, excludes withdrawals from comparisons, and avoids false routes", () => {
    standings([runner("bob", 2), runner("ada", 2), runner("kim", 39, "withdrawn")]);
    expect(screen.getByText(labels.sameCell).closest("a")?.hash).toBe("#place-1");
    expect(screen.queryByText(/Впереди вас|Позади вас/)).toBeNull();
    cleanup();
    standings([runner("bob", 18), runner("ada", 2)], { linear: false });
    expect(screen.queryByRole("progressbar")).toBeNull();
    expect(screen.getByText("Клетка №18").closest("a")?.hash).toBe("#place-1");
  });

  it("does not claim a rank or winner for a withdrawn runner or a spectator", () => {
    standings([runner("ada", 39, "withdrawn")]);
    expect(screen.getByText(labels.you)).toBeTruthy();
    expect(screen.queryByText(labels.myPlace)).toBeNull();
    expect(screen.queryByText(labels.champion)).toBeNull();
    expect(screen.queryByText(labels.stats.leader)).toBeNull();
    cleanup();
    standings([runner("lee", 14)]);
    expect(screen.queryByText(labels.you)).toBeNull();
    expect(screen.queryByText(labels.myPlace)).toBeNull();
  });
});
