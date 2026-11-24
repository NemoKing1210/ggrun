import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

/**
 * "Why does Reroll on the dashboard reroll the move's dice, not the game?"
 *
 * It never did — the server moves nobody on a reroll; it swaps the game, or
 * files a request for a judge. But the reroll form shared `resolveAction`'s
 * action state with pass and drop. Preserve the distinction when wiring either
 * form: only a confirmed pass or drop can bring back a turn for the map.
 */
const text = fs.readFileSync(path.join(process.cwd(), "components/dashboard/RollCard.tsx"), "utf8");

describe("the dashboard reroll", () => {
  it("has an action state of its own", () => {
    expect(text).toMatch(/const \[rerollState, rerollFormAction, rerollPending\] = useActionState\(resolveAction/);
  });

  it("submits through it, not through the pass/drop state that throws the dice", () => {
    const modal = text.slice(text.indexOf('<Modal open={modal === "reroll"'));
    const form = modal.slice(0, modal.indexOf("</form>"));
    expect(form).toMatch(/<form action=\{rerollFormAction\}/);
    expect(form).not.toMatch(/resolveFormAction|resolvePending/);
  });
});
