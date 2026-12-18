// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

import { ToastProvider } from "@/components/ui/toast";
import { DEFAULT_SEASON_CONFIG, SeasonConfigSchema } from "@/lib/engine";
import { I18nProvider } from "@/lib/i18n/client";
import { getDictionary } from "@/lib/i18n/dictionaries";
import { format } from "@/lib/i18n/format";
import { parseSeasonSettingsForm } from "@/lib/modules/season/actions/seasons/form";
import { LONG_RUN_PRESET } from "@/lib/modules/season/long-run";
import SeasonSettingsForm from "./SeasonSettingsForm";

const save = vi.hoisted(() => vi.fn(async (_previous: unknown, _data: FormData) => ({})));
vi.mock("@/lib/modules/season/actions/seasons", () => ({ updateSeasonSettingsAction: save }));
vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh: vi.fn() }) }));

const t = getDictionary("en");
const labels = t.admin.settings;

function show(stage: "dice" | "board", enabled = false, seasonStatus = "active", longRun = false) {
  const config = longRun ? SeasonConfigSchema.parse(LONG_RUN_PRESET) : structuredClone(DEFAULT_SEASON_CONFIG);
  config.rerolls.allowed = false;
  config.rerolls.requireApproval = false;
  if (enabled) {
    config.moderation.completionRequireApproval = true;
    config.board.bypasses = true;
    config.rerolls.technicalReplacements = true;
  }
  render(
    <I18nProvider locale="en" t={t}>
      <ToastProvider>
        <SeasonSettingsForm seasonId="s" initialConfig={config} initialRulesMd={null}
          initialCatalog={[]} ieeCatalog={{ options: [] }} initialStage={stage} seasonStatus={seasonStatus} />
      </ToastProvider>
    </I18nProvider>,
  );
}

const control = (name: string) => screen.getByRole("switch", { name });
const sizeSlider = () => screen.getByRole("slider", { name: (name) => name.includes(labels.boardSizeLabel) });
async function submit(control: HTMLElement) {
  fireEvent.submit(control.closest("form")!);
  await waitFor(() => expect(save).toHaveBeenCalledOnce());
  return SeasonConfigSchema.parse(parseSeasonSettingsForm(save.mock.calls[0]![1]).config);
}

afterEach(() => {
  cleanup();
  save.mockClear();
  window.localStorage.clear();
});

describe("season wizard opt-ins", () => {
  it("previews the actual fork ranges on a draft and saves a 200-cell configuration across tabs", async () => {
    show("board", false, "draft", true);
    expect(screen.getByText(format(labels.forksPreview, { count: 8 }))).toBeTruthy();
    expect(control(labels.forksLabel).getAttribute("aria-checked")).toBe("true");
    const size = sizeSlider();
    expect(size.getAttribute("max")).toBe("200");
    expect((size as HTMLInputElement).value).toBe("120");
    fireEvent.change(size, { target: { value: "200" } });
    fireEvent.click(screen.getByText(format(labels.forksPreview, { count: 13 })));
    const rows = screen.getAllByRole("row");
    expect(rows).toHaveLength(14);
    expect(Array.from(rows[1].children, (v) => v.textContent)).toEqual(["2", "3–6", "7–8", "9"]);
    expect(Array.from(rows.at(-1)!.children, (v) => v.textContent)).toEqual(["182", "183–186", "187–188", "189"]);
    fireEvent.click(screen.getByText(labels.tabs.dice));
    const swap = await screen.findByRole("switch", { name: labels.technicalReplacementsLabel });
    const cfg = await submit(swap);
    expect(cfg.board).toMatchObject({ size: 200, loop: false, crossroads: true });
    expect(cfg.board.bypasses).toBeFalsy();
  });

  it("prevents a draft from combining forks with loops, legacy bypasses or an undersized map", async () => {
    show("board", false, "draft");
    const forks = control(labels.forksLabel);
    const loop = control(labels.loopLabel);
    const bypass = control(labels.bypassesLabel);
    fireEvent.click(bypass);
    expect(forks.hasAttribute("disabled")).toBe(true);
    fireEvent.click(bypass);
    fireEvent.click(loop);
    expect(forks.hasAttribute("disabled")).toBe(true);
    fireEvent.click(loop);
    fireEvent.change(sizeSlider(), { target: { value: "10" } });
    expect(forks.hasAttribute("disabled")).toBe(true);
    fireEvent.change(sizeSlider(), { target: { value: "40" } });
    fireEvent.click(forks);
    expect(screen.getByText(labels.forksRegenerate)).toBeTruthy();
    expect(loop.hasAttribute("disabled")).toBe(true);
    expect(bypass.hasAttribute("disabled")).toBe(true);
    fireEvent.click(forks);
    expect(screen.queryByText(labels.forksRegenerate)).toBeNull();
    expect(bypass.hasAttribute("disabled")).toBe(false);
    expect((await submit(forks)).board).not.toHaveProperty("crossroads");
  });

  it("keeps the fork geometry fixed when a paused run's board settings are reset", async () => {
    show("board", false, "paused", true);
    expect(control(labels.forksLabel).hasAttribute("disabled")).toBe(true);
    expect(sizeSlider().hasAttribute("disabled")).toBe(true);
    expect(screen.getByText(labels.forksLocked)).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: labels.resetStage }));
    fireEvent.click(screen.getByRole("button", { name: labels.resetStageArmed }));
    const cfg = await submit(control(labels.forksLabel));
    expect(cfg.board).toMatchObject({ size: 120, loop: false, crossroads: true });
  });

  it("saves technical replacements independently of ordinary rerolls and carries the choice across tabs", async () => {
    show("dice");
    const swap = control(labels.technicalReplacementsLabel);
    expect(swap.getAttribute("aria-checked")).toBe("false");
    fireEvent.click(swap);
    fireEvent.click(screen.getByText(labels.tabs.board));
    const lane = await screen.findByRole("switch", { name: labels.bypassesLabel });
    expect(control(labels.forksLabel).hasAttribute("disabled")).toBe(true);
    expect(lane.getAttribute("aria-checked")).toBe("false");
    fireEvent.click(lane);
    expect(screen.getByText(labels.bypassesSetup)).toBeTruthy();
    expect(screen.getByText(format(labels.bypassesRanges, { ranges: "1–5 · 7–11 · 19–23 · 31–35" }))).toBeTruthy();
    expect(screen.getByText(labels.bypassesRegenerate)).toBeTruthy();
    expect(control(labels.regenerateLabel).getAttribute("aria-checked")).toBe("false");
    const cfg = await submit(lane);
    expect(cfg.rerolls).toMatchObject({ technicalReplacements: true, allowed: false, requireApproval: false });
    expect(cfg.board).toMatchObject({ loop: false, bypasses: true });
  });

  it("keeps the bypass setting dormant on a loop and saves the technical option from another stage", async () => {
    show("board", true);
    fireEvent.click(control(labels.loopLabel));
    const lane = control(labels.bypassesLabel);
    expect(lane.hasAttribute("disabled")).toBe(true);
    expect(screen.getByText(labels.bypassesLoop)).toBeTruthy();
    expect(screen.queryByText(labels.bypassesSetup)).toBeNull();
    const cfg = await submit(lane);
    expect(cfg.board).toMatchObject({ loop: true, bypasses: true });
    expect(cfg.moderation.completionRequireApproval).toBe(true);
    expect(cfg.rerolls.technicalReplacements).toBe(true);
  });

  it("can turn both settings off again", async () => {
    show("board", true);
    fireEvent.click(control(labels.bypassesLabel));
    fireEvent.click(screen.getByText(labels.tabs.dice));
    const swap = await screen.findByRole("switch", { name: labels.technicalReplacementsLabel });
    fireEvent.click(swap);
    const cfg = await submit(swap);
    expect(cfg.board).not.toHaveProperty("bypasses");
    expect(cfg.rerolls).not.toHaveProperty("technicalReplacements");
  });
});
