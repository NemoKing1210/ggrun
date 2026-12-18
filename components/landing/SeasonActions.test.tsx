// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

import { I18nProvider } from "@/lib/i18n/client";
import { getDictionary } from "@/lib/i18n/dictionaries";
import { SeasonActions, type SeasonViewer } from "./SeasonActions";

const t = getDictionary("ru");
const l = t.landing;
const show = (viewer: SeasonViewer) => render(
  <I18nProvider locale="ru" t={t}>
    <SeasonActions viewer={viewer} slug="run-1" t={t} />
  </I18nProvider>,
);
const href = (name: string) => screen.getByRole("link", { name }).getAttribute("href");

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe("Season actions", () => {
  it("explains signup to guests and keeps the board open to spectators", () => {
    show({ kind: "guest", registrationOpen: true });
    expect(href(t.core.auth.heroTitleRegister)).toBe("/register");
    expect(href(t.seasons.overview.viewRules)).toBe("/rules");
    expect(href(l.toBoard)).toBe("/board");
  });

  it("does not point invite-only guests to closed registration", () => {
    show({ kind: "guest", registrationOpen: false });
    expect(screen.getByText(l.inviteOnly)).toBeTruthy();
    expect(href(t.core.auth.signIn)).toBe("/login");
    expect(screen.queryByRole("link", { name: t.core.auth.heroTitleRegister })).toBeNull();
  });

  it("lets a signed-in spectator copy the exact handle for the organizer", async () => {
    const writeText = vi.fn().mockResolvedValue(undefined);
    vi.stubGlobal("navigator", { clipboard: { writeText } });
    show({ kind: "spectator", username: "test_42" });
    expect(screen.getByText("@test_42")).toBeTruthy();
    expect(href(t.seasons.overview.viewRules)).toBe("/seasons/run-1/rules");
    expect(href(t.seasons.overview.viewBoard)).toBe("/seasons/run-1/board");
    fireEvent.click(screen.getByRole("button", { name: l.join.copy }));
    expect(await screen.findByText(l.join.copied)).toBeTruthy();
    expect(writeText).toHaveBeenCalledWith("@test_42");
  });

  it("explains manual copying when clipboard access fails", async () => {
    vi.stubGlobal("navigator", { clipboard: { writeText: vi.fn().mockRejectedValue(new Error("blocked")) } });
    show({ kind: "spectator", username: "new_player" });
    fireEvent.click(screen.getByRole("button", { name: l.join.copy }));
    expect(await screen.findByText(l.join.manual)).toBeTruthy();
    expect(screen.getByText("@new_player")).toBeTruthy();
  });

  it.each([
    ["ready", l.toHq],
    ["decision", l.decide],
    ["review", l.checkStatus],
    ["replacement", l.reviewSwap],
  ] as const)("leads %s players to HQ", (kind, label) => {
    show({ kind });
    expect(href(label)).toBe("/dashboard");
  });

  it("names the game a returning player can resume", () => {
    show({ kind: "game", title: "Test Run" });
    expect(screen.getByText(/Test Run/)).toBeTruthy();
    expect(href(l.resume)).toBe("/dashboard");
  });

  it("links a finisher to their season memory", () => {
    show({ kind: "finished", username: "tester" });
    expect(href(t.core.dashboard.seasonMemory)).toBe("/players/tester?run=run-1#season-memory");
  });

  it("shows standings to a participant who left the run", () => {
    show({ kind: "inactive" });
    expect(href(t.seasons.overview.viewLeaderboard)).toBe("/leaderboard");
    expect(screen.queryByRole("link", { name: l.toHq })).toBeNull();
  });
});
