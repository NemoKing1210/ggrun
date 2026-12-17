// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { routeFromTemplate } from "@/lib/engine/board/route";
import { DEFAULT_SEASON_CONFIG } from "@/lib/engine/config/defaults";
import type { BoardRoute } from "@/lib/engine/types/board";
import { I18nProvider } from "@/lib/i18n/client";
import { getDictionary } from "@/lib/i18n/dictionaries";
import { updateSeasonSettingsAction } from "@/lib/modules/season/actions/seasons";
import { ToastProvider } from "@/components/ui/toast";
import SeasonSettingsForm from "./SeasonSettingsForm";

vi.mock("@/lib/modules/season/actions/seasons", () => ({ updateSeasonSettingsAction: vi.fn() }));
vi.mock("next/navigation", () => ({ useRouter: () => ({ push: vi.fn() }) }));

const t = getDictionary("en");
const save = vi.mocked(updateSeasonSettingsAction);
function editor(route?: BoardRoute) {
  save.mockResolvedValue({});
  const config = { ...DEFAULT_SEASON_CONFIG, board: { ...DEFAULT_SEASON_CONFIG.board, route } };
  render(<I18nProvider locale="en" t={t}><ToastProvider>
    <SeasonSettingsForm seasonId="test-season" initialConfig={config} initialRulesMd={null}
      ieeCatalog={{ options: [] }} initialCatalog={[]} initialStage="board" />
  </ToastProvider></I18nProvider>);
}
afterEach(() => { cleanup(); save.mockReset(); localStorage.clear(); });

describe("board route in the season wizard", () => {
  it("restores the original landmark positions on a paused run without losing unrelated changes", async () => {
    save.mockResolvedValue({});
    const config = { ...DEFAULT_SEASON_CONFIG, board: { ...DEFAULT_SEASON_CONFIG.board, size: 24, loop: false },
      iee: { ...DEFAULT_SEASON_CONFIG.iee, enabled: true, expedition: { bridge: "craft", target: 2 } } };
    render(<I18nProvider locale="en" t={t}><ToastProvider>
      <SeasonSettingsForm seasonId="test-season" seasonStatus="paused" initialConfig={config} initialRulesMd={null}
        ieeCatalog={{ options: [] }} initialCatalog={[]} initialStage="board" />
    </ToastProvider></I18nProvider>);
    fireEvent.change(screen.getByLabelText(t.board.adventure.themeLabel), { target: { value: "fantasy" } });
    fireEvent.change(screen.getByRole("slider", { name: (name) => name.includes(t.admin.settings.boardSizeLabel) }), { target: { value: 40 } });
    const submit = screen.getByRole("button", { name: t.admin.settings.saveButton }) as HTMLButtonElement;
    expect(submit.disabled).toBe(true);
    expect(screen.getByRole("alert").textContent).toContain(t.core.errors.adminExpeditionLocked);
    fireEvent.click(screen.getByRole("button", { name: t.admin.settings.restoreExpedition }));
    fireEvent.click(submit);
    await waitFor(() => expect(save).toHaveBeenCalledOnce());
    const data = save.mock.calls[0][1];
    expect(data.get("board_size")).toBe("24");
    expect(data.get("board_visualTheme")).toBe("fantasy");
    expect(JSON.parse(String(data.get("iee"))).expedition).toEqual(config.iee.expedition);
  });

  it("offers to restore an active chapter route before saving other edits", async () => {
    save.mockResolvedValue({});
    const config = { ...DEFAULT_SEASON_CONFIG, board: { ...DEFAULT_SEASON_CONFIG.board, route: routeFromTemplate("highlands") },
      iee: { ...DEFAULT_SEASON_CONFIG.iee, enabled: true, milestones: true, routeChapters: true } };
    render(<I18nProvider locale="en" t={t}><ToastProvider>
      <SeasonSettingsForm seasonId="test-season" seasonStatus="active" initialConfig={config} initialRulesMd={null}
        ieeCatalog={{ options: [] }} initialCatalog={[]} initialStage="board" />
    </ToastProvider></I18nProvider>);
    fireEvent.change(screen.getByLabelText(t.board.adventure.themeLabel), { target: { value: "fantasy" } });
    fireEvent.click(screen.getByRole("radio", { name: t.board.routeEditor.templates.trail.name }));
    const submit = screen.getByRole("button", { name: t.admin.settings.saveButton }) as HTMLButtonElement;
    expect(submit.disabled).toBe(true);
    expect(screen.getByRole("alert").textContent).toContain(t.core.errors.adminChaptersLocked);
    fireEvent.click(screen.getByRole("button", { name: t.admin.settings.restoreChapters }));
    expect(submit.disabled).toBe(false);
    fireEvent.click(submit);
    await waitFor(() => expect(save).toHaveBeenCalledOnce());
    const form = save.mock.calls[0][1];
    expect(JSON.parse(String(form.get("board_route")))).toEqual(config.board.route);
    expect(form.get("board_visualTheme")).toBe("fantasy");
    expect(JSON.parse(String(form.get("iee"))).routeChapters).toBe(true);
  });
  it("can apply the grand tour directly to a season with legacy sector boundaries", async () => {
    editor();
    const tour = screen.getByRole("radio", { name: t.board.routeEditor.templates.trail.name }) as HTMLInputElement;
    expect(tour.checked).toBe(false);
    fireEvent.click(tour);
    expect(tour.checked).toBe(true);
    fireEvent.click(screen.getByRole("button", { name: t.admin.settings.saveButton }));
    await waitFor(() => expect(save).toHaveBeenCalledOnce());
    expect(JSON.parse(String(save.mock.calls[0][1].get("board_route")))).toEqual(routeFromTemplate("trail"));
  });

  it("retains a route across stages and previews the new automatic setting after a game template changes", async () => {
    editor();
    fireEvent.click(screen.getByRole("radio", { name: t.board.routeEditor.templates.waterways.name }));
    fireEvent.click(screen.getByText(t.admin.settings.tabs.templates, { selector: "button" }));
    fireEvent.click(screen.getByRole("button", { name: /Fantasy.*Swords, sorcery/ }));
    fireEvent.click(screen.getByText(t.admin.settings.tabs.board, { selector: "button" }));
    const preview = within(screen.getByRole("figure", { name: t.board.routeEditor.preview }));
    expect(preview.getByText("Moonlit Mire")).toBeTruthy();
    expect((screen.getByRole("radio", { name: t.board.routeEditor.templates.waterways.name }) as HTMLInputElement).checked).toBe(true);
    fireEvent.click(screen.getByText(t.admin.settings.tabs.dice, { selector: "button" }));
    fireEvent.click(screen.getByRole("button", { name: t.admin.settings.saveButton }));
    await waitFor(() => expect(save).toHaveBeenCalledOnce());
    const [, form] = save.mock.calls[0];
    expect(form.get("gamePool_templateId")).toBe("fantasy");
    expect(form.get("board_visualTheme")).toBe("auto");
    expect(JSON.parse(String(form.get("board_route")))).toEqual(routeFromTemplate("waterways"));
  });

  it("clears a persisted custom route when the board stage is explicitly reset", async () => {
    editor(routeFromTemplate("highlands"));
    fireEvent.click(screen.getByRole("button", { name: t.admin.settings.resetStage }));
    fireEvent.click(screen.getByRole("button", { name: t.admin.settings.resetStageArmed }));
    fireEvent.click(screen.getByRole("button", { name: t.admin.settings.saveButton }));
    await waitFor(() => expect(save).toHaveBeenCalledOnce());
    expect(JSON.parse(String(save.mock.calls[0][1].get("board_route")))).toEqual(routeFromTemplate("trail"));
  });
});
