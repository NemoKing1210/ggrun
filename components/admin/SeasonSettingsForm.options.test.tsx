// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

import { ToastProvider } from "@/components/ui/toast";
import { DEFAULT_SEASON_CONFIG, SeasonConfigSchema } from "@/lib/engine";
import { I18nProvider } from "@/lib/i18n/client";
import { getDictionary } from "@/lib/i18n/dictionaries";
import { format } from "@/lib/i18n/format";
import { parseSeasonSettingsForm } from "@/lib/modules/season/actions/seasons/form";
import SeasonSettingsForm from "./SeasonSettingsForm";

const save = vi.hoisted(() => vi.fn(async (_previous: unknown, _data: FormData) => ({})));
vi.mock("@/lib/modules/season/actions/seasons", () => ({ updateSeasonSettingsAction: save }));
vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh: vi.fn() }) }));

const t = getDictionary("en");
const labels = t.admin.settings;

function show(stage: "dice" | "board", enabled = false) {
  const config = structuredClone(DEFAULT_SEASON_CONFIG);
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
          initialCatalog={[]} ieeCatalog={{ options: [] }} initialStage={stage} seasonStatus="active" />
      </ToastProvider>
    </I18nProvider>,
  );
}

const control = (name: string) => screen.getByRole("switch", { name });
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
  it("saves technical replacements independently of ordinary rerolls and carries the choice across tabs", async () => {
    show("dice");
    const swap = control(labels.technicalReplacementsLabel);
    expect(swap.getAttribute("aria-checked")).toBe("false");
    fireEvent.click(swap);
    fireEvent.click(screen.getByText(labels.tabs.board));
    const lane = await screen.findByRole("switch", { name: labels.bypassesLabel });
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
