"use client";

import { useActionState, useEffect, useState } from "react";
import {
  ShieldExclamationIcon,
  UserIcon,
} from "@heroicons/react/24/outline";

import { AvatarBadge } from "@/components/ui/AvatarBadge";
import { IeeArtTile } from "@/components/iee/IeeArtTile";
import { DebugError } from "@/components/ui/DebugError";
import { Modal } from "@/components/ui/Modal";
import { useI18n } from "@/lib/i18n/client";
import { format } from "@/lib/i18n/format";
import type { EntryView, UseChoice } from "@/lib/engine";
import { filterAllows } from "@/lib/engine/iee/use-guards";
import { pickGamesAction, useItemAction } from "@/lib/modules/iee/actions";
import { InventoryContents } from "./InventoryContents";
import { PeerInventoryButton } from "./PeerInventoryButton";

/**
 * A held item. `view` is the entry as this season plays it — name, rule text
 * with the season's numbers, glyph, usage — so the panel never needs the
 * catalog (docs/IEE_CONSTRUCTOR_SPEC.md §8).
 */
export type InventoryRow = {
  id: string;
  /** Uses left — firings, for a passive or cursed item; null for a passive one that stays while held. */
  chargesLeft: number | null;
  source: string;
  view: EntryView;
  /**
   * What a use may pick from the season's catalog, for an item that asks for
   * one (spec §6.12) — worked out on the server with the server's own rule.
   */
  entryOptions?: EntryView[];
  /**
   * What a use may pick for the next game, for an item that asks (wave C, spec
   * §6.16): the genres and decades the season's pool offers — a game is
   * searched for as the player types.
   */
  pick?: PickOffer;
};

/** What the season's pool offers a pick for the next game (wave C, spec §6.16); the cells an object may stand on (wave D, §6.18). */
export type PickOffer =
  | { kind: "genre"; options: string[] }
  | { kind: "years"; options: number[] }
  | { kind: "game" }
  | { kind: "cell"; options: number[] };

/** A status in force. `remaining` counts in `view.duration.unit`; null = permanent. */
export type StatusRow = {
  id: string;
  remaining: number | null;
  castByUsername: string | null;
  view: EntryView;
};

export type TargetRow = {
  seasonPlayerId: string;
  username: string;
  displayName: string | null;
  avatarUrl: string | null;
  position: number;
  targetable: boolean;
  canInspectInventory?: boolean;
  /** Out of reach now — an effect of theirs says nobody may aim at them (wave B, spec §6.13). */
  untargetable?: boolean;
};

/** Whether one of the player's own instances is what an item's pick may take (spec §6.10). */
function choosable(choice: UseChoice, kind: "item" | "effect", view: EntryView): boolean {
  return (
    (choice.what === "any" || choice.what === kind) &&
    (choice.entryId === null || choice.entryId === view.entryId) &&
    (choice.rarity === null || choice.rarity.includes(view.rarity)) &&
    (choice.character === null || choice.character === view.character)
  );
}

type UseStep = "target" | "choice" | "entry" | "pick";

/**
 * What using an item asks for, in order: whom it is aimed at, what of one's
 * own, what from the catalog, what for the next game (wave C).
 */
function stepsOf(view: EntryView): UseStep[] {
  const usage = view.usage;
  if (!usage || usage.activation !== "active") return [];
  const steps: UseStep[] = [];
  if (usage.target === "other" || usage.target === "any") steps.push("target");
  if (usage.choice) steps.push("choice");
  if (usage.entryChoice) steps.push("entry");
  if (usage.pick) steps.push("pick");
  return steps;
}

/** A use in progress: the item, and what has been picked so far. */
type UseProgress = { id: string; target: string | null; choice: string | null };
type UseFlow = UseProgress & { row: InventoryRow };

/** The step a use waits on; null once nothing is left to pick. */
function stepOf(flow: UseFlow): UseStep | null {
  for (const step of stepsOf(flow.row.view)) {
    if (step === "target" && flow.target === null) return step;
    if (step === "choice" && flow.choice === null) return step;
    if (step === "entry" || step === "pick") return step;
  }
  return null;
}

/** The step after this one, or null when this one is the last — then it submits. */
function nextAfter(flow: UseFlow, step: UseStep): UseStep | null {
  const steps = stepsOf(flow.row.view);
  return steps[steps.indexOf(step) + 1] ?? null;
}

const OPTION_CLASS =
  "flex w-full items-center gap-3 border border-[#3d3d34] bg-[#1a1a1a] p-2 text-left transition-colors hover:border-amber/50 disabled:cursor-not-allowed disabled:opacity-50 [clip-path:polygon(4px_0,100%_0,100%_calc(100%-4px),calc(100%-4px)_100%,0_100%,0_4px)]";

/**
 * Held items and active statuses.
 *
 * The player inspects one instance at a time. Choosing a slot is always safe.
 * Only the separate use control, or the last step of its picker, submits.
 *
 * The target picker only offers players the server would accept — but the flag
 * is a courtesy, not the rule: `activateInventoryItem` re-checks every one of them.
 */
export function InventoryPanel({
  items,
  statuses,
  targets,
  allowTargeting,
  selfId,
  selfPosition,
  forbidden = false,
  deciding = false,
  hasOpenRoll,
  inactive = false,
}: {
  items: InventoryRow[];
  statuses: StatusRow[];
  targets: TargetRow[];
  allowTargeting: boolean;
  /** Required to explicitly target the holder with an item aimed at anyone. */
  selfId?: string;
  /** Where the player stands — an item with a target filter offers only whom it allows. */
  selfPosition?: number;
  /** The player cannot use items now (wave B, spec §6.13): the uses are greyed out. */
  forbidden?: boolean;
  /** A choice waits for the player (wave B, spec §7.6): they answer it before using items. */
  deciding?: boolean;
  hasOpenRoll?: boolean;
  inactive?: boolean;
}) {
  const { t, locale } = useI18n();
  const p = t.iee.panel;
  const [state, formAction, pending] = useActionState(useItemAction, {});
  const [dismissed, setDismissed] = useState<typeof state>();
  const error = state === dismissed ? undefined : state.error;
  const [selectedId, setSelectedId] = useState(() => items[0]?.id ?? statuses[0]?.id);
  const selected = items.find((item) => item.id === selectedId)
    ?? statuses.find((effect) => effect.id === selectedId)
    ?? items[0] ?? statuses[0];
  const item = selected && "chargesLeft" in selected ? selected : null;
  const usage = item?.view.usage;
  const cursed = usage?.activation === "cursed";
  const passive = usage?.activation === "passive";
  const reaction = usage?.activation === "active" && usage.window === "after_dice";
  const active = item && !cursed && !passive && !reaction;
  const asks = active && stepsOf(item.view).length > 0;
  const heldWhy = inactive ? p.inactive : forbidden ? p.forbidden : deciding ? p.deciding : undefined;
  const unavailable = heldWhy
    ?? (!allowTargeting && usage?.target === "other" ? p.targetingDisabled
      : hasOpenRoll && usage?.window === "before_roll" ? p.beforeGame
        : hasOpenRoll === false && usage?.window === "on_open_roll" ? p.duringGame
          : undefined);
  // Resolve the ID against fresh server props so an open picker never acts
  // on the next slot after a previously selected copy disappears.
  const [progress, setFlow] = useState<UseProgress | null>(null);
  const flow = progress && active && !unavailable && progress.id === item.id ? { ...progress, row: item } : null;
  const step = flow ? stepOf(flow) : null;

  // Two consecutive uses of one item can return the same key.
  useEffect(() => {
    if (state.ok) setFlow(null);
  }, [state]);

  // The holder is a valid target for "any" even when PvP is off. Apply the
  // same position filter to the holder and rivals, including ties for first.
  const filter = usage?.filter;
  const self = { seasonPlayerId: selfId ?? "self", position: selfPosition ?? 0, status: "active" as const };
  const standings = step === "target" && filter
    ? [self, ...targets.map(({ seasonPlayerId, position }) => ({ seasonPlayerId, position, status: "active" as const }))]
    : [];
  const eligible = (target: Pick<TargetRow, "position" | "seasonPlayerId">) =>
    !filter || selfPosition === undefined || filterAllows(filter, self, target, standings);
  const offerSelf = step === "target" && selfId && usage?.target === "any" && eligible(self);
  const offered = step === "target" && allowTargeting ? targets.filter(eligible) : [];

  // What a use asks to pick: the player's own statuses and other items it may take.
  const choice = flow?.row.view.usage?.choice ?? null;
  const candidates = choice
    ? [
        ...statuses.map((row) => ({ id: row.id, kind: "effect" as const, view: row.view })),
        ...items.filter((row) => row.id !== flow?.row.id).map((row) => ({ id: row.id, kind: "item" as const, view: row.view })),
      ].filter((c) => choosable(choice, c.kind, c.view))
    : [];
  // And what it may pick from the season's catalog (spec §6.12).
  const entryOptions = flow?.row.entryOptions ?? [];

  // And what it may pick for the next game (wave C, spec §6.16): a game is searched for as the player types.
  const pickOffer = step === "pick" ? (flow?.row.pick ?? null) : null;
  const pickingGame = pickOffer?.kind === "game" ? flow!.row.id : null;
  const [gameQuery, setGameQuery] = useState("");
  const [games, setGames] = useState<{ id: string; title: string }[] | null>(null);
  useEffect(() => {
    if (!pickingGame) {
      // A picker closed — by a use that landed or by the player — starts afresh next time.
      setGameQuery("");
      setGames(null);
      return;
    }
    let alive = true;
    const timer = setTimeout(() => {
      void pickGamesAction(pickingGame, gameQuery).then((found) => {
        if (alive) setGames(found);
      });
    }, 250);
    return () => {
      alive = false;
      clearTimeout(timer);
    };
  }, [pickingGame, gameQuery]);

  /**
   * One option of a step: the last step submits the use with everything
   * picked so far; an earlier one moves the flow on.
   */
  const option = (at: UseStep, field: string, value: string, disabled: boolean, content: React.ReactNode, buttonClass = OPTION_CLASS) => {
    if (!flow) return null;
    if (nextAfter(flow, at) !== null) {
      return (
        <button
          type="button"
          disabled={pending || disabled}
          className={buttonClass}
          onClick={() => setFlow({ id: flow.id, target: flow.target, choice: flow.choice, [at]: value })}
        >
          {content}
        </button>
      );
    }
    return (
      <form action={formAction}>
        <input type="hidden" name="inventoryId" value={flow.row.id} />
        {flow.target !== null && <input type="hidden" name="targetSeasonPlayerId" value={flow.target} />}
        {flow.choice !== null && <input type="hidden" name="choiceInstanceId" value={flow.choice} />}
        <input type="hidden" name={field} value={value} />
        <button type="submit" disabled={pending || disabled} className={buttonClass}>
          {content}
        </button>
      </form>
    );
  };

  return (
    <div className="@container min-w-0">
      <InventoryContents
        items={items}
        statuses={statuses}
        selected={selected}
        onSelect={(id) => {
          setDismissed(state);
          setSelectedId(id);
        }}
      >
        {active && unavailable && (
          <span className="flex items-start gap-1.5 text-sm text-zinc-300">
            <ShieldExclamationIcon className="mt-0.5 size-4 shrink-0 text-amber" aria-hidden />
            {unavailable}
          </span>
        )}
        {active && (
          <form action={formAction} className="ml-auto">
            <input type="hidden" name="inventoryId" value={item.id} />
            <button
              type={asks ? "button" : "submit"}
              onClick={asks ? () => {
                setDismissed(state);
                setFlow({ id: item.id, target: null, choice: null });
              } : undefined}
              className="hud-btn hud-btn-primary min-h-11 !px-4 !py-1.5 text-sm"
              disabled={pending || !!unavailable}
              title={unavailable}
            >
              {p.use}
            </button>
          </form>
        )}
      </InventoryContents>

      {error && !step && (
        <div className="mt-3">
          <p className="text-sm text-danger" role="alert">
            {error}
          </p>
          <DebugError debug={state.debug} title="inventory" />
        </div>
      )}

      <Modal open={step === "target"} onClose={() => setFlow(null)} labelledBy={p.targetTitle} panelClassName="max-w-xl p-3 sm:p-5">
        <div>
          <h3 className="font-display text-lg uppercase tracking-widest">{p.targetTitle}</h3>
          {flow && <p className="mt-2 text-base font-semibold text-amber">{flow.row.view.name[locale]}</p>}
          {offered.some((row) => row.canInspectInventory !== false) && (
            <p className="mt-1 text-base leading-tight text-zinc-300">{p.peer.targetHint}</p>
          )}
          <p className="mt-1 text-sm text-dim">{p.targetHint}</p>
          <div className="hazard-tape mt-3 opacity-60" aria-hidden />
        </div>

        {!offerSelf && offered.length === 0 ? (
          <p className="mt-4 text-sm text-dim">{p.targetNone}</p>
        ) : (
          <ul className="mt-4 flex max-h-80 flex-col gap-2 overflow-y-auto">
            {offerSelf && (
              <li>
                {option("target", "targetSeasonPlayerId", selfId, false, <>
                  <UserIcon className="size-5 text-amber" aria-hidden />
                  {p.targetSelf}
                </>)}
              </li>
            )}
            {offered.map((target) => {
              const name = target.displayName || target.username;
              const blocked = !target.targetable || target.untargetable === true;
              return (
                <li key={target.seasonPlayerId} className="flex flex-wrap items-center gap-2 border border-[#44443b] bg-background p-2">
                  <div className="flex min-w-0 flex-[1_1_9rem] items-center gap-2">
                    <AvatarBadge size="sm" square name={name} seed={target.username} src={target.avatarUrl} className="shrink-0" />
                    <div className="min-w-0">
                      <span className="block truncate text-base font-semibold">{name}</span>
                      <span className="block truncate font-mono text-xs text-dim">#{target.position} · @{target.username}</span>
                      {blocked && (
                        <span className="inline-flex items-center gap-1 text-xs uppercase text-amber">
                          <ShieldExclamationIcon className="size-4 shrink-0" aria-hidden />
                          {target.targetable ? p.targetOutOfReach : p.targetProtected}
                        </span>
                      )}
                    </div>
                  </div>
                  <div className="ml-auto flex flex-wrap items-center gap-2">
                    {target.canInspectInventory !== false && <PeerInventoryButton player={target} />}
                    {option(
                      "target", "targetSeasonPlayerId", target.seasonPlayerId, blocked,
                      <>
                        {flow && nextAfter(flow, "target") ? p.peer.choose : p.use}{" "}
                        <span className="sr-only">· {name}</span>
                      </>,
                      "hud-btn hud-btn-primary min-h-11 !px-3 text-xs disabled:cursor-not-allowed disabled:opacity-50",
                    )}
                  </div>
                </li>
              );
            })}
          </ul>
        )}

        {error && (
          <p className="mt-3 text-sm text-danger" role="alert">
            {error}
          </p>
        )}

        <div className="mt-4 flex justify-end">
          <button type="button" className="hud-btn" onClick={() => setFlow(null)}>
            {p.cancel}
          </button>
        </div>
      </Modal>

      <Modal open={step === "choice"} onClose={() => setFlow(null)} labelledBy={p.choiceTitle}>
        <div>
          <h3 className="font-display text-lg uppercase tracking-widest">{p.choiceTitle}</h3>
          <p className="mt-1 text-sm text-dim">{p.choiceHint}</p>
          <div className="hazard-tape mt-3 opacity-60" aria-hidden />
        </div>

        {candidates.length === 0 ? (
          <p className="mt-4 text-sm text-dim">{p.choiceNone}</p>
        ) : (
          <ul className="mt-4 flex max-h-80 flex-col gap-2 overflow-y-auto">
            {candidates.map((c) => (
              <li key={c.id}>
                {option(
                  "choice",
                  "choiceInstanceId",
                  c.id,
                  false,
                  <>
                    <IeeArtTile
                      entryKey={c.view.key}
                      kind={c.kind}
                      glyph={c.view.glyph}
                      art={c.view.art}
                      polarity={c.view.polarity}
                      size="sm"
                    />
                    <span className="min-w-0 flex-1 truncate text-sm text-zinc-100">{c.view.name[locale]}</span>
                  </>,
                )}
              </li>
            ))}
          </ul>
        )}

        {error && (
          <p className="mt-3 text-sm text-danger" role="alert">
            {error}
          </p>
        )}

        <div className="mt-4 flex justify-end">
          <button type="button" className="hud-btn" onClick={() => setFlow(null)}>
            {p.cancel}
          </button>
        </div>
      </Modal>

      <Modal open={step === "pick"} onClose={() => setFlow(null)} labelledBy={pickOffer ? p.pickTitle[pickOffer.kind] : undefined}>
        <div>
          <h3 className="font-display text-lg uppercase tracking-widest">{pickOffer ? p.pickTitle[pickOffer.kind] : ""}</h3>
          <p className="mt-1 text-sm text-dim">{pickOffer?.kind === "cell" ? p.pickCellHint : p.pickHint}</p>
          <div className="hazard-tape mt-3 opacity-60" aria-hidden />
        </div>

        {pickOffer?.kind === "game" ? (
          <>
            <input
              type="search"
              className="mt-4 w-full"
              placeholder={p.pickSearch}
              aria-label={p.pickSearch}
              value={gameQuery}
              onChange={(e) => setGameQuery(e.target.value)}
            />
            {games === null ? (
              <p className="mt-3 text-sm text-dim">{p.pickSearching}</p>
            ) : games.length === 0 ? (
              <p className="mt-3 text-sm text-dim">{p.pickNone}</p>
            ) : (
              <ul className="mt-3 flex max-h-72 flex-col gap-2 overflow-y-auto">
                {games.map((g) => (
                  <li key={g.id}>{option("pick", "pickedGameId", g.id, false, <span className="min-w-0 flex-1 truncate text-sm text-zinc-100">{g.title}</span>)}</li>
                ))}
              </ul>
            )}
          </>
        ) : pickOffer?.kind === "cell" ? (
          pickOffer.options.length > 0 ? (
            <ul className="mt-4 grid max-h-80 grid-cols-3 gap-2 overflow-y-auto sm:grid-cols-4">
              {pickOffer.options.map((cell) => (
                <li key={cell}>
                  {option("pick", "pickedCell", String(cell), false, <span className="ammo-counter flex-1 text-sm text-zinc-100">{format(p.pickCell, { n: String(cell) })}</span>)}
                </li>
              ))}
            </ul>
          ) : (
            <p className="mt-4 text-sm text-dim">{p.pickCellNone}</p>
          )
        ) : pickOffer && pickOffer.options.length > 0 ? (
          <ul className="mt-4 grid max-h-80 grid-cols-2 gap-2 overflow-y-auto sm:grid-cols-3">
            {pickOffer.kind === "genre"
              ? pickOffer.options.map((genre) => (
                  <li key={genre}>{option("pick", "pickedGenre", genre, false, <span className="min-w-0 flex-1 truncate text-sm text-zinc-100">{genre}</span>)}</li>
                ))
              : pickOffer.options.map((from) => (
                  <li key={from}>
                    {option(
                      "pick",
                      "pickedYears",
                      `${from}-${from + 9}`,
                      false,
                      <span className="ammo-counter flex-1 text-sm text-zinc-100">{format(p.pickDecade, { from: String(from), to: String(from + 9) })}</span>,
                    )}
                  </li>
                ))}
          </ul>
        ) : (
          <p className="mt-4 text-sm text-dim">{p.pickNone}</p>
        )}

        {error && (
          <p className="mt-3 text-sm text-danger" role="alert">
            {error}
          </p>
        )}

        <div className="mt-4 flex justify-end">
          <button type="button" className="hud-btn" onClick={() => setFlow(null)}>
            {p.cancel}
          </button>
        </div>
      </Modal>

      <Modal open={step === "entry"} onClose={() => setFlow(null)} labelledBy={p.entryTitle}>
        <div>
          <h3 className="font-display text-lg uppercase tracking-widest">{p.entryTitle}</h3>
          <p className="mt-1 text-sm text-dim">{p.entryHint}</p>
          <div className="hazard-tape mt-3 opacity-60" aria-hidden />
        </div>

        {entryOptions.length === 0 ? (
          <p className="mt-4 text-sm text-dim">{p.entryNone}</p>
        ) : (
          <ul className="mt-4 flex max-h-80 flex-col gap-2 overflow-y-auto">
            {entryOptions.map((e) => (
              <li key={e.entryId}>
                {option(
                  "entry",
                  "chosenEntryId",
                  e.entryId,
                  false,
                  <>
                    <IeeArtTile entryKey={e.key} kind="item" glyph={e.glyph} art={e.art} polarity={e.polarity} size="sm" />
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-sm text-zinc-100">{e.name[locale]}</span>
                      <span className="line-clamp-2 text-xs leading-snug text-dim">{e.ruleText[locale]}</span>
                    </span>
                    <span className="shrink-0 font-mono text-[10px] uppercase tracking-widest text-dim">{t.iee.rarity[e.rarity]}</span>
                  </>,
                )}
              </li>
            ))}
          </ul>
        )}

        {error && (
          <p className="mt-3 text-sm text-danger" role="alert">
            {error}
          </p>
        )}

        <div className="mt-4 flex justify-end">
          <button type="button" className="hud-btn" onClick={() => setFlow(null)}>
            {p.cancel}
          </button>
        </div>
      </Modal>
    </div>
  );
}
