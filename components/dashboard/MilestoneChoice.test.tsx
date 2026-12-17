// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { I18nProvider } from "@/lib/i18n/client";
import { getDictionary } from "@/lib/i18n/dictionaries";
import { format } from "@/lib/i18n/format";
import type { MilestoneOffer } from "@/lib/modules/game/service/milestone-offers";
import { MilestoneChoice } from "./MilestoneChoice";

const choose = vi.hoisted(() => vi.fn());
vi.mock("@/lib/modules/iee/actions/milestones", () => ({ chooseMilestoneAction: choose }));

const t = getDictionary("en");
const m = t.iee.milestone;
const options: MilestoneOffer["options"] = [
  { key: "view", title: "View", descriptionMd: "Find a view.", reward: { itemKey: "genre_pick" },
    requiresProof: true, defaultDeadlineHours: 48 },
  { key: "tip", title: "Tip", descriptionMd: "Share a tip.", reward: { points: 2, effectKey: "ward" },
    requiresProof: false, defaultDeadlineHours: null },
];

function show(choices = options, earnsStop = false, chapter?: MilestoneOffer["chapter"]) {
  return render(<I18nProvider t={t} locale="en">
    <MilestoneChoice earnsStop={earnsStop} offer={{ id: "p6", position: 6, options: choices, chapter }}
      itemNames={{ genre_pick: "Genre Pick" }} effectNames={{ ward: "Ward" }} />
  </I18nProvider>);
}

beforeEach(() => {
  choose.mockReset().mockResolvedValue({ ok: "assigned" });
});
afterEach(cleanup);

describe("MilestoneChoice", () => {
  const chapter = { theme: "fantasy", slot: 1, position: 6, track: "mastery" } as const;
  const featured = format(t.board.milestones.featured, { track: t.iee.challengeTracks.mastery });

  it("shows a local challenge at its landmark and leaves the other option selectable", async () => {
    show([{ ...options[0], track: "mastery" }, { ...options[1], track: "community" }], false, chapter);
    expect(screen.getByText(t.board.adventure.landscapes.forge)).toBeTruthy();
    expect(screen.getByText(t.board.milestones.stampRule)).toBeTruthy();
    expect(screen.getByText(t.board.milestones.scenes.forge)).toBeTruthy();
    expect(screen.getByAltText("").getAttribute("src")).toBe("/adventure/forge.webp");
    expect(screen.getByText(featured)).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Accept Tip" }));
    await waitFor(() => expect(choose).toHaveBeenCalledOnce());
    expect(Object.fromEntries(choose.mock.calls[0]![1])).toEqual({ milestoneId: "p6", eventKey: "tip" });
  });

  it("retains the landmark without promising the local category for a fallback or empty offer", () => {
    const view = show([{ ...options[0], track: "discovery" }], false, chapter);
    expect(screen.getByText(t.board.milestones.scenes.forge)).toBeTruthy();
    expect(screen.queryByText(featured)).toBeNull();
    expect(screen.getByRole("button", { name: "Accept View" })).toBeTruthy();
    view.unmount();
    show([], false, chapter);
    expect(screen.queryByText(t.board.milestones.stampRule)).toBeNull();
    expect(screen.getByText(m.empty)).toBeTruthy();
    expect(screen.getByText(t.board.milestones.scenes.forge)).toBeTruthy();
    expect(screen.queryByText(featured)).toBeNull();
  });

  it("shows assigned categories without turning them into client-submitted decisions", async () => {
    show([{ ...options[0], track: "discovery" }, { ...options[1], track: "community" }]);
    expect(screen.getByText(t.iee.challengeTracks.discovery).closest("form")?.textContent).toContain("View");
    expect(screen.getByText(t.iee.challengeTracks.community).closest("form")?.textContent).toContain("Tip");
    fireEvent.click(screen.getByRole("button", { name: "Accept Tip" }));
    await waitFor(() => expect(choose).toHaveBeenCalledOnce());
    expect(Object.fromEntries(choose.mock.calls[0]![1])).toEqual({ milestoneId: "p6", eventKey: "tip" });
  });

  it("keeps an unclassified alternative free of category badges", () => {
    show([{ ...options[0], track: "mastery" }, options[1]]);
    expect(screen.getByText(t.iee.challengeTracks.mastery).closest("form")?.textContent).toContain("View");
    expect(screen.queryByText(t.iee.challengeTracks.discovery)).toBeNull();
    expect(screen.queryByText(t.iee.challengeTracks.community)).toBeNull();
  });

  it("shows the season reward alongside each template reward before acceptance", () => {
    show(options, true);
    expect(screen.getByText(/Genre Pick · \+1 stop/)).toBeTruthy();
    expect(screen.getByText(/Ward · \+1 stop/)).toBeTruthy();
  });

  it("shows terms before the player chooses and submits only the selected key", async () => {
    show();
    expect(screen.getByText(/Proof required · 48 h/)).toBeTruthy();
    expect(screen.getByText(/Proof optional · no deadline/)).toBeTruthy();
    expect(screen.getByText(/Genre Pick/)).toBeTruthy();
    expect(screen.getByText(/\+2 pts · Ward/)).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Accept Tip" }));
    await waitFor(() => expect(choose).toHaveBeenCalledOnce());
    expect(Object.fromEntries(choose.mock.calls[0]![1])).toEqual({ milestoneId: "p6", eventKey: "tip" });
    expect((await screen.findByRole("status")).textContent).toContain(m.accepted);
  });

  it("allows an empty offer to be skipped only with explicit confirmation", async () => {
    choose.mockResolvedValue({ ok: "skipped" });
    show([]);
    expect(screen.getByText(m.empty)).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: m.skip }));
    expect(choose).not.toHaveBeenCalled();
    fireEvent.click(await screen.findByRole("button", { name: t.core.common.confirm }));
    await waitFor(() => expect(choose).toHaveBeenCalledOnce());
    expect(Object.fromEntries(choose.mock.calls[0]![1])).toEqual({ milestoneId: "p6", skip: "1" });
    expect(await screen.findByText(m.skipped)).toBeTruthy();
  });

  it("keeps a single option visible if the server refuses a stale choice", async () => {
    choose.mockResolvedValue({ error: "Already assigned" });
    show(options.slice(0, 1));
    fireEvent.click(screen.getByRole("button", { name: "Accept View" }));
    expect((await screen.findByRole("alert")).textContent).toContain("Already assigned");
    expect(screen.queryByRole("button", { name: "Accept Tip" })).toBeNull();
  });
});
