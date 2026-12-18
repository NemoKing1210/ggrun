// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { I18nProvider } from "@/lib/i18n/client";
import { getDictionary } from "@/lib/i18n/dictionaries";
import { format } from "@/lib/i18n/format";
import { TurnFeedbackContext } from "./turn-feedback";

import RollCard, {
  type GameSummary,
  type OpenRollView,
  type PendingCompletionView,
  type PendingRerollView,
} from "./RollCard";

const t = getDictionary("en");
const d = t.core.dashboard;

const actions = vi.hoisted(() => ({
  roll: vi.fn(),
  resolve: vi.fn(),
  accept: vi.fn(),
  refresh: vi.fn(),
}));

vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh: actions.refresh }) }));
vi.mock("@/lib/modules/game/actions/difficulty-challenge", () => ({ acceptDifficultyChallengeAction: actions.accept }));
vi.mock("@/lib/modules/player/actions/game", () => ({
  rollAction: actions.roll,
  resolveAction: actions.resolve,
}));

vi.mock("@/components/ui/toast", () => ({
  useActionToast: () => undefined,
}));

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

const openRoll = (over: Partial<OpenRollView> = {}): OpenRollView => ({
  id: "r1",
  game: game(),
  rolledAt: new Date().toISOString(),
  ...over,
});

function card(over: {
  bypass?: Parameters<typeof RollCard>[0]["bypass"];
  fork?: Parameters<typeof RollCard>[0]["fork"];
  tacticalStops?: Parameters<typeof RollCard>[0]["tacticalStops"];
  openRoll?: OpenRollView | null;
  pendingReroll?: PendingRerollView | null;
  pendingCompletion?: PendingCompletionView | null;
  reportRules?: Parameters<typeof RollCard>[0]["reportRules"];
  rejectedCompletion?: Parameters<typeof RollCard>[0]["rejectedCompletion"];
  completionGuideHref?: string;
  rerollBudget?: Parameters<typeof RollCard>[0]["rerollBudget"];
  rerollAvailability?: Parameters<typeof RollCard>[0]["rerollAvailability"];
  rerollNeedsApproval?: boolean;
  rerollApproved?: Parameters<typeof RollCard>[0]["rerollApproved"];
  technicalReplacements?: boolean;
  lastDice?: number[] | null;
  catalogGames?: Array<{ title: string; coverUrl: string | null; platform: string | null }>;
  reacting?: boolean;
  choosing?: boolean;
  openingChallenge?: boolean;
  difficultyChallenge?: "available" | "accepted";
  opener?: Parameters<typeof RollCard>[0]["opener"];
  peers?: Parameters<typeof RollCard>[0]["peers"];
  conditions?: Parameters<typeof RollCard>[0]["conditions"];
} = {}) {
  return (
    <I18nProvider locale="en" t={t}>
      <RollCard
        seasonPlayerId="sp1"
        tacticalStops={over.tacticalStops}
        bypass={over.bypass}
        fork={over.fork}
        openRoll={over.openRoll ?? null}
        pendingReroll={over.pendingReroll ?? null}
        pendingCompletion={over.pendingCompletion ?? null}
        reportRules={over.reportRules}
        rejectedCompletion={over.rejectedCompletion}
        completionGuideHref={over.completionGuideHref}
        rerollBudget={over.rerollBudget}
        rerollAvailability={over.rerollAvailability ?? "allowed"}
        rerollNeedsApproval={over.rerollNeedsApproval ?? false}
        rerollApproved={over.rerollApproved ?? false}
        technicalReplacements={over.technicalReplacements}
        lastDice={over.lastDice ?? null}
        catalogGames={over.catalogGames ?? []}
        {...(over.reacting !== undefined ? { reacting: over.reacting } : {})}
        {...(over.choosing !== undefined ? { choosing: over.choosing } : {})}
        openingChallenge={over.openingChallenge}
        difficultyChallenge={over.difficultyChallenge}
        opener={over.opener}
        peers={over.peers}
        {...(over.conditions !== undefined ? { conditions: over.conditions } : {})}
      />
    </I18nProvider>
  );
}

function renderCard(over: Parameters<typeof card>[0] = {}) {
  return render(card(over));
}

const formOf = (el: HTMLElement) => el.closest("form") as HTMLFormElement;

beforeEach(() => {
  actions.roll.mockReset();
  actions.resolve.mockReset();
  actions.accept.mockReset().mockResolvedValue({ ok: true });
  actions.refresh.mockReset();
  actions.roll.mockResolvedValue({});
  actions.resolve.mockResolvedValue({});
  vi.stubGlobal("matchMedia", (query: string) => ({
    matches: false,
    media: query,
    onchange: null,
    addListener: () => undefined,
    removeListener: () => undefined,
    addEventListener: () => undefined,
    removeEventListener: () => undefined,
    dispatchEvent: () => false,
  }));
  vi.stubGlobal(
    "ResizeObserver",
    class {
      observe() {}
      unobserve() {}
      disconnect() {}
    },
  );
});

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe("RollCard maximum difficulty", () => {
  const c = d.difficultyChallenge;
  const offer = { openRoll: openRoll(), difficultyChallenge: "available" } as const;
  const committed = { openRoll: openRoll(), difficultyChallenge: "accepted" } as const;
  const button = (name: string) => screen.getByRole("button", { name }) as HTMLButtonElement;

  it("only offers a choice on an open game before a report, approval or reaction", () => {
    const view = renderCard({ openRoll: openRoll() });
    expect(screen.queryByText(c.offer)).toBeNull();
    const request = { id: "p", reason: "Request", requestedAt: new Date().toISOString() };
    for (const over of [
      { openRoll: null }, { openRoll: openRoll({ game: null }) }, { reacting: true }, { choosing: true },
      { pendingCompletion: { ...request, rating: 7, outcome: "passed" as const } },
      { pendingReroll: request }, { rerollApproved: true }, { rerollApproved: "technical" as const },
    ]) {
      view.rerender(card({ ...offer, ...over }));
      expect(screen.queryByRole("button", { name: c.review })).toBeNull();
    }
    expect(actions.accept).not.toHaveBeenCalled();
  });

  it("discloses both stakes and the reroll lock, leaving the ordinary game untouched on cancel", () => {
    renderCard(offer);
    const choices = within(screen.getByRole("region", { name: c.offer }));
    expect(choices.getByText(format(c.pass, { steps: 3 }))).toBeTruthy();
    expect(choices.getByText(format(c.drop, { steps: 3 }))).toBeTruthy();
    fireEvent.click(button(c.review));
    const dialog = within(screen.getByRole("dialog", { name: c.title }));
    for (const text of [c.timing, c.rule, c.extra, c.lock, "Doom"]) expect(dialog.getByText(text)).toBeTruthy();
    expect(dialog.queryByText(c.technical)).toBeNull();
    fireEvent.click(dialog.getByRole("button", { name: d.cancel }));
    expect(button(d.rerollButton).disabled).toBe(false);
    expect(actions.accept).not.toHaveBeenCalled();
  });

  it("commits only this roll, blocks ordinary rerolls immediately and retains technical requests", async () => {
    const view = renderCard({ ...offer, technicalReplacements: true });
    fireEvent.click(button(c.review));
    expect(screen.getByText(c.technical, { exact: false })).toBeTruthy();
    await act(async () => { fireEvent.click(button(c.accept)); });
    expect(actions.accept).toHaveBeenCalledExactlyOnceWith("r1");
    expect(actions.refresh).toHaveBeenCalledOnce();
    expect(button(d.rerollButton).disabled).toBe(true);
    expect(button(d.rerollButton).title).toBe(c.lock);
    expect(button(d.technical.label).disabled).toBe(false);
    expect(screen.getByText(c.accepted)).toBeTruthy();
    view.rerender(card({ ...offer, openRoll: openRoll({ id: "r2" }) }));
    expect(button(d.rerollButton).disabled).toBe(false);
    expect(screen.queryByText(c.accepted)).toBeNull();
    expect(button(c.review).disabled).toBe(false);
  });

  it("can retry a refusal or a failed request without claiming that the challenge is active", async () => {
    actions.accept.mockResolvedValueOnce({ error: "Refused" }).mockRejectedValueOnce(new Error("Offline"));
    renderCard(offer);
    fireEvent.click(button(c.review));
    for (const message of ["Refused", c.error]) {
      await act(async () => { fireEvent.click(button(c.accept)); });
      expect(screen.getByRole("alert").textContent).toBe(message);
      expect(screen.queryByText(c.accepted)).toBeNull();
      expect(actions.refresh).not.toHaveBeenCalled();
    }
  });

  it("requires a fresh attestation for a pass and submits it only on explicit consent", async () => {
    renderCard(committed);
    fireEvent.click(button(d.passedButton));
    const dialog = within(screen.getByRole("dialog"));
    expect(dialog.getByText(c.evidence)).toBeTruthy();
    expect(dialog.getByText(c.rule)).toBeTruthy();
    const attest = () => fireEvent.click(screen.getByRole("switch", { name: c.attest }));
    const report = () => formOf(button(d.report.passNow));
    expect(button(d.report.passNow).disabled).toBe(true);
    expect(new FormData(report()).has("difficultyConfirmed")).toBe(false);
    fireEvent.submit(report());
    expect(actions.resolve).not.toHaveBeenCalled();
    attest();
    expect(button(d.report.passNow).disabled).toBe(false);
    fireEvent.click(button(d.cancel));
    fireEvent.click(button(d.passedButton));
    expect(button(d.report.passNow).disabled).toBe(true);
    attest();
    await act(async () => { fireEvent.click(button(d.report.passNow)); });
    const data = actions.resolve.mock.calls[0][1] as FormData;
    expect(data.get("outcome")).toBe("passed");
    expect(data.getAll("difficultyConfirmed")).toEqual(["1"]);
  });

  it("shows the extra penalty on drop and allows a technical replacement after approval", () => {
    renderCard({ ...committed, technicalReplacements: true, rerollApproved: "technical" });
    expect(button(d.technical.replace).disabled).toBe(false);
    fireEvent.click(button(d.dropButton));
    const dialog = within(screen.getByRole("dialog"));
    expect(dialog.getByText(format(c.drop, { steps: 3 }))).toBeTruthy();
    expect(dialog.queryByRole("switch", { name: c.attest })).toBeNull();
    expect(new FormData(formOf(dialog.getByRole("button", { name: d.report.dropNow }))).has("difficultyConfirmed")).toBe(false);
  });
});

describe("RollCard technical replacements", () => {
  const tech = d.technical;
  const options = { technicalReplacements: true, openRoll: openRoll() };

  it("only offers a request when enabled and no other approval or decision is active", () => {
    const view = renderCard({ openRoll: openRoll() });
    const request = () => screen.queryByRole("button", { name: tech.label });
    expect(request()).toBeNull();
    view.rerender(card({ ...options, rerollApproved: true }));
    expect(request()).toBeNull();
    view.rerender(card({ ...options, reacting: true }));
    expect(request()).toBeNull();
    view.rerender(card({ technicalReplacements: true }));
    expect(request()).toBeNull();
  });

  it.each(["disabled", "spent", "allowed"] as const)(
    "queues a private reason without spinning the carousel when ordinary rerolls are %s",
    async (rerollAvailability) => {
      renderCard({ ...options, rerollAvailability, rerollNeedsApproval: false });
      fireEvent.click(screen.getByRole("button", { name: tech.label }));
      const dialog = within(screen.getByRole("dialog"));
      expect(dialog.getByText(tech.privacy)).toBeTruthy();
      expect(dialog.getByText(tech.cost)).toBeTruthy();
      expect(dialog.queryByText(d.publicNote)).toBeNull();
      const reason = dialog.getByLabelText(tech.reason) as HTMLTextAreaElement;
      const submit = dialog.getByRole("button", { name: tech.request }) as HTMLButtonElement;
      expect(reason.required).toBe(true);
      expect(reason.minLength).toBe(5);
      fireEvent.change(reason, { target: { value: "  abc  " } });
      expect(submit.disabled).toBe(true);
      fireEvent.change(reason, { target: { value: "Server offline" } });
      await act(async () => { fireEvent.click(submit); });
      const formData = actions.resolve.mock.calls[0]![1] as FormData;
      expect(Object.fromEntries(formData)).toEqual({
        seasonPlayerId: "sp1", rollId: "r1", outcome: "rerolled", reason: "Server offline", technical: "1",
      });
      expect(screen.queryByText(d.rolling)).toBeNull();
      expect(screen.getByRole("button", { name: d.passedButton })).toBeTruthy();
    },
  );

  it("keeps the technical request available when the game disappeared and preserves a failed submission", async () => {
    actions.resolve.mockResolvedValueOnce({ error: "Try again" });
    renderCard({ ...options, openRoll: openRoll({ game: null }), rerollAvailability: "disabled" });
    fireEvent.click(screen.getByRole("button", { name: tech.label }));
    const reason = screen.getByLabelText(tech.reason) as HTMLTextAreaElement;
    fireEvent.change(reason, { target: { value: "Game missing" } });
    await act(async () => { fireEvent.click(screen.getByRole("button", { name: tech.request })); });
    expect(screen.getByRole("alert").textContent).toBe("Try again");
    expect(reason.value).toBe("Game missing");
  });

  it("locks the game while waiting and keeps the private explanation off the card", () => {
    renderCard({ ...options, pendingReroll: {
      technical: true, id: "request-1", reason: "Private details", requestedAt: new Date().toISOString(),
    } });
    expect(screen.getByText(tech.pendingHint)).toBeTruthy();
    expect(screen.queryByText("Private details")).toBeNull();
    for (const name of [tech.pending, d.passedButton, d.dropButton]) {
      expect((screen.getByRole("button", { name }) as HTMLButtonElement).disabled).toBe(true);
    }
    expect(screen.queryByRole("button", { name: tech.label })).toBeNull();
  });

  it.each(["disabled", "spent"] as const)(
    "confirms the approved free swap as a plain reroll when ordinary rerolls are %s",
    async (rerollAvailability) => {
      renderCard({
        ...options, rerollAvailability, rerollApproved: "technical", rerollNeedsApproval: true,
        openRoll: rerollAvailability === "spent" ? openRoll() : openRoll({ game: null }),
      });
      expect(screen.getByText(tech.approved)).toBeTruthy();
      fireEvent.click(screen.getByRole("button", { name: tech.replace }));
      const dialog = within(screen.getByRole("dialog"));
      expect(dialog.getByText(tech.confirm)).toBeTruthy();
      expect(dialog.queryByRole("textbox")).toBeNull();
      await act(async () => { fireEvent.click(dialog.getByRole("button", { name: tech.replace })); });
      expect(Object.fromEntries(actions.resolve.mock.calls[0]![1] as FormData)).toEqual({
        seasonPlayerId: "sp1", rollId: "r1", outcome: "rerolled",
      });
    },
  );

  it("never converts a disabled technical approval to a regular paid reroll", () => {
    renderCard({ openRoll: openRoll(), rerollApproved: "technical", rerollAvailability: "allowed" });
    expect(screen.getByText(tech.unavailable)).toBeTruthy();
    expect((screen.getByRole("button", { name: d.rerollButton }) as HTMLButtonElement).disabled).toBe(true);
    expect((screen.getByRole("button", { name: d.passedButton }) as HTMLButtonElement).disabled).toBe(false);
    expect(screen.queryByRole("button", { name: tech.replace })).toBeNull();
  });
});

describe("RollCard idle state", () => {
  it("shows a known opener with its own deadline only before drawing the game", () => {
    const opener = { title: "Hidden paths", hours: 12 };
    const view = renderCard({ openingChallenge: true, opener });
    expect(screen.getByText(format(d.company.opening, opener))).toBeTruthy();
    expect(screen.getByText(format(d.company.timed, opener))).toBeTruthy();
    view.rerender(card({ openingChallenge: true, opener: { ...opener, hours: null } }));
    expect(screen.getByText(d.company.untimed)).toBeTruthy();
    view.rerender(card({ openRoll: openRoll(), opener }));
    expect(screen.queryByText(format(d.company.opening, opener))).toBeNull();
  });

  it("shows company only for a revealed game, with no empty matching panel", () => {
    const peers = [{ username: "leaf", displayName: "Leaf", passed: true, tip: null }];
    const view = renderCard({ peers });
    expect(screen.queryByRole("region", { name: d.company.title })).toBeNull();
    view.rerender(card({ openRoll: openRoll(), peers }));
    expect(screen.getByRole("link", { name: "Leaf" }).getAttribute("href")).toBe("/players/leaf");
    view.rerender(card({ openRoll: openRoll(), peers: [] }));
    expect(screen.queryByRole("region", { name: d.company.title })).toBeNull();
  });

  it("announces the challenge timer before the draw and clears the notice at game choice", () => {
    const view = renderCard({ openingChallenge: true });
    expect(screen.getByText(t.rules.ieeFirstRoll)).toBeTruthy();
    view.rerender(card({ openingChallenge: true, choosing: true }));
    expect(screen.queryByText(t.rules.ieeFirstRoll)).toBeNull();
  });

  it("invites a roll with the season player wired into the form", () => {
    const { container } = renderCard();
    expect(screen.getByText("// READY TO ROLL")).toBeTruthy();
    expect(screen.getByText(d.noCurrentGame)).toBeTruthy();
    expect(screen.getByRole("button", { name: d.rollButton })).toBeTruthy();
    const hidden = container.querySelector<HTMLInputElement>('input[name="seasonPlayerId"]');
    expect(hidden?.value).toBe("sp1");
  });

  it("reveals the server pick and its conditions even outside the first 14 previews", async () => {
    const previews = Array.from({ length: 19 }, (_, i) => game({ title: `Game ${i}`, coverUrl: null }));
    const catalogGames = [...previews, game()];
    const view = renderCard({ catalogGames });
    await act(async () => { fireEvent.submit(formOf(screen.getByRole("button", { name: d.rollButton }))); });
    view.rerender(card({
      catalogGames, openRoll: openRoll(),
      conditions: [{ id: "c", text: { en: "No hints", ru: "Без подсказок" }, from: { en: "Trial", ru: "Испытание" } }],
    }));
    expect(view.container.querySelector('img[alt="Doom"]')).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: d.skipReveal }));
    expect(screen.getByText("SELECTED")).toBeTruthy();
    expect(screen.getByRole("region", { name: t.iee.conditions.heading }).textContent).toContain("No hints");
    fireEvent.click(screen.getByRole("button", { name: d.passedButton }));
    const modal = within(screen.getByRole("dialog"));
    expect(modal.getByRole("region", { name: t.iee.conditions.heading }).textContent).toContain("No hints");
    expect(modal.getByText(d.publicNote)).toBeTruthy();
  });

  it("surfaces a failed roll as an alert", async () => {
    actions.roll.mockResolvedValue({ error: "pool empty" });
    renderCard();
    await act(async () => {
      fireEvent.submit(formOf(screen.getByRole("button", { name: d.rollButton })));
    });
    await waitFor(() => expect(screen.getByRole("alert").textContent).toContain("pool empty"));
  });
});

describe("RollCard open roll", () => {
  it("links to the season guide only without explicit completion criteria", () => {
    const completionGuideHref = "/seasons/sprint/rules";
    const options = { openRoll: openRoll(), completionGuideHref };
    const view = renderCard(options);
    expect(screen.getByText(d.report.noEnding, { exact: false })).toBeTruthy();
    expect(screen.getByRole("link", { name: t.core.nav.rules }).getAttribute("href")).toBe(completionGuideHref);
    view.rerender(card({ ...options, conditions: [{ id: "c", text: { ru: "Без подсказок" }, from: null }] }));
    expect(screen.queryByText(d.report.noEnding, { exact: false })).toBeNull();
    view.rerender(card({ openRoll: options.openRoll }));
    expect(screen.queryByText(d.report.noEnding, { exact: false })).toBeNull();
  });

  it("shows the rolled game with its details and the resolve actions", () => {
    renderCard({ openRoll: openRoll({ game: game({ description: "Rip and tear." }) }) });
    expect(screen.getByText("Doom")).toBeTruthy();
    expect(screen.getByText("IN RUN")).toBeTruthy();
    expect(screen.getByText("PC")).toBeTruthy();
    expect(screen.getByText("Rip and tear.")).toBeTruthy();
    expect(screen.getByRole("button", { name: d.passedButton })).toBeTruthy();
    expect(screen.getByRole("button", { name: d.dropButton })).toBeTruthy();
    expect(screen.queryByRole("button", { name: d.rollButton })).toBeNull();
  });

  it("falls back to the roll hint when the game has no description", () => {
    renderCard({ openRoll: openRoll() });
    expect(screen.getByText(d.rollHint)).toBeTruthy();
  });

  it("renders a missing catalog entry with a reset action", () => {
    renderCard({ openRoll: openRoll({ game: null }) });
    expect(screen.getByText("NO ENTRY")).toBeTruthy();
    expect(screen.getByText(d.missingCatalogEntry)).toBeTruthy();
    expect(screen.getByRole("button", { name: d.resetRoll })).toBeTruthy();
  });

  it("locks the reroll once the season allowance is spent", () => {
    renderCard({ openRoll: openRoll(), rerollAvailability: "spent", rerollApproved: false });
    const reroll = screen.getByRole("button", { name: d.rerollButton }) as HTMLButtonElement;
    expect(reroll.disabled).toBe(true);
    expect(reroll.getAttribute("title")).toBe(d.rerollLockedTitle);
    expect(screen.getByText(d.rerollLockedTitle)).toBeTruthy();
  });

  it("explains disabled rerolls even when an older approval exists", () => {
    renderCard({ openRoll: openRoll(), rerollAvailability: "disabled", rerollApproved: true });
    const reroll = screen.getByRole("button", { name: d.rerollButton }) as HTMLButtonElement;
    expect(reroll.disabled).toBe(true);
    expect(reroll.title).toBe(d.rerollDisabledTitle);
    expect(screen.getByText(d.rerollDisabledTitle)).toBeTruthy();
    expect(screen.queryByText(d.rerollApprovedBanner)).toBeNull();
  });

  it("keeps the reroll open when a judge approved it", () => {
    renderCard({ openRoll: openRoll(), rerollAvailability: "allowed", rerollApproved: true });
    const reroll = screen.getByRole("button", { name: d.rerollApprovedButton }) as HTMLButtonElement;
    expect(reroll.disabled).toBe(false);
    expect(screen.getByText(d.rerollApprovedBanner)).toBeTruthy();
  });

  it("blocks resolve actions while a reroll waits for moderation", () => {
    renderCard({
      openRoll: openRoll(),
      pendingReroll: { id: "pr1", reason: "bad dice", requestedAt: new Date().toISOString() },
    });
    expect(screen.getByText(`${d.rerollPending} · ${d.awaitingModeration}`)).toBeTruthy();
    expect(screen.getByText("bad dice")).toBeTruthy();
    expect((screen.getByRole("button", { name: d.passedButton }) as HTMLButtonElement).disabled).toBe(
      true,
    );
    expect((screen.getByRole("button", { name: d.rerollPending }) as HTMLButtonElement).disabled).toBe(
      true,
    );
  });

  it("shows a completion pending banner with outcome and rating", () => {
    renderCard({
      openRoll: openRoll({ game: game({ title: "Quake" }) }),
      pendingCompletion: {
        id: "pc1",
        outcome: "passed",
        reason: "done",
        rating: 9,
        requestedAt: new Date().toISOString(),
      },
    });
    expect(screen.getByText(`${d.completionPendingLabel} · ${d.awaitingModeration}`)).toBeTruthy();
    expect(screen.getByText(format(d.ratingValue, { value: 9 }))).toBeTruthy();
  });

  it("labels a drop-pending banner for the dropped outcome", () => {
    renderCard({
      openRoll: openRoll(),
      pendingCompletion: {
        id: "pc1",
        outcome: "dropped",
        reason: null,
        rating: null,
        requestedAt: new Date().toISOString(),
      },
    });
    expect(screen.getByText(`${d.dropPendingLabel} · ${d.awaitingModeration}`)).toBeTruthy();
  });

  it("while the turn waits for the player's reaction, says so and reports nothing again (wave B, spec §7.4)", () => {
    renderCard({ openRoll: openRoll(), reacting: true });
    expect(screen.getByText(t.iee.reaction.heading)).toBeTruthy();
    expect(screen.getByText(t.iee.reaction.rollCardHint)).toBeTruthy();
    for (const name of [d.passedButton, d.dropButton, d.rerollButton]) {
      expect((screen.getByRole("button", { name }) as HTMLButtonElement).disabled).toBe(true);
    }
  });

  it("shows what the game in flight must be passed with, and who gave it (wave C, spec §6.17)", () => {
    renderCard({
      openRoll: openRoll(),
      conditions: [{ id: "c-1", text: { ru: "На высокой сложности", en: "On hard" }, from: { ru: "Сложный режим", en: "Hard Mode" } }],
    });
    const block = screen.getByRole("region", { name: t.iee.conditions.heading });
    expect(block.textContent).toContain("On hard");
    expect(block.textContent).toContain("from «Hard Mode»");
    cleanup();
    renderCard({ openRoll: openRoll() });
    expect(screen.queryByRole("region", { name: t.iee.conditions.heading })).toBeNull();
  });

  it("while a choice of games waits, offers no roll and points at the choice (wave C, spec §7.12)", () => {
    renderCard({ choosing: true });
    expect((screen.getByRole("button", { name: d.rollButton }) as HTMLButtonElement).disabled).toBe(true);
    expect(screen.getByText(d.choosingHint)).toBeTruthy();
    expect(screen.queryByText(d.shuffleLockHint)).toBeNull();
    // Not "hit Roll": the roll is the game taken in the choice.
    expect(screen.queryByText(d.noCurrentGame)).toBeNull();
  });

  it("no open roll, no reaction banner", () => {
    renderCard({ reacting: true });
    expect(screen.queryByText(t.iee.reaction.rollCardHint)).toBeNull();
  });

  it("shows the previous dice with their total", () => {
    renderCard({ lastDice: [3, 5] });
    expect(screen.getByText(d.lastRoll)).toBeTruthy();
    expect(screen.getByText("3 + 5 = 8")).toBeTruthy();
  });
});

describe("RollCard judge feedback and report stakes", () => {
  const reportRules = {
    dice: { sides: 6, passDiceCount: 1, dropDiceCount: 2, dropStreakMultiplier: true },
    points: { startingBalance: 0, bonusAddsToRollOnPass: true, resetBalanceAfterUse: true },
    needsApproval: true, streakDrop: 1, balancePoints: 4,
  };
  const rejectedCompletion = {
    id: "req-1", gameRollId: "r1", outcome: "passed", reason: "Credits", rating: 7, adminNote: "Please add a link",
  } as const;
  const options = { openRoll: openRoll(), reportRules, rejectedCompletion };
  const button = (name: string) => screen.getByRole("button", { name }) as HTMLButtonElement;

  it("restores a rejected pass and preserves the edited score and text after a failed submission", async () => {
    actions.resolve.mockResolvedValueOnce({ error: "Try again" });
    renderCard(options);
    expect(screen.getByText(d.report.passRejected)).toBeTruthy();
    expect(screen.getByText(rejectedCompletion.adminNote)).toBeTruthy();
    fireEvent.click(button(d.report.fix));
    const dialog = within(screen.getByRole("dialog", { name: d.passModalTitle }));
    expect(dialog.getByText(rejectedCompletion.adminNote)).toBeTruthy();
    expect(dialog.getByText(format(d.report.passBase, { count: 1, sides: 6 }))).toBeTruthy();
    expect(dialog.queryByText(format(d.report.streak, { n: 2 }))).toBeNull();
    expect(dialog.getByText(d.report.moderated)).toBeTruthy();
    const comment = dialog.getByRole("textbox") as HTMLTextAreaElement;
    const score = dialog.getByRole("spinbutton") as HTMLInputElement;
    expect(comment.value).toBe("Credits");
    expect(score.value).toBe("7");
    fireEvent.change(comment, { target: { value: "Credits at example.com" } });
    fireEvent.change(score, { target: { value: "8" } });
    await act(async () => { fireEvent.click(button(d.report.send)); });
    expect(dialog.getByRole("alert").textContent).toBe("Try again");
    expect(comment.value).toBe("Credits at example.com");
    expect(score.value).toBe("8");
    await act(async () => { fireEvent.click(button(d.report.send)); });
    expect(Object.fromEntries(actions.resolve.mock.calls[1][1] as FormData)).toEqual({
      seasonPlayerId: "sp1", rollId: "r1", outcome: "passed", comment: "Credits at example.com", rating: "8",
    });
  });

  it("opens a rejected drop with its reason and discloses both the streak and balance before review", async () => {
    renderCard({ ...options, rejectedCompletion: { ...rejectedCompletion, outcome: "dropped", rating: null, reason: "Port issue" } });
    expect(screen.getByText(d.report.dropRejected)).toBeTruthy();
    fireEvent.click(button(d.report.fix));
    const dialog = within(screen.getByRole("dialog", { name: d.dropModalTitle }));
    expect(dialog.getByText(format(d.report.dropBase, { count: 2, sides: 6 }))).toBeTruthy();
    expect(dialog.getByText(format(d.report.streak, { n: 2 }))).toBeTruthy();
    expect(dialog.getByText(format(d.report.spent, { n: 4 }))).toBeTruthy();
    expect(dialog.getByText(d.report.moderated)).toBeTruthy();
    expect(dialog.queryByRole("spinbutton")).toBeNull();
    const reason = dialog.getByRole("textbox") as HTMLTextAreaElement;
    expect(reason.value).toBe("Port issue");
    fireEvent.change(reason, { target: { value: "  abc  " } });
    expect(button(d.report.send).disabled).toBe(true);
    fireEvent.change(reason, { target: { value: "Progress reset" } });
    await act(async () => { fireEvent.click(button(d.report.send)); });
    expect(Object.fromEntries(actions.resolve.mock.calls[0][1] as FormData)).toEqual({
      seasonPlayerId: "sp1", rollId: "r1", outcome: "dropped", reason: "Progress reset",
    });
  });

  it("does not copy a previous pass into a drop or carry an open report to a new game", () => {
    const view = renderCard(options);
    fireEvent.click(button(d.dropButton));
    const dialog = within(screen.getByRole("dialog"));
    expect((dialog.getByRole("textbox") as HTMLTextAreaElement).value).toBe("");
    expect(dialog.queryByText(rejectedCompletion.adminNote)).toBeNull();
    view.rerender(card({ ...options, openRoll: openRoll({ id: "r2" }) }));
    expect(screen.queryByRole("button", { name: d.report.fix })).toBeNull();
    expect(actions.resolve).not.toHaveBeenCalled();
  });

  it("does not revive a rejected report during another pending review or reaction", () => {
    const view = renderCard(options);
    const request = { id: "latest", reason: "New request", requestedAt: new Date().toISOString() };
    for (const over of [
      { pendingCompletion: { ...request, rating: 5, outcome: "passed" as const } },
      { pendingReroll: request }, { reacting: true },
    ]) {
      view.rerender(card({ ...options, ...over }));
      expect(screen.queryByText(rejectedCompletion.adminNote)).toBeNull();
      expect(screen.queryByRole("button", { name: d.report.fix })).toBeNull();
    }
  });

  it("explains an immediate, unmultiplied drop and distinguishes a kept balance from spent points", () => {
    renderCard({ openRoll: options.openRoll, reportRules: {
      ...reportRules, needsApproval: false, dice: { ...reportRules.dice, dropStreakMultiplier: false },
      points: { ...reportRules.points, resetBalanceAfterUse: false },
    } });
    fireEvent.click(button(d.dropButton));
    expect(screen.getByText(d.report.instant)).toBeTruthy();
    expect(screen.getByText(format(d.report.kept, { n: 4 }))).toBeTruthy();
    expect(screen.queryByText(format(d.report.streak, { n: 2 }))).toBeNull();
    expect(button(d.report.dropNow).disabled).toBe(true);
  });

  it("does not promise a throw or extra distance when a season has no base dice or balance movement", () => {
    renderCard({ openRoll: options.openRoll, reportRules: {
      ...reportRules, dice: { ...reportRules.dice, dropDiceCount: 0 },
      points: { ...reportRules.points, bonusAddsToRollOnPass: false },
    } });
    fireEvent.click(button(d.dropButton));
    expect(screen.getByText(d.report.noDice)).toBeTruthy();
    expect(screen.queryByText(format(d.report.spent, { n: 4 }))).toBeNull();
    expect(screen.queryByText(format(d.report.streak, { n: 2 }))).toBeNull();
  });
});

describe("RollCard resolve modals", () => {
  function withFork(goal: number) {
    return (
      <TurnFeedbackContext.Provider value={{ goal, holdInventory: () => () => {}, capture: (promise) => promise }}>
        {card({
          openRoll: openRoll(), tacticalStops: { available: 1, position: 2, finish: 30, crossroads: true },
          fork: {
            start: 2, mainEnd: 6, end: 9,
            cells: [
              { position: 3, cellType: "normal" },
              { position: 4, cellType: "bonus", config: { amount: 3, steps: 2 } },
              { position: 5, cellType: "normal" },
              { position: 6, cellType: "normal" },
              { position: 7, cellType: "teleport", config: { target: 10 } },
              { position: 8, cellType: "penalty", config: { amount: 4, steps: 1 } },
            ],
          },
        })}
      </TurnFeedbackContext.Provider>
    );
  }

  it("compares the real cells, defaults to main and submits only the chosen plan", async () => {
    render(withFork(5));
    const f = t.board.forks;
    fireEvent.click(screen.getByRole("button", { name: d.passedButton }));
    const form = formOf(screen.getByRole("button", { name: d.report.passNow }));
    expect(screen.getByText(format(f.heading, { start: 2, end: 9 }))).toBeTruthy();
    const main = within(screen.getByRole("list", { name: f.main }));
    const short = within(screen.getByRole("list", { name: f.short }));
    expect(main.getAllByRole("listitem")).toHaveLength(4);
    expect(main.getByText("+3")).toBeTruthy();
    expect(main.getByText(format(t.board.bypass.shift, { n: "+2" }))).toBeTruthy();
    expect(short.getAllByRole("listitem")).toHaveLength(2);
    expect(short.getByText("-4")).toBeTruthy();
    expect(short.getByText(format(t.board.bypass.shift, { n: -1 }))).toBeTruthy();
    expect(short.getByText("#10")).toBeTruthy();
    expect(new FormData(form).has("bypass")).toBe(false);
    const choose = screen.getByRole("switch", { name: f.choose });
    fireEvent.click(choose);
    expect(new FormData(form).get("bypass")).toBe("fork:2");
    fireEvent.click(screen.getByRole("switch", { name: format(t.iee.stops.confirm, { position: 5 }) }));
    expect(new FormData(form).has("bypass")).toBe(false);
    expect(new FormData(form).get("stopAt")).toBe("5");
    fireEvent.click(choose);
    fireEvent.submit(form);
    await waitFor(() => expect(actions.resolve).toHaveBeenCalledTimes(1));
    const submitted = actions.resolve.mock.calls[0][1] as FormData;
    expect(submitted.get("bypass")).toBe("fork:2");
    expect(submitted.has("stopAt")).toBe(false);
  });

  it("keeps a second-lane marker from spending a stop, and discards a cancelled road choice", () => {
    render(withFork(7));
    expect(screen.getByText(t.board.forks.offRoute)).toBeTruthy();
    const open = () => fireEvent.click(screen.getByRole("button", { name: d.passedButton }));
    open();
    const form = formOf(screen.getByRole("button", { name: d.report.passNow }));
    expect(within(form).queryByRole("switch", { name: format(t.iee.stops.confirm, { position: 7 }) })).toBeNull();
    fireEvent.click(screen.getByRole("switch", { name: t.board.forks.choose }));
    fireEvent.click(within(form).getByRole("button", { name: d.cancel }));
    open();
    expect(screen.getByRole("switch", { name: t.board.forks.choose }).getAttribute("aria-checked")).toBe("false");
  });

  function withGoal(goal: number | null, available = 1, bypass?: Parameters<typeof RollCard>[0]["bypass"]) {
    return (
      <TurnFeedbackContext.Provider value={{ goal, holdInventory: () => () => {}, capture: (promise) => promise }}>
        {card({ openRoll: openRoll(), tacticalStops: { available, position: 2, finish: 12 }, bypass })}
      </TurnFeedbackContext.Provider>
    );
  }

  it("only sends the marker on explicit consent for the current goal", async () => {
    const view = render(withGoal(5));
    fireEvent.click(screen.getByRole("button", { name: d.passedButton }));
    const form = formOf(screen.getByRole("button", { name: d.report.passNow }));
    expect(new FormData(form).has("stopAt")).toBe(false);
    fireEvent.click(screen.getByRole("switch", { name: format(t.iee.stops.confirm, { position: 5 }) }));
    expect(new FormData(form).get("stopAt")).toBe("5");
    view.rerender(withGoal(6));
    expect(new FormData(form).has("stopAt")).toBe(false);
    fireEvent.click(screen.getByRole("switch", { name: format(t.iee.stops.confirm, { position: 6 }) }));
    fireEvent.submit(form);
    await waitFor(() => expect(actions.resolve).toHaveBeenCalledTimes(1));
    expect((actions.resolve.mock.calls[0][1] as FormData).get("stopAt")).toBe("6");
  });

  it("starts on the main path, never submits two plans, and forgets the choice on cancel", () => {
    render(withGoal(5, 1, { bonus: 3, penalty: 4, key: "3:4", bonusSum: 1, penaltySum: 2 }));
    const open = () => fireEvent.click(screen.getByRole("button", { name: d.passedButton }));
    open();
    const form = formOf(screen.getByRole("button", { name: d.report.passNow }));
    const toggle = () => fireEvent.click(screen.getByRole("switch", { name: t.board.bypass.choose }));
    expect(new FormData(form).has("bypass")).toBe(false);
    toggle();
    expect(new FormData(form).get("bypass")).toBe("3:4");
    fireEvent.click(screen.getByRole("switch", { name: format(t.iee.stops.confirm, { position: 5 }) }));
    expect(new FormData(form).get("stopAt")).toBe("5");
    expect(new FormData(form).has("bypass")).toBe(false);
    toggle();
    expect(new FormData(form).has("stopAt")).toBe(false);
    fireEvent.click(within(form).getByRole("button", { name: d.cancel }));
    open();
    expect(screen.getByRole("switch", { name: t.board.bypass.choose }).getAttribute("aria-checked")).toBe("false");
  });

  it.each([[null, 1], [1, 1], [2, 1], [12, 1], [5, 0]] as const)(
    "keeps a normal pass available for goal %s and balance %s", (goal, available) => {
      render(withGoal(goal, available));
      expect(screen.getByText(available ? t.iee.stops.mark : t.iee.stops.earn)).toBeTruthy();
      fireEvent.click(screen.getByRole("button", { name: d.passedButton }));
      const form = formOf(screen.getByRole("button", { name: d.report.passNow }));
      expect(within(form).queryByRole("switch")).toBeNull();
      expect(new FormData(form).has("stopAt")).toBe(false);
    },
  );

  it("submits a pass with comment and rating", async () => {
    renderCard({ openRoll: openRoll() });
    fireEvent.click(screen.getByRole("button", { name: d.passedButton }));
    expect(screen.getByText(d.passModalTitle)).toBeTruthy();
    fireEvent.change(screen.getByPlaceholderText(d.passCommentPlaceholder), {
      target: { value: "loved it" },
    });
    fireEvent.change(screen.getByPlaceholderText(d.ratingPlaceholder), { target: { value: "8" } });
    fireEvent.submit(formOf(screen.getByRole("button", { name: d.report.passNow })));
    await waitFor(() => expect(actions.resolve).toHaveBeenCalledTimes(1));
    const formData = actions.resolve.mock.calls[0][1] as FormData;
    expect(formData.get("outcome")).toBe("passed");
    expect(formData.get("rollId")).toBe("r1");
    expect(formData.get("seasonPlayerId")).toBe("sp1");
    expect(formData.get("comment")).toBe("loved it");
    expect(formData.get("rating")).toBe("8");
  });

  it("submits a drop with a required reason", async () => {
    renderCard({ openRoll: openRoll() });
    fireEvent.click(screen.getByRole("button", { name: d.dropButton }));
    expect(screen.getByText(d.dropModalTitle)).toBeTruthy();
    const reason = screen.getByPlaceholderText(d.dropReasonPlaceholder) as HTMLTextAreaElement;
    expect(reason.required).toBe(true);
    expect(reason.minLength).toBe(5);
    fireEvent.change(reason, { target: { value: "not my thing" } });
    fireEvent.submit(
      formOf(within(screen.getByRole("dialog")).getByRole("button", { name: d.report.dropNow })),
    );
    await waitFor(() => expect(actions.resolve).toHaveBeenCalledTimes(1));
    const formData = actions.resolve.mock.calls[0][1] as FormData;
    expect(formData.get("outcome")).toBe("dropped");
    expect(formData.get("reason")).toBe("not my thing");
  });

  it("discloses the allowance before and after an instant swap and spends no time asking for a reason", async () => {
    renderCard({ openRoll: openRoll(), rerollBudget: { limit: 3, used: 2 } });
    const remaining = format(d.rerollRemaining, { left: 1, limit: 3 });
    expect(screen.getByText(remaining)).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: d.rerollButton }));
    const dialog = within(screen.getByRole("dialog"));
    expect(dialog.getByText(remaining)).toBeTruthy();
    expect(dialog.getByText(format(d.rerollAfter, { left: 0 }))).toBeTruthy();
    expect(dialog.queryByRole("textbox")).toBeNull();
    expect(dialog.queryByText(d.publicNote)).toBeNull();
    await act(async () => { fireEvent.click(dialog.getByRole("button", { name: d.rerollNow })); });
    expect(Object.fromEntries(actions.resolve.mock.calls[0][1] as FormData)).toEqual({
      seasonPlayerId: "sp1", rollId: "r1", outcome: "rerolled",
    });
  });

  it("submits a moderated reroll with its reason", async () => {
    renderCard({ openRoll: openRoll(), rerollNeedsApproval: true, rerollBudget: { limit: 2, used: 0 } });
    fireEvent.click(screen.getByRole("button", { name: d.rerollButton }));
    expect(screen.getByText(d.rerollModalTitle)).toBeTruthy();
    expect(screen.getByText(d.rerollConfirm)).toBeTruthy();
    expect(screen.getByText(format(d.rerollAfter, { left: 1 }))).toBeTruthy();
    expect(screen.getByText(d.publicNote)).toBeTruthy();
    const reason = screen.getByPlaceholderText(d.rerollReasonPlaceholder) as HTMLTextAreaElement;
    expect(reason.required).toBe(true);
    fireEvent.change(reason, { target: { value: "wrong genre" } });
    fireEvent.submit(formOf(screen.getByRole("button", { name: d.report.send })));
    await waitFor(() => expect(actions.resolve).toHaveBeenCalledTimes(1));
    const formData = actions.resolve.mock.calls[0][1] as FormData;
    expect(formData.get("outcome")).toBe("rerolled");
    expect(formData.get("reason")).toBe("wrong genre");
    expect(formData.has("technical")).toBe(false);
  });

  it("skips the reason field for an approved reroll", () => {
    renderCard({ openRoll: openRoll(), rerollNeedsApproval: true, rerollApproved: true });
    fireEvent.click(screen.getByRole("button", { name: d.rerollApprovedButton }));
    expect(screen.getByText(d.rerollModalTitleNow)).toBeTruthy();
    expect(screen.queryByPlaceholderText(d.rerollReasonPlaceholder)).toBeNull();
  });

  it("opens game details for the open roll", () => {
    renderCard({ openRoll: openRoll({ game: game({ title: "Quake" }) }) });
    fireEvent.click(screen.getByRole("button", { name: t.core.gameInfo.details }));
    const dialog = screen.getByRole("dialog");
    expect(within(dialog).getByText("Quake")).toBeTruthy();
  });
});
