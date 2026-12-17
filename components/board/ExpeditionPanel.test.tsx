// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { I18nProvider } from "@/lib/i18n/client";
import { LOCALES, type Locale } from "@/lib/i18n/config";
import { getDictionary } from "@/lib/i18n/dictionaries";
import { format } from "@/lib/i18n/format";
import type { ExpeditionSite } from "@/lib/modules/game/service/expedition";
import { ExpeditionPanel } from "./ExpeditionPanel";

const join = vi.hoisted(() => vi.fn());
vi.mock("@/lib/modules/iee/actions/expedition", () => ({ joinExpeditionAction: join }));

const bridge: ExpeditionSite = { kind: "bridge", position: 7, state: "open", contributors: 1, target: 3 };
const observatory: ExpeditionSite = { kind: "observatory", position: 15, state: "hidden", contributors: 0, target: 3 };
const offer = {
  title: "Star map", descriptionMd: "Find your way after dark.", token: "a".repeat(64),
  defaultDeadlineHours: 24, requiresProof: true, reward: { itemKey: "genre_pick" },
};
const t = getDictionary("en");
const text = t.board.expedition;
const accept = format(t.iee.milestone.acceptTitle, { title: offer.title });
const details = format(text.details, { title: offer.title });

function show(sites?: ExpeditionSite[], hq = false, locale: Locale = "en") {
  return render(<I18nProvider locale={locale} t={getDictionary(locale)}>
    <ExpeditionPanel sites={sites} hq={hq} itemNames={{ genre_pick: "Genre Pick" }} effectNames={{ ward: "Ward" }} earnsStop />
  </I18nProvider>);
}

beforeEach(() => {
  join.mockReset().mockResolvedValue({ ok: "assigned" });
});
afterEach(cleanup);

describe("expedition events", () => {
  it("leaves the page unchanged without sites", () => {
    expect(show().container.childElementCount).toBe(0);
    expect(show([], true).container.childElementCount).toBe(0);
  });

  it.each(LOCALES)("shows discovery conditions and shared progress without personal controls in %s", (locale) => {
    const copy = getDictionary(locale).board.expedition;
    show([bridge, observatory], false, locale);
    expect(screen.getByRole("region", { name: copy.heading })).toBeTruthy();
    const waiting = within(screen.getByRole("article", { name: copy.observatory.name }));
    expect(waiting.getByText(format(copy.discover, { position: 15 }))).toBeTruthy();
    expect(waiting.queryByRole("progressbar")).toBeNull();
    const active = screen.getByRole("article", { name: copy.bridge.name });
    expect(active.id).toBe("expedition-bridge");
    const bar = within(active).getByRole("progressbar");
    expect(bar.getAttribute("aria-valuetext")).toBe(format(copy.progress, { count: 1, target: 3 }));
    expect(screen.queryByRole("link")).toBeNull();
    expect(screen.queryByRole("button")).toBeNull();
  });

  it("takes a board visitor to the matching HQ card without rendering private offer details", () => {
    const { container } = show([{ ...observatory, state: "open", canJoin: true, offer }]);
    expect(screen.getByRole("link", { name: text.view }).getAttribute("href")).toBe("/dashboard#expedition-observatory");
    expect(screen.getByText(text.observatory.open)).toBeTruthy();
    expect(container.textContent).not.toContain(offer.title);
    expect(container.querySelector("form")).toBeNull();
  });

  it("keeps the offer closed until requested and sends only the token after showing terms", async () => {
    show([{ ...bridge, canJoin: true, offer }], true);
    const summary = screen.getByText(details);
    expect(summary.closest("details")?.open).toBe(false);
    fireEvent.click(summary);
    expect(summary.closest("details")?.open).toBe(true);
    expect(join).not.toHaveBeenCalled();
    expect(screen.getByText(offer.descriptionMd)).toBeTruthy();
    expect(screen.getByText("Proof required · 24 h from acceptance")).toBeTruthy();
    expect(screen.getByText("Reward · Genre Pick · +1 stop")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: accept }));
    const message = await screen.findByRole("status");
    expect(within(message).getByRole("link").getAttribute("href")).toBe("#challenge-bridge");
    expect(join).toHaveBeenCalledOnce();
    expect(Array.from(join.mock.calls[0][1].entries())).toEqual([["token", offer.token]]);
    expect(screen.queryByRole("button", { name: accept })).toBeNull();
  });

  it("keeps completed events open to late contributors and reports stale offers in the card", async () => {
    join.mockResolvedValueOnce({ error: "This offer changed" });
    show([{
      ...observatory, state: "completed", contributors: 5, canJoin: true,
      offer: { ...offer, requiresProof: false, defaultDeadlineHours: null, reward: { effectKey: "ward" } },
    }], true);
    expect(screen.getByText(text.observatory.completed)).toBeTruthy();
    expect(screen.getByText(text.late)).toBeTruthy();
    const bar = screen.getByRole("progressbar");
    expect(bar.getAttribute("aria-valuenow")).toBe("3");
    expect(bar.getAttribute("aria-valuetext")).toBe(format(text.progress, { count: 5, target: 3 }));
    fireEvent.click(screen.getByText(details));
    expect(screen.getByText("Proof optional · no deadline")).toBeTruthy();
    expect(screen.getByText("Reward · Ward · +1 stop")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: accept }));
    expect((await screen.findByRole("alert")).textContent).toBe("This offer changed");
    expect(screen.getByRole("button", { name: accept })).toBeTruthy();
  });

  it("distinguishes a retired offer from an available task after completion", () => {
    show([{ ...bridge, state: "completed", contributors: 3, unavailable: true }], true);
    expect(screen.getByText(text.unavailable)).toBeTruthy();
    expect(screen.queryByText(text.late)).toBeNull();
    expect(screen.queryByRole("button")).toBeNull();
  });

  it("shows a contribution and a separate pending task instead of allowing double acceptance", () => {
    show([
      { ...bridge, state: "completed", contributors: 3, myStatus: "approved" },
      { ...observatory, state: "open", myStatus: "submitted" },
    ], true);
    expect(screen.getByText(text.bridge.completed)).toBeTruthy();
    const pending = format(text.mine, { status: t.iee.events.status.submitted });
    expect(screen.getByRole("link", { name: text.contributed }).getAttribute("href")).toBe("#challenge-bridge");
    expect(screen.getByRole("link", { name: pending }).getAttribute("href")).toBe("#challenge-observatory");
    expect(screen.queryByText(text.late)).toBeNull();
    expect(screen.queryByRole("button")).toBeNull();
  });

  it("takes a runner needing changes from the board to their existing submission", () => {
    show([{ ...bridge, myStatus: "revision" }]);
    const label = format(text.mine, { status: t.iee.events.status.revision });
    expect(screen.getByRole("link", { name: label }).getAttribute("href")).toBe("/dashboard#challenge-bridge");
  });
});
