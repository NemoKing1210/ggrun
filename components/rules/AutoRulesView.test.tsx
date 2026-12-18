import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";

import type { Season } from "@/db/schema";
import { DEFAULT_SEASON_CONFIG, type SeasonConfig } from "@/lib/engine";
import type { Locale } from "@/lib/i18n/config";
import { I18nProvider } from "@/lib/i18n/client";
import { getDictionary } from "@/lib/i18n/dictionaries";
import { format } from "@/lib/i18n/format";

import { AutoRulesView } from "./AutoRulesView";

const season: Season = {
  id: "s1",
  slug: "run-1",
  title: "Run One",
  status: "active",
  config: {},
  rulesMd: null,
  startedAt: null,
  finishedAt: null,
  createdBy: null,
  createdAt: new Date("2025-01-01T00:00:00.000Z"),
};

const config = (points: Partial<SeasonConfig["points"]>, dropStreakMultiplier = true): SeasonConfig => ({
  ...DEFAULT_SEASON_CONFIG,
  dice: { ...DEFAULT_SEASON_CONFIG.dice, dropStreakMultiplier },
  points: { ...DEFAULT_SEASON_CONFIG.points, ...points },
});

const render = (cfg: SeasonConfig, locale: Locale = "en") => {
  const t = getDictionary(locale);
  return renderToStaticMarkup(
    <I18nProvider locale={locale} t={t}>
      <AutoRulesView season={season} config={cfg} t={t} locale={locale} entries={{}} pool={{}} />
    </I18nProvider>,
  );
};

describe("AutoRulesView — optional replacements and bypasses", () => {
  it.each(["en", "ru", "uk"] as const)("puts the turn and the seasonal reroll allowance before detailed rules in %s", (locale) => {
    const cfg = config({});
    const rt = getDictionary(locale).rules;
    cfg.moderation = { completionRequireApproval: true };
    cfg.rerolls = { allowed: true, requireApproval: true, limitPerGame: 3 };
    const html = render(cfg, locale);
    for (const text of [rt.draw, rt.pass, rt.drop, rt.moderation, rt.swapApproval, rt.swap, format(rt.rerollsOn, { limit: 3 })]) {
      expect(html).toContain(text);
      expect(html.indexOf(text)).toBeLessThan(html.indexOf(rt.tocTitle));
    }
    expect(html).not.toContain(rt.rerollsOff);
    cfg.rerolls.requireApproval = false;
    cfg.moderation.completionRequireApproval = false;
    const instant = render(cfg, locale);
    expect(instant).toContain(rt.swap);
    expect(instant).not.toContain(rt.swapApproval);
    expect(instant).not.toContain(rt.moderation);
    cfg.rerolls.limitPerGame = 0;
    const disabled = render(cfg, locale);
    expect(disabled).toContain(rt.rerollsOff);
    expect(disabled).not.toContain(rt.swap);
  });

  it.each(["en", "ru", "uk"] as const)("explains real road choices separately from temporary bypasses in %s", (locale) => {
    const cfg = config({});
    const t = getDictionary(locale);
    cfg.board = { ...cfg.board, crossroads: true };
    cfg.iee = { ...cfg.iee, enabled: true, tacticalStops: true };
    const html = render(cfg, locale);
    expect(html).toContain(t.board.forks.rules);
    expect(html).toContain(t.board.forks.exclusive);
    expect(html).not.toContain(t.rules.bypassesRule);
  });

  it.each(["en", "ru", "uk"] as const)("explains free replacements even with regular rerolls disabled in %s", (locale) => {
    const cfg = config({});
    const rules = getDictionary(locale).rules;
    cfg.rerolls = { ...cfg.rerolls, allowed: false, requireApproval: false };
    expect(render(cfg, locale)).not.toContain(rules.technicalReplacementsRule);
    cfg.rerolls.technicalReplacements = true;
    const html = render(cfg, locale);
    expect(html).toContain(rules.rerollsOff);
    expect(html).toContain(rules.technicalReplacementsRule);
  });

  it("shows path conditions only on an opted-in linear board, including the stop restriction when relevant", () => {
    const cfg = config({});
    const rules = getDictionary("ru").rules;
    expect(render(cfg, "ru")).not.toContain(rules.bypassesRule);
    cfg.board = { ...cfg.board, bypasses: true };
    const html = render(cfg, "ru");
    expect(html).toContain(rules.bypassesRule);
    expect(html).toContain(rules.bypassesWhen);
    expect(html).not.toContain(rules.bypassesStop);
    cfg.iee = { ...cfg.iee, enabled: true, tacticalStops: true };
    expect(render(cfg, "ru")).toContain(rules.bypassesStop);
    cfg.board.loop = true;
    expect(render(cfg, "ru")).not.toContain(rules.bypassesRule);
  });
});

describe("AutoRulesView — team events", () => {
  it.each(["en", "ru", "uk"] as const)("shows only the enabled sites and actual goal in %s even with no ordinary pool", (locale) => {
    const cfg = config({});
    const t = getDictionary(locale);
    cfg.board = { ...cfg.board, size: 24, loop: false };
    cfg.iee = { ...cfg.iee, enabled: true, events: [], expedition: { observatory: "stars", target: 4 } };
    const html = render(cfg, locale);
    expect(html).toContain(format(t.rules.expeditionSite, { position: 15, name: t.board.expedition.observatory.name }));
    expect(html).toContain(format(t.rules.expeditionRule, { target: 4 }));
    expect(html).not.toContain(t.board.expedition.bridge.name);
    cfg.board.loop = true;
    expect(render(cfg, locale)).not.toContain(t.board.expedition.heading);
  });
});

describe("AutoRulesView — opening challenge", () => {
  it.each(["en", "ru", "uk"] as const)("names each actual chapter and its preferred track in %s", (locale) => {
    const cfg = config({});
    const t = getDictionary(locale);
    cfg.iee = { ...cfg.iee, enabled: true, milestones: true };
    cfg.board = { ...cfg.board, size: 40, visualTheme: "fantasy" };
    expect(render(cfg, locale)).not.toContain(t.rules.ieeChapters);
    cfg.iee.routeChapters = true;
    const html = render(cfg, locale);
    expect(html).toContain(t.rules.ieeChapters);
    expect(html).toContain("11, 22, 34");
    expect(html).toContain(t.board.adventure.landscapes.forge);
    expect(html).toContain(t.iee.challengeTracks.mastery);
    expect(html).not.toContain(t.board.adventure.landscapes.elderwood);
  });
  it("explains the shared goal on both layouts and the stop on linear boards", () => {
    const cfg = config({});
    cfg.iee = { ...cfg.iee, enabled: true, tacticalStops: true, lighthouse: true };
    const { rule, lighthouseRule } = getDictionary("ru").iee.stops;
    expect(render(cfg, "ru")).toContain(rule);
    cfg.board = { ...cfg.board, loop: true };
    expect(render(cfg, "ru")).not.toContain(rule);
    expect(render(cfg, "ru")).toContain(lighthouseRule);
    cfg.iee.enabled = false;
    expect(render(cfg, "ru")).not.toContain(lighthouseRule);
  });

  it("lists only reachable checkpoints for linear boards", () => {
    const cfg = config({});
    cfg.iee = { ...cfg.iee, enabled: true, milestones: true };
    cfg.board = { ...cfg.board, size: 19 };
    expect(render(cfg)).toContain("Checkpoints at 6, 12 count once");
    cfg.board.loop = true;
    expect(render(cfg)).not.toContain("Checkpoints at");
  });

  it("explains the timer even for seasons without a wheel catalog", () => {
    const cfg = config({});
    cfg.iee = { ...cfg.iee, enabled: true, challengeOnFirstRoll: true, events: ["photo"] };
    const hint = getDictionary("ru").rules.ieeFirstRoll;
    expect(render(cfg, "ru")).toContain(hint);
    for (const change of [{ enabled: false }, { challengeOnFirstRoll: false }, { events: [] }]) {
      expect(render({ ...cfg, iee: { ...cfg.iee, ...change } }, "ru")).not.toContain(hint);
    }
  });
});

/**
 * Points ride on the move both ways — a pass goes further forward, a drop
 * further back (`resolveMovement`). The page used to promise the forward half
 * only (owner's call, 2026-10-09: keep the rule, tell it right).
 */
describe("AutoRulesView — points and movement", () => {
  it("says points lengthen the move both ways, and are spent when the season spends them", () => {
    const html = render(config({ bonusAddsToRollOnPass: true, resetBalanceAfterUse: true }));
    expect(html).toContain("pass → + dice + pts");
    expect(html).toContain("drop → − dice × (streak + 1) − pts");
    expect(html).toContain("Drops in a row multiply the step back: dice sum × (drops in a row + 1).");
    expect(html).toContain("Points add to the step both ways: further forward on a pass, further back on a drop.");
    expect(html).toContain("points ride on your next move and are spent on it");
    expect(html).toContain("spent on the move");
    expect(html).not.toMatch(/augments|no bonus|retain/);
  });

  it("points the season keeps ride on every move", () => {
    const html = render(config({ bonusAddsToRollOnPass: true, resetBalanceAfterUse: false }));
    expect(html).toContain("points ride on every move and stay");
    expect(html).toContain(">kept<");
  });

  it("without the rule, points move nobody and the formulas say so", () => {
    const html = render(config({ bonusAddsToRollOnPass: false, resetBalanceAfterUse: true }, false));
    expect(html).toContain(">pass → + dice<");
    expect(html).toContain(">drop → − dice<");
    expect(html).toContain("A drop moves back by the dice sum; drops in a row do not add up.");
    expect(html).toContain("points do not change your moves");
    expect(html).not.toContain("pts<");
    expect(html).not.toContain("spent on the move");
  });

  it("speaks the reader's language", () => {
    const html = render(config({ bonusAddsToRollOnPass: true, resetBalanceAfterUse: true }), "ru");
    expect(html).toContain("дроп → − кубики × (серия + 1) − очки");
    expect(html).toContain("Очки прибавляются к шагу в обе стороны: на пасе — дальше вперёд, на дропе — дальше назад.");
    expect(html).toContain("очки идут в следующий ход и сгорают на нём");
  });
});
