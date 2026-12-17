// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";

import { I18nProvider } from "@/lib/i18n/client";
import { getDictionary } from "@/lib/i18n/dictionaries";
import { format } from "@/lib/i18n/format";
import { approveEventAction, rejectEventAction, requestEventRevisionAction } from "@/lib/modules/iee/actions";

import { EventModerationList, type EventSubmission } from "./EventModerationList";

vi.mock("@/lib/modules/iee/actions", () => ({
  approveEventAction: vi.fn(),
  rejectEventAction: vi.fn(),
  requestEventRevisionAction: vi.fn(),
}));

const t = getDictionary("en");
const m = t.iee.events.moderation;

const approve = vi.mocked(approveEventAction);
const reject = vi.mocked(rejectEventAction);
const revise = vi.mocked(requestEventRevisionAction);
const submittedAt = "2026-03-15T12:15:00.123Z";

function submission(over: Partial<EventSubmission> = {}): EventSubmission {
  return {
    id: "row-1",
    title: "Screenshot of the day",
    descriptionMd: "Post a screenshot of your best run.",
    proof: "https://example.test/proof.png",
    adminNote: null,
    requiresProof: true,
    submittedAt: null,
    username: "neo",
    earnsStop: false,
    canRevise: true,
    reward: { points: 5 },
    ...over,
  };
}

function renderList(
  submissions: EventSubmission[],
  itemNames: Record<string, string> = {},
  effectNames: Record<string, string> = {},
) {
  const queue = (rows: EventSubmission[]) => (
    <I18nProvider locale="en" t={t}>
      <EventModerationList
        submissions={rows}
        itemNames={itemNames}
        effectNames={effectNames}
      />
    </I18nProvider>
  );
  const view = render(queue(submissions));
  return { ...view, updateQueue: (rows: EventSubmission[]) => view.rerender(queue(rows)) };
}

describe("EventModerationList", () => {
  beforeEach(() => {
    approve.mockReset();
    reject.mockReset();
    revise.mockReset();
    approve.mockResolvedValue({});
    reject.mockResolvedValue({});
    revise.mockResolvedValue({});
  });

  afterEach(cleanup);

  it("renders the empty label when nothing is waiting", () => {
    renderList([]);
    const empty = screen.getByText(m.empty);
    expect(empty.textContent).toBe(m.empty);
  });

  it("only offers final verdicts for closed seasons and shows the full reward", () => {
    renderList([submission({ canRevise: false, earnsStop: true, reward: {} })]);
    expect(screen.queryByRole("button", { name: m.requestRevision })).toBeNull();
    expect(screen.getByRole("button", { name: m.approve })).toBeTruthy();
    expect(screen.getByText(`${m.willGrant} ${t.iee.events.rewardStop}`)).toBeTruthy();
  });

  it("renders title, username, proof fallback, joined reward and the no-reward label", () => {
    renderList(
      [
        submission({
          id: "a",
          title: "Alpha challenge",
          username: "neo",
          proof: null,
          reward: { points: 5, itemKey: "blade", effectKey: "haste" },
        }),
        submission({
          id: "b",
          title: "Beta challenge",
          username: "trinity",
          proof: "https://example.test/beta.png",
          reward: {},
        }),
      ],
      { blade: "Blade" },
      {},
    );

    expect(screen.getByText("Alpha challenge")).toBeTruthy();
    expect(screen.getByText("neo")).toBeTruthy();
    expect(screen.getByText("trinity")).toBeTruthy();

    // proof fallback for the row with none, real proof for the row with one
    expect(screen.getByText(m.noProof).textContent).toBe(m.noProof);
    expect(screen.getByText("https://example.test/beta.png")).toBeTruthy();

    // points + resolved item label + raw effect key fallback, joined by " · "
    const reward = [format(t.iee.events.rewardPoints, { count: "5" }), "Blade", "haste"].join(
      " · ",
    );
    expect(screen.getByText(`${m.willGrant} ${reward}`)).toBeTruthy();
    expect(screen.getByText(`${m.willGrant} ${t.iee.events.noReward}`)).toBeTruthy();
  });

  it("shares the note and the exact submission version across the three verdicts for this row only", () => {
    renderList([submission({ id: "row-9", submittedAt }), submission()]);
    fireEvent.change(screen.getAllByRole("textbox", { name: m.noteLabel })[0], { target: { value: "First note" } });
    for (const name of [m.approve, m.requestRevision, m.reject]) {
      const forms = screen.getAllByRole("button", { name }).map((btn) => new FormData(btn.closest("form")!));
      expect(Object.fromEntries(forms[0])).toEqual({ playerEventId: "row-9", submittedAt, adminNote: "First note" });
      expect(Object.fromEntries(forms[1])).toEqual({ playerEventId: "row-1", submittedAt: "", adminNote: "" });
    }
  });

  it("shows the approve error returned by the action and sends the row id", async () => {
    approve.mockResolvedValue({ error: "Already judged by another admin." });
    const { container } = renderList([submission({ id: "row-9" })]);

    fireEvent.change(screen.getByRole("textbox", { name: m.noteLabel }), { target: { value: "Looks good." } });

    fireEvent.submit(container.querySelector("form#approve-row-9") as HTMLFormElement);

    await waitFor(() =>
      expect(screen.getByRole("alert").textContent).toBe("Already judged by another admin."),
    );

    expect(approve).toHaveBeenCalledTimes(1);
    const formData = approve.mock.calls[0][1];
    expect(formData).toBeInstanceOf(FormData);
    expect(formData.get("playerEventId")).toBe("row-9");
    expect(formData.get("submittedAt")).toBe("");
    expect(formData.get("adminNote")).toBe("Looks good.");
    // the other verdict action was not touched
    expect(reject).not.toHaveBeenCalled();
  });

  it("confirms a final rejection, sends the explanation and shows the returned error", async () => {
    reject.mockResolvedValue({ error: "Proof is not verifiable." });
    renderList([submission({ id: "row-3", submittedAt })]);

    fireEvent.change(screen.getByRole("textbox", { name: m.noteLabel }), { target: { value: "Wrong game." } });
    fireEvent.click(screen.getByRole("button", { name: m.reject }));
    expect(await screen.findByText(format(m.rejectConfirm, { player: "neo" }))).toBeTruthy();
    expect(reject).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole("button", { name: t.core.common.confirm }));

    await waitFor(() =>
      expect(screen.getByRole("alert").textContent).toBe("Proof is not verifiable."),
    );

    expect(reject).toHaveBeenCalledTimes(1);
    expect(Object.fromEntries(reject.mock.calls[0][1])).toEqual({
      playerEventId: "row-3", submittedAt, adminNote: "Wrong game.",
    });
    expect(approve).not.toHaveBeenCalled();
    expect(revise).not.toHaveBeenCalled();
  });

  it("shows the previous request separately and requires 5 to 1000 characters for a new one", () => {
    renderList([submission({ adminNote: "Include the timer." })]);
    expect(screen.getByText(m.previousRequest)).toBeTruthy();
    expect(screen.getByText("Include the timer.")).toBeTruthy();
    const note = screen.getByRole("textbox", { name: m.noteLabel }) as HTMLTextAreaElement;
    const button = screen.getByRole("button", { name: m.requestRevision }) as HTMLButtonElement;
    expect(note.value).toBe("");
    expect(note.maxLength).toBe(1000);
    expect(button.disabled).toBe(true);
    expect(button.getAttribute("aria-describedby")).toBe(screen.getByText(m.revisionHint).id);
    fireEvent.change(note, { target: { value: "  time   " } });
    expect(button.disabled).toBe(true);
    expect((screen.getByRole("button", { name: m.approve }) as HTMLButtonElement).disabled).toBe(false);
    fireEvent.change(note, { target: { value: "Timer" } });
    expect(button.disabled).toBe(false);
    fireEvent.change(note, { target: { value: "x".repeat(1000) } });
    expect(button.disabled).toBe(false);
    fireEvent.change(note, { target: { value: "x".repeat(1001) } });
    expect(button.disabled).toBe(true);
  });

  it("requests a revision without rejecting and preserves the note if the report changed", async () => {
    revise.mockResolvedValue({ error: "This submission has changed." });
    renderList([submission({ submittedAt })]);
    const note = screen.getByRole("textbox", { name: m.noteLabel }) as HTMLTextAreaElement;
    const adminNote = "Please include your name.\nKeep the counter visible.";
    fireEvent.change(note, { target: { value: adminNote } });
    fireEvent.click(screen.getByRole("button", { name: m.requestRevision }));
    expect((await screen.findByRole("alert")).textContent).toBe("This submission has changed.");
    expect(note.value).toBe(adminNote);
    expect(revise).toHaveBeenCalledTimes(1);
    expect(Object.fromEntries(revise.mock.calls[0][1])).toEqual({ playerEventId: "row-1", submittedAt, adminNote });
    expect(approve).not.toHaveBeenCalled();
    expect(reject).not.toHaveBeenCalled();
  });

  it("discards an unsent draft when a new report replaces the one under review", () => {
    const { updateQueue } = renderList([submission({ submittedAt })]);
    fireEvent.change(screen.getByRole("textbox"), { target: { value: "Please include your name." } });
    updateQueue([submission({ submittedAt: "2026-03-15T12:15:00.124Z", proof: "Replacement" })]);
    expect(screen.getByText("Replacement")).toBeTruthy();
    expect((screen.getByRole("textbox") as HTMLTextAreaElement).value).toBe("");
    expect((screen.getByRole("button", { name: m.requestRevision }) as HTMLButtonElement).disabled).toBe(true);
  });
});
