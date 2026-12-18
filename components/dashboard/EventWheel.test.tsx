// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { I18nProvider } from "@/lib/i18n/client";
import { getDictionary } from "@/lib/i18n/dictionaries";
import type { EventWheelState } from "@/lib/modules/game/service/event-wheel";
import { EventWheel } from "./EventWheel";

const spin = vi.hoisted(() => vi.fn());
vi.mock("@/lib/modules/game/actions/event-wheel", () => ({ spinEventWheelAction: spin }));

const t = getDictionary("en");
const labels = t.iee.eventWheel;
const offer: EventWheelState = {
  status: "ready", slot: 1, token: "my-offer", points: 2,
  options: [
    { key: "wheel_postcard", title: "Postcard", descriptionMd: "Find a scenic view." },
    { key: "wheel_trailer", title: "Trailer", descriptionMd: "Pitch a two-line trailer." },
  ],
};
const success = { ok: true, key: "wheel_trailer", id: "new-event" };
const button = (name: string) => screen.getByRole("button", { name });
function view(wheel = offer, earnsStop = true) {
  return <I18nProvider t={t} locale="en">
    <EventWheel wheel={wheel} theme="expedition" earnsStop={earnsStop} />
  </I18nProvider>;
}
function open() {
  const trigger = button(labels.title);
  trigger.focus();
  fireEvent.click(trigger);
  return within(screen.getByRole("dialog", { name: labels.title }));
}

beforeEach(() => {
  vi.useFakeTimers();
  spin.mockReset().mockResolvedValue(success);
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

describe("EventWheel", () => {
  it.each(["claimed", "need_pass", "pending"] as const)("previews tasks and explains a %s wheel without a draw", (status) => {
    render(view({ ...offer, status, token: "", slot: status === "need_pass" ? null : 1 }, false));
    const modal = open();
    expect(modal.getByText(labels[status])).toBeTruthy();
    expect(modal.getByText("Postcard")).toBeTruthy();
    expect(modal.queryByRole("button", { name: labels.spin })).toBeNull();
    expect(modal.queryByText(/\+1 stop/)).toBeNull();
    expect(!!modal.queryByRole("link", { name: labels.toTask })).toBe(status === "pending");
    expect(spin).not.toHaveBeenCalled();
  });

  it("only sends the offer token once, keeps the server's winning sector across refresh and restores focus", async () => {
    const page = render(view());
    const modal = open();
    expect(modal.getByText(t.board.adventure.landscapes.quarry)).toBeTruthy();
    expect(modal.getByText(/Proof required · no deadline/)).toBeTruthy();
    expect(modal.getByText(/\+2 pts · \+1 stop/)).toBeTruthy();
    expect(modal.getAllByRole("listitem").map((li) => li.textContent)).toEqual(["Postcard", "Trailer"]);
    const trigger = button(labels.spin);
    let resolve!: (value: typeof success) => void;
    spin.mockReturnValueOnce(new Promise((done) => { resolve = done; }));
    fireEvent.click(trigger);
    fireEvent.click(trigger);
    expect(spin).toHaveBeenCalledExactlyOnceWith("my-offer");
    page.rerender(view({ ...offer, token: "", status: "pending", options: [offer.options[0]] }));
    await act(async () => resolve(success));
    expect(modal.queryByText("Pitch a two-line trailer.")).toBeNull();
    fireEvent.click(button(labels.reveal));
    expect(modal.getByRole("status").textContent).toContain("Pitch a two-line trailer.");
    expect(modal.getByRole("link", { name: labels.toTask }).getAttribute("href")).toBe("#hq-challenges");
    fireEvent.keyDown(window, { key: "Escape" });
    act(() => vi.runOnlyPendingTimers());
    expect(document.activeElement).toBe(button(labels.title));
    expect(open().getByText(labels.pending)).toBeTruthy();
    expect(screen.queryByRole("button", { name: labels.spin })).toBeNull();
  });

  it("reveals the winner after spinning and prevents another spin during a delayed refresh", async () => {
    render(view());
    open();
    await act(async () => { fireEvent.click(button(labels.spin)); });
    act(() => vi.runOnlyPendingTimers());
    expect(screen.getByRole("status").textContent).toContain("Trailer");
    fireEvent.click(button(t.core.dashboard.close));
    act(() => vi.runOnlyPendingTimers());
    expect(open().queryByRole("button", { name: labels.spin })).toBeNull();
    expect(spin).toHaveBeenCalledOnce();
  });

  it("shows a confirmed assignment immediately with reduced motion", async () => {
    vi.stubGlobal("matchMedia", () => ({ matches: true }));
    render(view());
    const modal = open();
    await act(async () => { fireEvent.click(button(labels.spin)); });
    expect(modal.getByRole("status").textContent).toContain("Pitch a two-line trailer.");
    expect(modal.queryByRole("button", { name: labels.reveal })).toBeNull();
    fireEvent.click(modal.getByRole("link", { name: labels.toTask }));
    act(() => vi.runOnlyPendingTimers());
    expect(screen.queryByRole("dialog")).toBeNull();
  });

  it("never fabricates a winner if the server refuses a stale draw, loses connection or returns an unknown key", async () => {
    spin.mockResolvedValueOnce({ ok: false, error: "Out of date" })
      .mockRejectedValueOnce(new Error("offline"))
      .mockResolvedValueOnce({ ...success, key: "gone" });
    render(view());
    const modal = open();
    for (const message of ["Out of date", labels.error, labels.error]) {
      await act(async () => { fireEvent.click(button(labels.spin)); });
      expect(modal.getByRole("alert").textContent).toBe(message);
      expect(modal.queryByRole("status")).toBeNull();
    }
  });
});
