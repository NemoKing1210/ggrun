// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";

import { I18nProvider } from "@/lib/i18n/client";
import { getDictionary } from "@/lib/i18n/dictionaries";
import { ToastProvider } from "@/components/ui/toast";
import { createSeasonAction } from "@/lib/modules/season/actions/seasons";
import { routeFromTemplate } from "@/lib/engine/board/route";

import { SeasonCreateModal } from "./SeasonCreateModal";

vi.mock("@/lib/modules/season/actions/seasons", () => ({ createSeasonAction: vi.fn() }));

const t = getDictionary("en");
const cs = t.admin.createSeason;
const createSeason = vi.mocked(createSeasonAction);

const seasons = [
  { id: "s1", title: "Season One", slug: "run-1", route: routeFromTemplate("highlands"), visualTheme: "fantasy" as const, cells: 27 },
  { id: "s2", title: "Season Two", slug: "run-2" },
];

function renderModal() {
  return render(
    <I18nProvider locale="en" t={t}>
      <ToastProvider>
        <SeasonCreateModal seasons={seasons} />
      </ToastProvider>
    </I18nProvider>,
  );
}

/** Opens the modal and returns its dialog element. */
function openModal() {
  renderModal();
  fireEvent.click(screen.getByRole("button", { name: t.admin.overview.newSeason }));
  return screen.getByRole("dialog");
}

function pickPreset(value: "long" | "standard" | "short") {
  fireEvent.change(screen.getByRole("combobox", { name: cs.preset }), { target: { value } });
}

describe("SeasonCreateModal", () => {
  beforeEach(() => {
    createSeason.mockReset();
    createSeason.mockResolvedValue({});
  });

  afterEach(cleanup);

  it("opens the form from its launcher and lists the seasons to clone", () => {
    const dialog = openModal();
    expect(dialog.textContent).toContain(cs.cloneLabel);
    expect(within(dialog).getByPlaceholderText(cs.titlePlaceholder)).toBeTruthy();
    const select = dialog.querySelector('select[name="cloneFrom"]') as HTMLSelectElement;
    expect(Array.from(select.options).map((o) => o.textContent)).toEqual([
      cs.noCloneOption,
      "Season One — run-1",
      "Season Two — run-2",
    ]);
  });

  it("starts a fresh expedition with four equal regions and no short-run options", () => {
    const dialog = openModal();
    const preview = within(screen.getByRole("figure", { name: t.board.routeEditor.preview }));
    expect(screen.getByText(cs.longRunHint)).toBeTruthy();
    expect(preview.getByText(/120 cells/)).toBeTruthy();
    expect(preview.getAllByText(/^Cells /).map((range) => range.textContent))
      .toEqual(["Cells 0–29", "Cells 30–59", "Cells 60–89", "Cells 90–119"]);
    fireEvent.submit(dialog.querySelector("form")!);
    const [, form] = createSeason.mock.calls[0];
    expect(form.get("longRun")).toBe("1");
    expect(form.has("shortRun")).toBe(false);
    expect(form.get("board_visualTheme")).toBe("expedition");
    expect(JSON.parse(String(form.get("board_route")))).toEqual(routeFromTemplate("trail"));
  });

  it("keeps the classic map available without submitting either preset", () => {
    const dialog = openModal();
    pickPreset("standard");
    expect(screen.getByText(cs.standardRunHint)).toBeTruthy();
    expect(within(screen.getByRole("figure", { name: t.board.routeEditor.preview })).getByText(/40 cells/)).toBeTruthy();
    fireEvent.submit(dialog.querySelector("form")!);
    const [, form] = createSeason.mock.calls[0];
    expect(form.has("longRun")).toBe(false);
    expect(form.has("shortRun")).toBe(false);
    expect(form.get("board_visualTheme")).toBe("auto");
  });

  it("previews the short run only on request and keeps the selected route and theme", () => {
    const dialog = openModal();
    const copy = t.board.routeEditor;
    const preview = within(screen.getByRole("figure", { name: copy.preview }));
    expect(screen.queryByText(cs.shortRunHint)).toBeNull();
    fireEvent.click(screen.getByRole("radio", { name: copy.templates.highlands.name }));
    fireEvent.change(screen.getByRole("combobox", { name: t.board.adventure.themeLabel }), { target: { value: "fantasy" } });
    pickPreset("short");
    expect(screen.getByText(cs.shortRunHint)).toBeTruthy();
    expect(preview.getByText(/24 cells/)).toBeTruthy();
    expect(preview.getAllByRole("listitem").at(-1)?.textContent).toMatch(/–23$/);
    fireEvent.submit(dialog.querySelector("form")!);
    const [, form] = createSeason.mock.calls[0];
    expect(form.get("shortRun")).toBe("1");
    expect(form.has("longRun")).toBe(false);
    expect(form.get("board_visualTheme")).toBe("fantasy");
    expect(JSON.parse(String(form.get("board_route")))).toEqual(routeFromTemplate("highlands"));
  });

  it("only submits the two forks with the short run and clears them when it is turned off", () => {
    const dialog = openModal();
    const form = dialog.querySelector("form")!;
    const lane = () => screen.queryByRole("switch", { name: cs.shortRunBypasses });
    expect(lane()).toBeNull();
    pickPreset("short");
    expect(lane()?.getAttribute("aria-checked")).toBe("false");
    fireEvent.click(lane()!);
    expect(new FormData(form).get("shortRunBypasses")).toBe("1");
    pickPreset("long");
    expect(new FormData(form).has("shortRunBypasses")).toBe(false);
    pickPreset("short");
    expect(lane()?.getAttribute("aria-checked")).toBe("false");
    fireEvent.click(lane()!);
    fireEvent.change(form.querySelector('select[name="cloneFrom"]')!, { target: { value: "s1" } });
    expect(lane()).toBeNull();
    expect(new FormData(form).has("shortRunBypasses")).toBe(false);
  });

  it("clears the short run on cloning and keeps it off when returning to a new board", () => {
    const dialog = openModal();
    const form = dialog.querySelector("form")!;
    const clone = form.querySelector('select[name="cloneFrom"]')!;
    const preview = within(screen.getByRole("figure", { name: t.board.routeEditor.preview }));
    pickPreset("short");
    fireEvent.change(clone, { target: { value: "s1" } });
    expect(screen.queryByRole("combobox", { name: cs.preset })).toBeNull();
    expect(preview.getByText(/27 cells/)).toBeTruthy();
    expect(new FormData(form).has("shortRun")).toBe(false);
    expect(new FormData(form).has("longRun")).toBe(false);
    fireEvent.change(clone, { target: { value: "" } });
    expect(preview.getByText(/120 cells/)).toBeTruthy();
    expect(new FormData(form).has("shortRun")).toBe(false);
  });

  it("submits title, derived slug and the picked clone source", async () => {
    const dialog = openModal();
    const title = dialog.querySelector('input[name="title"]') as HTMLInputElement;
    fireEvent.change(title, { target: { value: "Gamma Run" } });
    const clone = dialog.querySelector('select[name="cloneFrom"]') as HTMLSelectElement;
    fireEvent.change(clone, { target: { value: "s2" } });

    fireEvent.submit(dialog.querySelector("form") as HTMLFormElement);

    expect(createSeason).toHaveBeenCalledTimes(1);
    const [, formData] = createSeason.mock.calls[0];
    expect(formData.get("title")).toBe("Gamma Run");
    expect(formData.get("slug")).toBe("gamma-run");
    expect(formData.get("cloneFrom")).toBe("s2");
    expect(formData.has("longRun")).toBe(false);
    expect(formData.has("board_route")).toBe(false);
    expect(formData.has("board_visualTheme")).toBe(false);
  });

  it("previews a cloned board and submits only the visual settings the host overrides", async () => {
    const dialog = openModal();
    const clone = dialog.querySelector('select[name="cloneFrom"]') as HTMLSelectElement;
    fireEvent.change(clone, { target: { value: "s1" } });
    expect((screen.getByRole("radio", { name: t.board.routeEditor.templates.highlands.name }) as HTMLInputElement).checked).toBe(true);
    const preview = within(screen.getByRole("figure", { name: t.board.routeEditor.preview }));
    expect(preview.getByText(t.board.adventure.landscapes.forge)).toBeTruthy();
    expect(preview.getByText(/27 cells/)).toBeTruthy();

    fireEvent.click(screen.getByRole("radio", { name: t.board.routeEditor.templates.waterways.name }));
    fireEvent.submit(dialog.querySelector("form")!);
    const [, form] = createSeason.mock.calls[0];
    expect(JSON.parse(String(form.get("board_route")))).toEqual(routeFromTemplate("waterways"));
    expect(form.has("board_visualTheme")).toBe(false);
  });

  it("reflects the host’s world, biome order, weights and sector length in the new season", () => {
    const dialog = openModal();
    pickPreset("standard");
    const copy = t.board.routeEditor;
    fireEvent.click(screen.getByRole("radio", { name: copy.templates.highlands.name }));
    fireEvent.change(screen.getByRole("combobox", { name: t.board.adventure.themeLabel }), { target: { value: "fantasy" } });
    fireEvent.click(screen.getByText(copy.tune));
    fireEvent.change(screen.getByRole("combobox", { name: copy.stops }), { target: { value: "3" } });
    fireEvent.click(screen.getByRole("button", { name: "Move Dwarven Forge earlier" }));
    fireEvent.change(screen.getByRole("combobox", { name: "Route share for Dwarven Forge" }), { target: { value: "3" } });
    fireEvent.click(screen.getByRole("switch", { name: "Elderwood" }));
    fireEvent.click(screen.getByRole("switch", { name: "Moonlit Mire" }));
    const stops = within(screen.getByRole("figure", { name: copy.preview })).getAllByRole("listitem");
    expect(stops.map((row) => row.textContent)).toEqual(["Dwarven ForgeCells 0–19", "High CitadelCells 20–32", "Moonlit MireCells 33–39"]);
    fireEvent.submit(dialog.querySelector("form")!);
    const [, form] = createSeason.mock.calls[0];
    expect(form.get("board_visualTheme")).toBe("fantasy");
    expect(JSON.parse(String(form.get("board_route")))).toEqual({
      template: "highlands", stopsPerSector: 3, biomes: [{ slot: 1, weight: 3 }, { slot: 3, weight: 2 }, { slot: 2, weight: 1 }],
    });
  });

  it("keeps at least one biome and restores the selected preset", () => {
    openModal();
    fireEvent.click(screen.getByRole("radio", { name: t.board.routeEditor.templates.waterways.name }));
    fireEvent.click(screen.getByText(t.board.routeEditor.tune));
    fireEvent.click(screen.getByRole("switch", { name: "Pine Pass" }));
    fireEvent.click(screen.getByRole("switch", { name: "Lock Gates" }));
    expect((screen.getByRole("switch", { name: "Reed Marsh" }) as HTMLButtonElement).disabled).toBe(true);
    fireEvent.click(screen.getByRole("button", { name: t.board.routeEditor.restore }));
    expect(screen.getByRole("switch", { name: "Lock Gates" }).getAttribute("aria-checked")).toBe("true");
    expect(screen.getByRole("switch", { name: "Pine Pass" }).getAttribute("aria-checked")).toBe("true");
  });

  it("keeps the cloned board and chosen route when the host corrects a rejected slug", async () => {
    createSeason.mockResolvedValueOnce({ error: "Slug already taken" });
    const dialog = openModal();
    const form = dialog.querySelector("form")!;
    const clone = form.querySelector('select[name="cloneFrom"]') as HTMLSelectElement;
    const slug = form.querySelector('input[name="slug"]') as HTMLInputElement;
    const route = screen.getByRole("radio", { name: t.board.routeEditor.templates.waterways.name }) as HTMLInputElement;
    fireEvent.change(clone, { target: { value: "s1" } });
    fireEvent.click(route);
    fireEvent.change(slug, { target: { value: "run-1" } });
    fireEvent.submit(form);
    const alert = await screen.findByRole("alert");
    expect(alert.textContent).toContain("Slug already taken");
    expect(clone.value).toBe("s1");
    expect(route.checked).toBe(true);
    expect(slug.value).toBe("run-1");
    fireEvent.change(slug, { target: { value: "new-run" } });
    fireEvent.submit(form);
    const [, retry] = createSeason.mock.calls[1];
    expect(retry.get("slug")).toBe("new-run");
    expect(retry.get("cloneFrom")).toBe("s1");
    expect(JSON.parse(String(retry.get("board_route")))).toEqual(routeFromTemplate("waterways"));
  });

  it("shows the success message from the server", async () => {
    createSeason.mockResolvedValue({ ok: "Season created" });
    const dialog = openModal();
    fireEvent.submit(dialog.querySelector("form") as HTMLFormElement);
    expect(await screen.findByText("Season created")).not.toBeNull();
    expect(screen.queryByRole("alert")).toBeNull();
  });

  it("disables the submit button and shows the pending glyph while saving", async () => {
    let resolveAction: (value: { ok?: string }) => void = () => {};
    createSeason.mockImplementation(
      () => new Promise<{ ok?: string }>((resolve) => (resolveAction = resolve)),
    );
    const dialog = openModal();
    const submit = dialog.querySelector('button[type="submit"]') as HTMLButtonElement;
    fireEvent.submit(dialog.querySelector("form") as HTMLFormElement);
    await waitFor(() => expect(submit.disabled).toBe(true));
    expect(submit.textContent).toContain("…");
    resolveAction({});
  });
});
