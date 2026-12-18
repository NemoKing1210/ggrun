"use client";

import Link from "next/link";
import type { Dictionary } from "@/lib/i18n/dictionaries";
import type { Locale } from "@/lib/i18n/config";
import { format } from "@/lib/i18n/format";
import { useI18n } from "@/lib/i18n/client";
import { BotBadge } from "@/components/ui/BotBadge";
import { isBotUsername } from "@/lib/shared/utils/bots";
import { AvatarWithPresence } from "@/components/ui/Presence";
import { AvatarFallback } from "@/components/ui/AvatarFallback";
import {
  ArrowsRightLeftIcon,
  BoltIcon,
  CheckCircleIcon,
  ClockIcon,
  CubeIcon,
  GiftIcon,
  FlagIcon,
  ScaleIcon,
  MapPinIcon,
  ShieldCheckIcon,
  StarIcon,
  TrophyIcon,
  UserMinusIcon,
  UserPlusIcon,
  WrenchScrewdriverIcon,
  XCircleIcon,
  SparklesIcon,
} from "@heroicons/react/24/outline";
import { usePlayerTimeZone } from "@/lib/shared/ui/use-player-time-zone";
import { groupTurns, payloadOf } from "./feed-turns";
import type { SerializedFeedRow } from "./feed-wire";

const dateLocales: Record<Locale, string> = {
  en: "en-US",
  ru: "ru-RU",
  uk: "uk-UA",
};

function str(v: unknown): string | null {
  return typeof v === "string" && v.length > 0 ? v : null;
}
function num(v: unknown): number | null {
  return typeof v === "number" && Number.isFinite(v) ? v : null;
}
function diceStr(payload: Record<string, unknown>): string | null {
  const d = payload.dice;
  if (!Array.isArray(d)) return null;
  const nums = d.filter((x): x is number => typeof x === "number");
  return nums.length ? nums.join(" + ") : null;
}

type Variant = "amber" | "military" | "danger" | "sky" | "violet" | "dim" | "neutral";

/**
 * An item's or effect's name as the row recorded it. The executor snapshots
 * the entry's names into the payload (spec §9.3), so history reads the same
 * after an entry is renamed or leaves the season; a row without a snapshot
 * shows its key.
 */
function entryName(p: Record<string, unknown>, key: string | null, locale: Locale): string {
  const name = p.name;
  if (name && typeof name === "object") {
    const text = name as Partial<Record<Locale, unknown>>;
    const local = text[locale] ?? text.ru;
    if (typeof local === "string" && local.length > 0) return local;
  }
  return key ?? "—";
}

const facesOf = (v: unknown): number[] => (Array.isArray(v) ? v.filter((x): x is number => typeof x === "number") : []);
const sameFaces = (a: readonly number[], b: readonly number[]) => a.length === b.length && a.every((x, i) => x === b[i]);

/**
 * What a reaction item did to the dice (wave B, spec §7.4, §9.3): a throw
 * again shows the faces before and after; a second throw that lost, both
 * throws; a change to the result, the result before and after. A row from
 * before the throws were recorded shows the faces.
 */
function reactionText(value: unknown, a: Dictionary["feed"]["actions"]): string | null {
  if (!value || typeof value !== "object") return null;
  const r = value as { before?: unknown; thrown?: unknown; after?: unknown; result?: { before?: unknown; after?: unknown } };
  const before = facesOf(r.before);
  const after = facesOf(r.after);
  if (before.length === 0) return null;
  const join = (faces: readonly number[]) => faces.join(" + ");
  const thrown = Array.isArray(r.thrown) ? r.thrown.map(facesOf).filter((t) => t.length > 0) : null;
  if (thrown && thrown.length === 0 && typeof r.result?.before === "number" && typeof r.result?.after === "number") {
    return format(a.reactedResult, { before: String(r.result.before), after: String(r.result.after) });
  }
  const last = thrown?.at(-1);
  if (last && sameFaces(after, before) && !sameFaces(last, after)) {
    return format(a.reactedKept, { before: join(before), thrown: join(last) });
  }
  return format(a.reacted, { before: join(before), after: join(after) });
}

/** The names a row recorded — the items a choice took or kept — in the reader's language. */
function namesIn(value: unknown, locale: Locale): string[] {
  if (!Array.isArray(value)) return [];
  return value.flatMap((name) => {
    const local = entryName({ name }, null, locale);
    return local === "—" ? [] : [local];
  });
}

function eventMeta(type: string): {
  variant: Variant;
  Icon: React.ComponentType<React.SVGProps<SVGSVGElement>>;
} {
  switch (type) {
    case "game_rolled":
    case "game_rerolled":
    case "reroll_requested":
      return { variant: "amber", Icon: CubeIcon };
    case "game_postponed":
      return { variant: "amber", Icon: ClockIcon };
    case "game_passed":
      return { variant: "military", Icon: CheckCircleIcon };
    case "game_dropped":
      return { variant: "danger", Icon: XCircleIcon };
    case "moved":
    case "moved_out_of_turn":
      return { variant: "sky", Icon: ArrowsRightLeftIcon };
    case "player_joined":
      return { variant: "violet", Icon: UserPlusIcon };
    case "player_left":
      return { variant: "danger", Icon: UserMinusIcon };
    case "player_finished":
      return { variant: "amber", Icon: TrophyIcon };
    case "season_reset":
    case "season_started":
      return { variant: "amber", Icon: FlagIcon };
    case "admin_adjustment":
      return { variant: "dim", Icon: WrenchScrewdriverIcon };
    case "completion_requested":
      return { variant: "sky", Icon: ClockIcon };
    case "completion_rejected":
    case "reroll_rejected":
      return { variant: "danger", Icon: XCircleIcon };
    case "completion_approved":
    case "reroll_approved":
      return { variant: "military", Icon: CheckCircleIcon };
    case "item_granted":
      return { variant: "military", Icon: GiftIcon };
    case "item_used":
      return { variant: "amber", Icon: BoltIcon };
    case "item_moved":
      return { variant: "amber", Icon: ArrowsRightLeftIcon };
    case "intercepted":
      return { variant: "sky", Icon: ShieldCheckIcon };
    case "decision_made":
      return { variant: "amber", Icon: ScaleIcon };
    case "object_placed":
      return { variant: "amber", Icon: MapPinIcon };
    case "object_triggered":
      return { variant: "danger", Icon: MapPinIcon };
    case "item_expired":
    case "item_revoked":
      return { variant: "dim", Icon: XCircleIcon };
    case "effect_applied":
      return { variant: "violet", Icon: SparklesIcon };
    case "effect_expired":
    case "effect_cleansed":
    case "effect_revoked":
      return { variant: "dim", Icon: SparklesIcon };
    case "event_assigned":
      return { variant: "sky", Icon: FlagIcon };
    case "event_submitted":
      return { variant: "amber", Icon: FlagIcon };
    case "event_approved":
      return { variant: "military", Icon: CheckCircleIcon };
    case "event_rejected":
      return { variant: "danger", Icon: XCircleIcon };
    default:
      return { variant: "neutral", Icon: SparklesIcon };
  }
}

const dotStyles: Record<Variant, string> = {
  amber: "bg-amber border-amber shadow-[0_0_8px_rgba(242,169,0,0.5)]",
  military: "bg-military border-military",
  danger: "bg-danger border-danger",
  sky: "bg-sky-500 border-sky-400",
  violet: "bg-violet-500 border-violet-400",
  dim: "bg-zinc-600 border-zinc-500",
  neutral: "bg-dim border-dim/40",
};

function profilePath(username: string, run?: string) {
  const path = `/players/${encodeURIComponent(username)}`;
  return run ? `${path}?run=${encodeURIComponent(run)}#season-memory` : path;
}

function Destination({ position, board, label }: { position: number | null; board: string; label: string }) {
  if (position === null || !Number.isInteger(position) || position < 0) return <>?</>;
  return (
    <Link href={`${board}?cell=${position}#adventure-map`} prefetch={false}
      aria-label={format(label, { cell: position })} title={format(label, { cell: position })}
      className="ammo-counter inline-flex min-h-8 items-center gap-1 px-1 font-bold text-amber underline underline-offset-2">
      {position}<MapPinIcon className="size-4" aria-hidden />
    </Link>
  );
}

function Movement({ move, t, board }: { move: SerializedFeedRow; t: Dictionary["feed"]; board: string }) {
  const p = payloadOf(move);
  const stoppedAt = num(p.stoppedAt);
  return (
    <>
      {format(t.actions.movedFrom, { from: num(p.from) ?? "?" })}
      <Destination board={board} position={num(p.to)} label={t.openCell} />
      {stoppedAt != null && format(t.actions.stoppedAt, { position: stoppedAt })}
      {p.bypassed === true && t.actions.bypassed}
    </>
  );
}

function PlayerLink({
  entry,
  fallback,
  botLabel,
  run,
}: {
  run?: string;
  entry: SerializedFeedRow;
  fallback: string;
  botLabel: string;
}) {
  const name = entry.displayName ?? entry.username ?? fallback;
  const username = entry.username;
  const bot = isBotUsername(username);
  if (username) {
    return (
      <>
        <Link href={profilePath(username, run)} className="font-semibold text-amber hover:underline">
          {name}
        </Link>
        {bot ? <BotBadge label={botLabel} className="ml-1.5 align-middle" /> : null}
      </>
    );
  }
  return (
    <>
      <span className="font-semibold text-amber">{name}</span>
      {bot ? <BotBadge label={botLabel} className="ml-1.5 align-middle" /> : null}
    </>
  );
}

function EventLine({
  entry,
  t,
  dict,
  locale,
  board,
  run,
}: {
  board: string;
  run?: string;
  entry: SerializedFeedRow;
  t: Dictionary["feed"];
  dict: Dictionary;
  locale: Locale;
}) {
  const p = payloadOf(entry);
  const dice = diceStr(p);
  const diceSuffix = dice ? ` ${format(t.diceSuffix, { dice })}` : null;
  const player = <PlayerLink entry={entry} fallback={t.fallbackPlayer} botLabel={dict.core.common.bot} run={run} />;
  switch (entry.eventType) {
    case "game_rolled": {
      const title = str(p.title) ?? t.unknownTitle;
      // From a choice, or a set-aside game come back (wave C, IEE spec §7.12).
      const line =
        p.chosen === true
          ? format(t.actions.rolledChosen, { title, count: String(num(p.offered) ?? "?") })
          : p.returned === true
            ? format(t.actions.rolledReturned, { title })
            : format(t.actions.rolled, { title });
      return (
        <>
          {player}
          {line}
        </>
      );
    }
    case "game_rerolled": {
      const title = str(p.title) ?? t.unknownTitle;
      const key = str(p.itemKey);
      const technical = p.technical === true;
      // What came instead: a new game, one set aside earlier, or a choice (wave C, §7.12).
      const choosing = num(p.choosing);
      const into = choosing !== null ? format(t.actions.rerolledChoosing, { count: String(choosing) }) : format(t.actions.rerolledInto, { title });
      const returned = p.returned === true ? t.actions.returnedMark : null;
      if (key && !technical) {
        return (
          <>
            {player}
            {t.actions.rerolledWith}
            <span className="font-bold text-amber">{entryName(p, key, locale)}</span>
            {into}
            {returned}
          </>
        );
      }
      return (
        <>
          {player}
          {technical || choosing !== null ? (
            <>
              {technical ? t.actions.technicalReplaced : t.actions.rerolledBare}
              {into}
            </>
          ) : (
            format(t.actions.rerolled, { title })
          )}
          {returned}
        </>
      );
    }
    case "game_postponed": {
      // A game set aside with an item (wave C, IEE spec §6.16): when it comes back, and what came now.
      const key = str(p.itemKey);
      const roll = num(p.comesBackOn);
      const choosing = num(p.choosing);
      const next = str(p.newTitle);
      return (
        <>
          {player}
          {format(t.actions.postponed, { title: str(p.title) ?? t.unknownTitle })}
          <span className="font-bold text-amber">{entryName(p, key, locale)}</span>
          {roll !== null ? format(t.actions.postponedBack, { roll: String(roll) }) : null}
          {choosing !== null
            ? format(t.actions.postponedChoosing, { count: String(choosing) })
            : next
              ? format(t.actions.postponedNext, { title: next })
              : null}
          {p.returned === true ? t.actions.returnedMark : null}
        </>
      );
    }
    case "reroll_requested":
    case "reroll_approved":
    case "reroll_rejected": {
      const technical = p.technical === true;
      const label = {
        reroll_requested: technical ? t.actions.technicalRequested : t.actions.rerollRequested,
        reroll_approved: technical ? t.actions.technicalApproved : t.actions.rerollApproved,
        reroll_rejected: technical ? t.actions.technicalRejected : t.actions.rerollRejected,
      }[entry.eventType];
      // Technical reports and the judge's feedback stay in the private review.
      const reason = technical || entry.eventType === "reroll_approved" ? null : str(p.reason);
      return (
        <>
          {player}
          {label}
          {reason && format(t.actions.rerollReason, { reason })}
        </>
      );
    }
    case "game_passed":
      return (
        <>
          {player}
          {t.actions.passed}
          {diceSuffix}
          {p.maxDifficulty === true && <span className="ml-2 text-amber">{dict.core.common.maxDifficulty}</span>}
        </>
      );
    case "game_dropped":
      return (
        <>
          {player}
          {t.actions.dropped}
          {diceSuffix}
          {p.maxDifficulty === true && <span className="ml-2 text-amber">{dict.core.common.maxDifficulty}</span>}
        </>
      );
    case "moved":
      return <>{player}<Movement move={entry} t={t} board={board} />{diceSuffix}</>;
    case "moved_out_of_turn": {
      // An item or effect moved them (spec §7.3); the entry is named where the season reveals it.
      const from = num(p.from);
      const to = num(p.to);
      const key = str(p.key);
      return (
        <>
          {player}
          {format(t.actions.movedOutOfTurn, { from: from ?? "?" })}
          <Destination board={board} position={to} label={t.openCell} />
          {key ? format(t.actions.movedBy, { name: entryName(p, key, locale) }) : null}
        </>
      );
    }
    case "season_started":
      return <>{t.seasonStarted}</>;
    case "season_reset":
      return <>{t.seasonReset}</>;
    case "completion_requested":
      return <>{player}{t.actions.completionRequested}</>;
    case "completion_approved":
      return <>{player}{t.actions.completionApproved}</>;
    case "completion_rejected":
      return <>{player}{t.actions.completionRejected}</>;
    case "player_joined":
      return (
        <>
          {player}
          {t.actions.joined}
        </>
      );
    case "player_left":
      return (
        <>
          {player}
          {t.actions.left}
        </>
      );
    case "player_finished":
      return (
        <>
          {player}
          <span className="font-bold text-amber-300">{t.actions.finished}</span>
        </>
      );
    case "item_granted": {
      const key = str(p.itemKey);
      // A cursed item is inflicted, not found (spec §7.5).
      const cursed = p.polarity === "negative";
      return (
        <>
          {player}
          {cursed ? t.actions.itemCursed : t.actions.itemGranted}
          <span className={`font-bold ${cursed ? "text-danger" : "text-military"}`}>{entryName(p, key, locale)}</span>
        </>
      );
    }
    case "item_used": {
      const key = str(p.itemKey);
      const target = str(p.targetUsername);
      // A reaction item's use (wave B, spec §7.4): what it did to the dice.
      const reacted = reactionText(p.reaction, t.actions);
      return (
        <>
          {player}
          {t.actions.itemUsed}
          <span className="font-bold text-amber">{entryName(p, key, locale)}</span>
          {reacted ? <span className="font-mono text-xs text-dim">{reacted}</span> : null}
          {target ? (
            <>
              {t.actions.itemUsedOn}
              <Link href={profilePath(target, run)} className="font-bold text-amber hover:underline">
                {target}
              </Link>
              {isBotUsername(target) ? (
                <BotBadge label={dict.core.common.bot} className="ml-1.5 align-middle" />
              ) : null}
            </>
          ) : null}
        </>
      );
    }
    case "item_moved": {
      // A bonus item changed hands (spec §6.12): on the receiver's line, named where the season reveals it.
      const key = str(p.itemKey);
      const from = str(p.fromUsername);
      // Taken by the rival who ended a move on the holder's cell (wave D, «Корона», spec §6.19).
      const verb =
        p.how === "stolen" ? t.actions.itemStolen : p.how === "traded" ? t.actions.itemTraded : p.how === "taken" ? t.actions.itemTaken : t.actions.itemReceived;
      const fromWord =
        p.how === "stolen"
          ? t.actions.itemStolenFrom
          : p.how === "traded"
            ? t.actions.itemTradedFrom
            : p.how === "taken"
              ? t.actions.itemTakenFrom
              : t.actions.itemReceivedFrom;
      return (
        <>
          {player}
          {verb}
          <span className="font-bold text-military">{key ? entryName(p, key, locale) : t.actions.itemUnnamed}</span>
          {from ? (
            <>
              {fromWord}
              <Link href={profilePath(from, run)} className="font-bold text-amber hover:underline">
                {from}
              </Link>
              {isBotUsername(from) ? <BotBadge label={dict.core.common.bot} className="ml-1.5 align-middle" /> : null}
            </>
          ) : null}
        </>
      );
    }
    case "intercepted": {
      // A player's entry answered what reached them (spec §6.13): on their line, the rival who sent it named.
      const key = str(p.key);
      const from = str(p.fromUsername);
      const words = t.actions.intercepted;
      const how =
        p.how === "reflected"
          ? words.reflected
          : p.how === "amplified"
            ? format(words.amplified, { factor: String(p.factor ?? 2) })
            : p.how === "replaced"
              ? Number(p.with ?? 0) > 0
                ? format(words.replaced, { cells: String(p.with) })
                : words.stayed
              : words.blocked;
      return (
        <>
          {player}
          {words.lead}
          <span className="font-bold text-sky-400">{entryName(p, key, locale)}</span>
          {how}
          {from ? (
            <>
              {words.from}
              <Link href={profilePath(from, run)} className="font-bold text-amber hover:underline">
                {from}
              </Link>
              {isBotUsername(from) ? <BotBadge label={dict.core.common.bot} className="ml-1.5 align-middle" /> : null}
            </>
          ) : null}
        </>
      );
    }
    case "object_placed": {
      // An item placed itself on the board (wave D, spec §6.18): on its owner's line, the cell named.
      const words = t.actions.object;
      return (
        <>
          {player}
          {words.placed}
          <span className="font-bold text-amber">{entryName(p, str(p.itemKey), locale)}</span>
          {format(words.placedOn, { cell: String(p.cell ?? "?") })}
        </>
      );
    }
    case "object_triggered": {
      // An object acted on the move that entered its cell, and is gone (§6.18): on the mover's line, its owner named.
      const words = t.actions.object;
      const owner = str(p.ownerUsername);
      const extended = Number(p.extended ?? 0);
      return (
        <>
          {player}
          {words.entered}
          <span className="font-bold text-danger">{entryName(p, str(p.itemKey), locale)}</span>
          {format(words.enteredOn, { cell: String(p.cell ?? "?") })}
          {p.stopped === true ? words.stopped : null}
          {p.stopped === true && typeof p.to === "number" ? format(words.pushedTo, { to: String(p.to) }) : null}
          {extended > 0 ? format(words.extended, { n: String(extended) }) : null}
          {p.spun === "negative" ? words.spunPenalty : p.spun === "positive" ? words.spunBonus : null}
          {owner ? (
            <>
              {words.owner}
              <Link href={profilePath(owner, run)} className="font-bold text-amber hover:underline">
                {owner}
              </Link>
              {words.ownerEnd}
            </>
          ) : null}
        </>
      );
    }
    case "decision_made": {
      // A choice an entry put to the player, answered (spec §7.6): what went, what stayed, and who chose.
      const words = t.actions.decision;
      const discarded = namesIn(p.discarded, locale);
      const burned = namesIn(p.burned, locale);
      const kept = namesIn(p.kept, locale);
      const list = (names: string[]) =>
        names.map((name, i) => (
          <span key={i}>
            {i > 0 ? ", " : ""}
            <span className="font-bold text-military">{name}</span>
          </span>
        ));
      return (
        <>
          {player}
          {words.lead}
          <span className="font-bold text-amber">{entryName(p, str(p.key), locale)}</span>
          {p.option === "retain" ? (
            <>
              {kept.length > 0 ? (
                <>
                  {words.kept}
                  {list(kept)}
                </>
              ) : null}
              {burned.length > 0 ? (
                <>
                  {words.burned}
                  {list(burned)}
                </>
              ) : null}
            </>
          ) : discarded.length > 0 ? (
            <>
              {words.discarded}
              {list(discarded)}
            </>
          ) : (
            words.endured
          )}
          {p.how === "defaulted" ? words.defaulted : p.how === "judged" ? words.judged : null}
        </>
      );
    }
    case "item_expired":
    case "item_revoked": {
      const key = str(p.itemKey);
      // A cursed item that did its work is shaken off, not lost.
      const shed = p.character === "penalty";
      return (
        <>
          {player}
          {shed ? t.actions.effectExpired : t.actions.itemExpired}
          <span className="text-dim">{entryName(p, key, locale)}</span>
        </>
      );
    }
    case "effect_applied": {
      const key = str(p.effectKey);
      const refreshed = p.refreshed === true;
      return (
        <>
          {player}
          {refreshed ? t.actions.effectRefreshed : t.actions.effectApplied}
          <span className="font-bold text-violet-400">{entryName(p, key, locale)}</span>
        </>
      );
    }
    case "effect_expired":
    case "effect_cleansed":
    case "effect_revoked": {
      const key = str(p.effectKey);
      return (
        <>
          {player}
          {entry.eventType === "effect_expired"
            ? t.actions.effectExpired
            : t.actions.effectCleansed}
          <span className="text-dim">{entryName(p, key, locale)}</span>
        </>
      );
    }
    case "event_assigned":
    case "event_submitted":
    case "event_approved":
    case "event_rejected": {
      const title = str(p.title) ?? str(p.eventKey) ?? t.unknownTitle;
      const verb =
        entry.eventType === "event_assigned"
          ? t.actions.eventAssigned
          : entry.eventType === "event_submitted"
            ? t.actions.eventSubmitted
            : entry.eventType === "event_approved"
              ? t.actions.eventApproved
              : t.actions.eventRejected;
      return (
        <>
          {player}
          {verb}
          <span className="font-bold text-sky-400">{title}</span>
        </>
      );
    }
    case "admin_adjustment": {
      const reason = str(p.reason);
      return (
        <>
          {t.adminAdjustmentPrefix}
          {player}
          {reason ? format(t.adminAdjustmentReason, { reason }) : null}
        </>
      );
    }
    default:
      return <>{format(t.defaultEvent, { type: entry.eventType })}</>;
  }
}

function Avatar({ entry, fallback, run }: { entry: SerializedFeedRow; fallback: string; run?: string }) {
  const name = entry.displayName ?? entry.username ?? fallback;
  const inner = entry.avatarUrl ? (
    // eslint-disable-next-line @next/next/no-img-element
    <img
      src={entry.avatarUrl}
      alt={name}
      loading="lazy"
      decoding="async"
      className="size-8 object-cover"
    />
  ) : (
    <AvatarFallback
      seed={entry.username}
      name={name}
      className="size-8"
      emojiClassName="text-base"
    />
  );
  const href = entry.username ? profilePath(entry.username, run) : null;
  return (
    <AvatarWithPresence lastSeenAt={entry.lastSeenAt} size="sm" href={href}>
      {inner}
    </AvatarWithPresence>
  );
}

function DaySeparator({ label }: { label: string }) {
  return (
    <div className="sticky top-[57px] z-10 -mx-1 my-2 flex items-center gap-3 bg-background/80 px-1 py-1 backdrop-blur">
      <span className="h-px flex-1 bg-dim/20" aria-hidden />
      <span className="border border-dim/20 bg-raised px-2 py-0.5 font-mono text-[11px] uppercase tracking-widest text-dim">
        {label}
      </span>
      <span className="h-px flex-1 bg-dim/20" aria-hidden />
    </div>
  );
}

/**
 * Pure timeline rendering. `hasAny` tells an empty filter result apart from
 * an empty season: the first shows the clear-filter hint, the second the
 * onboarding card. Remount (via key) replays the stagger — the explorer keys
 * by filter for exactly this.
 */
export function FeedTimelineView({
  rows,
  hasAny,
  onClearFilter,
  seasonSlug,
  closed,
}: {
  seasonSlug?: string;
  closed?: boolean;
  rows: SerializedFeedRow[];
  hasAny: boolean;
  onClearFilter?: () => void;
}) {
  const { t, locale } = useI18n();
  const timeZone = usePlayerTimeZone();

  if (!hasAny) {
    return (
      <div className="hud-card p-10 text-center">
        <div className="mx-auto max-w-md">
          <div className="mx-auto mb-3 flex size-12 items-center justify-center border border-amber/20 bg-amber/5">
            <SparklesIcon className="h-6 w-6 text-amber" aria-hidden />
          </div>
          <p className="font-display text-lg uppercase tracking-wide text-amber">{closed ? t.feed.emptyHistory : t.feed.empty}</p>
          {!closed && <p className="mt-2 text-base text-dim">{t.feed.emptyHint}</p>}
          <div className="hazard-tape mt-6 h-1.5 opacity-60" aria-hidden />
        </div>
      </div>
    );
  }

  if (rows.length === 0) {
    return (
      <div className="hud-card p-10 text-center">
        <p className="font-mono text-sm uppercase tracking-widest text-dim">
          {t.feed.noFilterResults}
        </p>
        {onClearFilter ? (
          <button
            type="button"
            onClick={onClearFilter}
            className="hud-btn hud-btn-primary mt-4 inline-flex"
          >
            {t.feed.clearFilter}
          </button>
        ) : null}
      </div>
    );
  }

  const board = seasonSlug ? `/seasons/${encodeURIComponent(seasonSlug)}/board` : "/board";
  const run = closed ? seasonSlug : undefined;
  const timeFmt = new Intl.DateTimeFormat(dateLocales[locale], {
    hour: "2-digit",
    minute: "2-digit",
    timeZone,
  });
  const dateFmt = new Intl.DateTimeFormat(dateLocales[locale], {
    dateStyle: "long",
    timeZone,
  });
  // Shift the calendar day in the viewer's time zone, including on 23/25-hour days.
  const dayFmt = new Intl.DateTimeFormat("sv-SE", { timeZone });
  const today = dayFmt.format(new Date());
  const yesterday = new Date(Date.parse(today) - 86_400_000).toISOString().slice(0, 10);
  let lastDay = "";

  return (
    <div className="relative">
      <div className="pointer-events-none absolute bottom-0 left-[19px] top-2 w-px bg-dim/20" aria-hidden />
      <ul className="space-y-3">
        {groupTurns(rows).map(({ entry, move }, i) => {
          const p = payloadOf(entry);
          const outcome = entry.eventType === "game_passed" || entry.eventType === "game_dropped";
          // Draws and tasks already include the title in the sentence.
          const title = outcome ? str(p.title) : null;
          const cellType = str((move ? payloadOf(move) : p).cellType);
          const cellLabel = cellType && Object.hasOwn(t.core.cellTypes, cellType)
            ? t.core.cellTypes[cellType as keyof typeof t.core.cellTypes]
            : null;
          const rating = num(p.rating);
          const notes = outcome ? str(p.notes) ?? str(p.comment) ?? str(p.reason) : null;
          const { Icon, variant } = eventMeta(entry.eventType);
          const created = new Date(entry.createdAt);
          const dayKey = dayFmt.format(created);
          const showSeparator = dayKey !== lastDay;
          lastDay = dayKey;
          const day = dayKey === today ? t.feed.today : dayKey === yesterday ? t.feed.yesterday : dateFmt.format(created);

          return (
            <li
              key={entry.id}
              data-event-type={entry.eventType}
              className="animate-hud-rise"
              style={{ animationDelay: `${Math.min(i * 30, 300)}ms` }}
            >
              {showSeparator && <DaySeparator label={day} />}
              <div className="relative flex items-start gap-2 sm:gap-4">
                <span className={`relative z-10 mt-2 flex size-10 shrink-0 items-center justify-center border ${dotStyles[variant]} [clip-path:polygon(4px_0,100%_0,100%_calc(100%-4px),calc(100%-4px)_100%,0_100%,0_4px)]`}>
                  <Icon className="size-5" aria-hidden />
                </span>
                <div className="hud-card flex min-w-0 flex-1 items-start gap-3 p-3 sm:p-4">
                  {entry.username && (
                    <div className="hidden sm:block">
                      <Avatar entry={entry} fallback={t.feed.fallbackPlayer} run={run} />
                    </div>
                  )}
                  <div className="min-w-0 flex-1 [overflow-wrap:anywhere]">
                    <div className="mb-1 flex flex-wrap items-center justify-between gap-2 font-mono text-xs text-dim">
                      {entry.username && (
                        <Link className="hover:text-amber" href={profilePath(entry.username, run)}>@{entry.username}</Link>
                      )}
                      <time dateTime={entry.createdAt} title={`${dateFmt.format(created)} · ${timeZone}`}>
                        {timeFmt.format(created)}
                      </time>
                    </div>
                    <p className="text-base leading-snug text-zinc-200">
                      <EventLine entry={entry} t={t.feed} dict={t} locale={locale} board={board} run={run} />
                      {move && (
                        <span data-event-type={move.eventType}>
                          <Movement move={move} board={board} t={t.feed} />
                        </span>
                      )}
                    </p>
                    {(title || cellLabel || rating !== null) && (
                      <div className="mt-2 flex flex-wrap items-center gap-2">
                        {title && (
                          <span className="inline-flex max-w-full items-center gap-1.5 border border-amber/20 bg-amber/10 px-2 py-1 text-sm text-amber">
                            <CubeIcon className="size-4 shrink-0" aria-hidden />
                            <span>“{title}”</span>
                          </span>
                        )}
                        {cellLabel && (
                          <span className="border border-sky-400/20 bg-sky-500/10 px-2 py-1 text-sm text-sky-300">{cellLabel}</span>
                        )}
                        {rating !== null && (
                          <span className="inline-flex items-center gap-1 border border-amber/30 bg-amber/10 px-2 py-1 font-mono text-xs text-amber">
                            <StarIcon className="size-4" aria-hidden />{rating}/10
                          </span>
                        )}
                      </div>
                    )}
                    {notes && (
                      <p className="mt-3 whitespace-pre-wrap border-l-2 border-amber/30 pl-3 text-base leading-snug text-zinc-300">
                        “{notes}”
                      </p>
                    )}
                  </div>
                </div>
              </div>
            </li>
          );
        })}
      </ul>
    </div>
  );
}
