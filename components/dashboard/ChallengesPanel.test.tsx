// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { I18nProvider } from "@/lib/i18n/client";
import { getDictionary } from "@/lib/i18n/dictionaries";

import { ChallengesPanel, type ChallengeRow } from "./ChallengesPanel";

const t = getDictionary("en");
const e = t.iee.events;

const actions = vi.hoisted(() => ({ submitProof: vi.fn() }));

vi.mock("@/lib/modules/iee/actions", () => ({
  submitEventProofAction: actions.submitProof,
}));

const challenge = (over: Partial<ChallengeRow> = {}): ChallengeRow => ({
  id: "c1",
  title: "Finish Doom",
  descriptionMd: "Beat the first level.",
  status: "assigned",
  requiresProof: false,
  proof: null,
  adminNote: null,
  dueAt: null,
  reward: {},
  ...over,
});

function renderPanel(over: {
  earnsStop?: boolean;
  challenges?: ChallengeRow[];
  itemNames?: Record<string, string>;
  effectNames?: Record<string, string>;
} = {}) {
  return render(
    <I18nProvider locale="en" t={t}>
      <ChallengesPanel
        challenges={over.challenges ?? []}
        earnsStop={over.earnsStop}
        itemNames={over.itemNames ?? {}}
        effectNames={over.effectNames ?? {}}
      />
    </I18nProvider>,
  );
}

const openSubmit = (index = 0) => {
  fireEvent.click(screen.getAllByRole("button", { name: e.submit })[index]);
};

beforeEach(() => {
  actions.submitProof.mockReset();
  actions.submitProof.mockResolvedValue({ ok: "submitted" });
});

afterEach(() => cleanup());

describe("ChallengesPanel list", () => {
  it("links an expedition submission back to the same landmark after reordering for revision", () => {
    renderPanel({ challenges: [
      challenge(),
      challenge({ id: "c2", expedition: "observatory", status: "revision" }),
    ] });
    const link = screen.getByRole("link", { name: t.board.expedition.observatory.name });
    expect(link.getAttribute("href")).toBe("#expedition-observatory");
    expect(link.closest("li")?.id).toBe("challenge-observatory");
    expect(screen.getAllByRole("listitem")[1].id).toBe("");
  });

  it("shows a pending stamp until approval and never promises one for a rejected task", () => {
    const chapter = { theme: "fantasy", position: 6, slot: 1, track: "mastery" } as const;
    const panel = renderPanel({ challenges: [challenge({ chapter, status: "submitted" })] });
    expect(screen.getByText(/Earn the stamp for Dwarven Forge/)).toBeTruthy();
    expect(screen.queryByText("Stamp · Dwarven Forge")).toBeNull();
    panel.unmount();
    const approved = renderPanel({ challenges: [challenge({ chapter, status: "approved" })] });
    expect(screen.getByText("Stamp · Dwarven Forge")).toBeTruthy();
    approved.unmount();
    renderPanel({ challenges: [challenge({ chapter, status: "rejected" })] });
    expect(screen.queryByText(/Dwarven Forge/)).toBeNull();
  });
  it("shows a stop as a reward even on an otherwise empty template", () => {
    renderPanel({ earnsStop: true, challenges: [challenge()] });
    expect(screen.getByText(`${e.reward}: ${e.rewardStop}`)).toBeTruthy();
  });

  it("shows the empty hint when nothing is assigned", () => {
    renderPanel();
    expect(screen.getByText(e.empty)).toBeTruthy();
    expect(screen.queryByRole("listitem")).toBeNull();
  });

  it("renders the heading count from the challenge list", () => {
    renderPanel({ challenges: [challenge(), challenge({ id: "c2" })] });
    expect(screen.getByText("2")).toBeTruthy();
  });

  it("shows title, status badge and no-deadline marker per row", () => {
    renderPanel({ challenges: [challenge({ status: "assigned" })] });
    expect(screen.getByText("Finish Doom")).toBeTruthy();
    expect(screen.getByText(e.status.assigned)).toBeTruthy();
    expect(screen.getByText(e.noDeadline)).toBeTruthy();
  });

  it("formats a due date when one is set", () => {
    renderPanel({ challenges: [challenge({ dueAt: "2026-07-01T10:00:00.000Z" })] });
    expect(screen.getByText(/due/)).toBeTruthy();
    expect(screen.queryByText(e.noDeadline)).toBeNull();
  });

  it("spells out a points-and-item reward", () => {
    renderPanel({
      challenges: [challenge({ reward: { points: 10, itemKey: "lodestone" } })],
      itemNames: { lodestone: "Lodestone" },
    });
    expect(screen.getByText(new RegExp(`${e.reward}: \\+10 pts · Lodestone`))).toBeTruthy();
  });

  it("falls back to the raw key and to no-reward", () => {
    renderPanel({
      challenges: [
        challenge({ id: "a", reward: { effectKey: "heavy_boots" } }),
        challenge({ id: "b", reward: {} }),
      ],
      effectNames: {},
    });
    expect(screen.getByText(new RegExp(`${e.reward}: heavy_boots`))).toBeTruthy();
    expect(screen.getByText(new RegExp(`${e.reward}: ${e.noReward}`))).toBeTruthy();
  });

  it("renders the judge's note when present", () => {
    renderPanel({ challenges: [challenge({ adminNote: "Nice run" })] });
    expect(screen.getByText(e.adminNote)).toBeTruthy();
    expect(screen.getByText("Nice run")).toBeTruthy();
  });

  it("places revision requests first and lets the runner amend the saved proof", async () => {
    const submittedAt = "2026-10-12T10:00:00.000Z";
    renderPanel({ challenges: [
      challenge(),
      challenge({ id: "c2", title: "Trophy", submittedAt, status: "revision", proof: "Old text", adminNote: "Show the trophy" }),
    ] });
    expect(screen.getAllByRole("listitem")[0].textContent).toContain(e.status.revision);
    fireEvent.click(screen.getByRole("button", { name: e.revise }));
    const proof = screen.getByPlaceholderText(e.proofPlaceholder) as HTMLTextAreaElement;
    expect(proof.value).toBe("Old text");
    const send = screen.getByRole("button", { name: e.resubmit }) as HTMLButtonElement;
    expect(send.disabled).toBe(true);
    fireEvent.change(proof, { target: { value: "Trophy attached" } });
    expect(send.disabled).toBe(false);
    fireEvent.click(send);
    await waitFor(() => expect(actions.submitProof).toHaveBeenCalledTimes(1));
    expect(Object.fromEntries(actions.submitProof.mock.calls[0][1])).toEqual({
      playerEventId: "c2", submittedAt, proof: "Trophy attached",
    });
  });

  it("offers submit only for still-open challenges", () => {
    renderPanel({
      challenges: [
        challenge({ id: "open", status: "assigned" }),
        challenge({ id: "done", status: "approved" }),
      ],
    });
    expect(screen.getAllByRole("button", { name: e.submit })).toHaveLength(1);
  });
});

describe("ChallengesPanel proof modal", () => {
  it("opens the modal with the challenge copy", () => {
    renderPanel({ challenges: [challenge({ id: "c9", title: "Beat boss" })] });
    openSubmit();
    expect(screen.getAllByText("Beat boss").length).toBeGreaterThan(0);
    expect(screen.getAllByText("Beat the first level.").length).toBeGreaterThan(0);
  });

  it("carries the challenge id and proof placeholder into the form", () => {
    const { container } = renderPanel({ challenges: [challenge({ id: "c9" })] });
    fireEvent.click(screen.getByRole("button", { name: e.submit }));
    const hidden = container.ownerDocument.querySelector<HTMLInputElement>(
      'input[name="playerEventId"]',
    );
    expect(hidden?.value).toBe("c9");
    expect(screen.getByPlaceholderText(e.proofPlaceholder)).toBeTruthy();
  });

  it("requires a minimum-length proof when the challenge demands one", () => {
    renderPanel({ challenges: [challenge({ requiresProof: true })] });
    openSubmit();
    const textarea = screen.getByPlaceholderText(e.proofPlaceholder) as HTMLTextAreaElement;
    expect(textarea.required).toBe(true);
    expect(textarea.minLength).toBe(5);
  });

  it("leaves the proof optional when proof is not required", () => {
    renderPanel({ challenges: [challenge({ requiresProof: false })] });
    openSubmit();
    const textarea = screen.getByPlaceholderText(e.proofPlaceholder) as HTMLTextAreaElement;
    expect(textarea.required).toBe(false);
    expect(textarea.minLength).toBe(-1);
  });

  it("submits the action with the challenge id and written proof", async () => {
    renderPanel({ challenges: [challenge({ id: "c9" })] });
    openSubmit();
    fireEvent.change(screen.getByPlaceholderText(e.proofPlaceholder), {
      target: { value: "cleared it" },
    });
    fireEvent.submit(screen.getByPlaceholderText(e.proofPlaceholder).closest("form") as HTMLFormElement);
    await waitFor(() => expect(actions.submitProof).toHaveBeenCalledTimes(1));
    const formData = actions.submitProof.mock.calls[0][1] as FormData;
    expect(formData.get("playerEventId")).toBe("c9");
    expect(formData.get("proof")).toBe("cleared it");
  });

  it("closes each proof dialog after two consecutive successful submissions", async () => {
    actions.submitProof.mockImplementation(async () => ({ ok: "submitted" }));
    renderPanel({ challenges: [challenge({ id: "c9" }), challenge({ id: "c10" })] });
    for (const index of [0, 1]) {
      openSubmit(index);
      fireEvent.submit(screen.getByPlaceholderText(e.proofPlaceholder).closest("form") as HTMLFormElement);
      await waitFor(() => expect(screen.queryByPlaceholderText(e.proofPlaceholder)).toBeNull());
    }
    expect(actions.submitProof.mock.calls.map(([, data]) => data.get("playerEventId"))).toEqual(["c9", "c10"]);
  });

  it("surfaces an action error instead of closing", async () => {
    actions.submitProof.mockResolvedValue({ error: "nope" });
    renderPanel({ challenges: [challenge({ id: "c9", title: "Beat boss" })] });
    openSubmit();
    fireEvent.submit(screen.getByPlaceholderText(e.proofPlaceholder).closest("form") as HTMLFormElement);
    await waitFor(() => expect(screen.getAllByRole("alert").length).toBeGreaterThan(0));
    expect(screen.getAllByText("nope").length).toBeGreaterThan(0);
  });

  it("can be cancelled without submitting", () => {
    renderPanel({ challenges: [challenge({ title: "Beat boss" })] });
    openSubmit();
    fireEvent.click(screen.getByRole("button", { name: e.cancel }));
    expect(actions.submitProof).not.toHaveBeenCalled();
  });
});
