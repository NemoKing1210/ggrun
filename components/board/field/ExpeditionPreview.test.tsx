// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { SeasonConfigSchema } from "@/lib/engine/config";
import { I18nProvider } from "@/lib/i18n/client";
import { getDictionary } from "@/lib/i18n/dictionaries";
import { format } from "@/lib/i18n/format";
import { generateBoardCells } from "@/lib/modules/catalog/pool/board-generator";
import { LONG_RUN_PRESET } from "@/lib/modules/season/long-run";
import { cellGuideSettings } from "../cell-guide";
import { ExpeditionPreview } from "./ExpeditionPreview";
import { passRules } from "./plan";

const t = getDictionary("en");
const { forks, field, adventure } = t.board;
const config = SeasonConfigSchema.parse(LONG_RUN_PRESET);

function preview() {
  const view = render(
    <I18nProvider locale="en" t={t}>
      <ExpeditionPreview cells={generateBoardCells(config, () => 0.5)} settings={cellGuideSettings(config)}
        rules={passRules(config)} route={config.board.route} />
    </I18nProvider>,
  );
  const button = (selector: string) => view.container.querySelector<HTMLButtonElement>(selector)!;
  return {
    stop: (n: number) => button(`[data-map-stop="${n}"]`),
    roll: (n: number) => button(`[data-roll="${n}"]`),
    lane: (short: boolean) => button(`button[data-short="${short}"]`),
    here: () => button('[data-here="true"] button').getAttribute("data-map-stop"),
  };
}

afterEach(cleanup);

describe("expedition preview", () => {
  it("keeps numbers clear and reveals the cost on demand or at close zoom", () => {
    const { stop } = preview();
    const trap = stop(7);
    expect(trap.textContent).toBe("7");
    expect(trap.getAttribute("aria-label")).toContain(format(adventure.walk, { n: -1 }));
    fireEvent.focus(trap);
    expect(within(trap).getByText("-1")).toBeTruthy();
    fireEvent.blur(trap);
    expect(within(trap).queryByText("-1")).toBeNull();
    fireEvent.pointerEnter(stop(3));
    expect(within(stop(3)).getByText("+3")).toBeTruthy();
    fireEvent.pointerLeave(stop(3));
    expect(stop(3).textContent).toBe("3");
    fireEvent.click(screen.getByRole("button", { name: field.large }));
    expect(within(trap).getByText("-1")).toBeTruthy();
    expect(within(stop(3)).getByText("+3")).toBeTruthy();
  });

  it("compares both roads and follows a shortcut through a penalty and the merge", () => {
    const { stop, roll, lane, here } = preview();
    expect(roll(3).textContent).toBe("3#3");
    expect(stop(3).title).toContain(forks.main);
    expect(stop(7).title).toContain(forks.short);
    fireEvent.click(lane(true));
    expect([...document.querySelectorAll("button[data-roll]")].map(b => b.getAttribute("data-roll")))
      .toEqual(["1", "2", "3", "4", "5", "6"]);
    expect(roll(3).textContent).toBe("3#2");
    expect(roll(5).textContent).toBe("5#9");
    fireEvent.click(roll(3));
    expect(here()).toBe("2");
    expect(screen.getByText(format(field.via, { cells: "#7" }))).toBeTruthy();
    fireEvent.click(lane(true));
    fireEvent.click(roll(2));
    expect(here()).toBe("8");
    expect(lane(true)).toBeNull();
    fireEvent.click(roll(1));
    expect(here()).toBe("9");
    // Three bonus points from #9 are spent only once.
    expect(roll(1).textContent).toBe("1#13");
    fireEvent.click(screen.getByRole("button", { name: forks.start }));
    expect(here()).toBe("0");
    expect(roll(1).textContent).toBe("1#1");
  });

  it("lets a visitor rehearse from a cell, mark a goal and inspect a region without saving a season goal", () => {
    const { stop, here, lane } = preview();
    fireEvent.click(stop(17));
    fireEvent.click(screen.getByText(format(forks.planFrom, { n: 17 })));
    expect(here()).toBe("17");
    fireEvent.click(stop(22));
    fireEvent.click(screen.getByText(field.set));
    expect(screen.getByText(forks.offRoute)).toBeTruthy();
    fireEvent.click(lane(true));
    expect(screen.getByText(format(field.distance, { n: 1 }))).toBeTruthy();
    const name = adventure.landscapes.wetlands;
    fireEvent.click(screen.getByLabelText(format(t.board.reference.landmarkButton, { name })));
    expect(within(screen.getByRole("dialog", { name })).getByText(t.board.reference.landscapes.wetlands)).toBeTruthy();
    expect(window.localStorage.length).toBe(0);
  });
});
