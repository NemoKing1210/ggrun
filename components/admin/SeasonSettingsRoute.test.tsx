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
