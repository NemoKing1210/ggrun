"use client";

import { useActionState, useCallback, useContext, useEffect, useRef, useState } from "react";
import {
  ArrowPathIcon,
  ArrowRightIcon,
  BoltIcon,
  BookOpenIcon,
  CheckCircleIcon,
  ClockIcon,
  ExclamationTriangleIcon,
  StarIcon,
  WrenchScrewdriverIcon,
  XCircleIcon,
} from "@heroicons/react/24/outline";
import { StarIcon as StarSolid } from "@heroicons/react/24/solid";

import styles from "./GameStage.module.css";
import { Switch } from "@/components/ui/Switch";
import { Textarea } from "@/components/ui/Textarea";
import { canStopAt } from "@/lib/engine/board/tactical-stops";
import type { Bypass } from "@/lib/engine/board/bypass";
import { canReachOnMain } from "@/lib/engine/board/fork-choice";
import { forkKey, type Fork } from "@/lib/engine/board/forks";
import { cellRule, type InspectableCell } from "@/components/board/cell-guide";
import { CELL_THEME } from "@/components/board/cell-theme";
import { CellTypeIcon } from "@/components/board/CellTypeIcon";
import { BypassPreview } from "@/components/board/field/BypassPreview";
import { TurnFeedbackContext, useTurnFeedbackAction } from "./turn-feedback";
import { AcceptedDifficulty, DifficultyOffer } from "./DifficultyChallenge";
import { GameCompany } from "./GameCompany";
import type { GamePeer } from "@/lib/modules/player/repository/game-tips";
import { InlineGameCarousel, GameRollReveal } from "@/components/dashboard/GameRollCarousel";
import { GameDetailsModal, toGameDetails } from "@/components/game/GameDetailsModal";
import { GameCategoryChips } from "@/components/game/GameCategoryChips";
import { GameMetaBadges } from "@/components/game/GameMetaBadges";
import { RollConditions, type RollConditionItem } from "@/components/dashboard/RollConditions";
import { Modal } from "@/components/ui/Modal";
import { DebugError } from "@/components/ui/DebugError";
import { resolveAction, rollAction, type PlayerActionState } from "@/lib/modules/player/actions/game";
import { useActionToast } from "@/components/ui/toast";
import { useI18n } from "@/lib/i18n/client";
import { format } from "@/lib/i18n/format";
/** Compact serializable game fields shown on the roll card. */
export interface GameSummary {
  title: string;
  platform: string | null;
  coverUrl: string | null;
  genres: string[];
  tags: string[];
  metacritic: number | null;
  rating: number | null;
  releasedAt: string | null;
  esrb: string | null;
  description: string | null;
  playtimeHours: number | null;
  stores: Array<{ store: string; url: string }> | null;
  website: string | null;
  externalSource: string | null;
}

export interface OpenRollView {
  id: string;
  game: GameSummary | null;
  rolledAt: string;
}

export interface PendingRerollView {
  id: string;
  reason: string;
  requestedAt: string;
  technical?: boolean;
}
export interface PendingCompletionView {
  id: string;
  outcome: "passed" | "dropped";
  reason: string | null;
  rating: number | null;
  requestedAt: string;
}

type PreviewGame = { title: string; coverUrl: string | null; platform: string | null };
type ForkOffer = Fork & { cells: readonly InspectableCell[] };

interface RollCardProps {
  bypass?: Bypass;
  fork?: ForkOffer;
  tacticalStops?: { available: number; position: number; finish: number; crossroads?: boolean };
  seasonPlayerId: string;
  openRoll: OpenRollView | null;
  pendingReroll: PendingRerollView | null;
  pendingCompletion: PendingCompletionView | null;
  rerollAvailability: "allowed" | "disabled" | "spent";
  /**
   * Whether a reroll waits for a judge (`rerolls.requireApproval`). Decides what
   * the reroll shows: nothing moves either way, but an instant reroll swaps the
   * game on the spot and gets the game carousel, a requested one gets a banner.
   */
  rerollNeedsApproval: boolean;
  /**
   * A judge approved a reroll of the open roll and the player has not used it
   * yet. Approval grants the reroll; pressing Reroll performs it — the new game
   * is drawn then, not at the judge's click.
   */
  rerollApproved: boolean | "technical";
  technicalReplacements?: boolean;
  lastDice: number[] | null;
  catalogGames?: PreviewGame[];
  /**
   * The open roll's turn waits for the player's reaction to the dice (wave B,
   * spec §7.4): it is answered in the reaction window, not reported again.
   */
  reacting?: boolean;
  /**
   * A choice of games waits for the player (wave C, IEE spec §7.12): there is
   * no roll to make until they take one in the panel above.
   */
  choosing?: boolean;
  /** The initial draw may start a timed challenge before the game is chosen. */
  openingChallenge?: boolean;
  difficultyChallenge?: "available" | "accepted";
  opener?: { title: string; hours: number | null };
  peers?: readonly GamePeer[];
  /** What the game in flight must be passed with (wave C, IEE spec §6.17). */
  conditions?: readonly RollConditionItem[];
}

const initialState: PlayerActionState = {};
const NO_CONDITIONS: readonly RollConditionItem[] = [];


function formatDuration(ms: number) {
  const s = Math.max(0, Math.floor(ms / 1000));
  const d = Math.floor(s / 86400);
  const h = Math.floor((s % 86400) / 3600);
  const m = Math.floor((s % 3600) / 60);
  const sec = s % 60;
  if (d > 0) return `${d}d ${h}h`;
  if (h > 0) return `${h}h ${m}m`;
  if (m > 0) return `${m}m ${sec}s`;
  return `${sec}s`;
}

function ModalHeader({ title, subtitle }: { title: string; subtitle?: string | null }) {
  return (
    <div>
      <h3 className="font-display text-lg uppercase tracking-widest">{title}</h3>
      {subtitle ? <p className="mt-1 truncate font-mono text-xs tracking-wide text-amber">{subtitle}</p> : null}
      <div className="hazard-tape mt-3 opacity-60" aria-hidden />
    </div>
  );
}

type CarouselPhase = "idle" | "spinning" | "decelerating" | "revealed";

function ForkPreview({ fork, short }: { fork: ForkOffer; short: boolean }) {
  const { t } = useI18n();
  const f = t.board.forks;
  return (
    <>
      <h4 className="font-display text-sm uppercase tracking-wide text-amber">
        {format(f.heading, { start: fork.start, end: fork.end })}
      </h4>
      {([false, true] as const).map((isShort) => {
        const label = isShort ? f.short : f.main;
        const cells = fork.cells.filter((cell) => (cell.position > fork.mainEnd) === isShort);
        return (
          <div key={label} className={`flex flex-wrap items-center justify-between gap-2 border-l-2 pl-2 ${short === isShort ? "border-amber text-amber" : "border-dim/40 text-zinc-300"}`}>
            <span className="text-base font-semibold">{label}</span>
            <ol aria-label={label} className="flex flex-wrap gap-1">
              {cells.map((cell) => {
                const { position, cellType } = cell;
                const { points, target, steps } = cellRule(cell);
                const amount = points ? (points > 0 ? `+${points}` : points) : null;
                const shift = steps && target === undefined
                  ? format(t.board.bypass.shift, { n: steps > 0 ? `+${steps}` : steps }) : null;
                const caption = [`#${position}`, t.core.cellTypes[cellType],
                  amount !== null && format(t.board.cell.amount, { n: amount }),
                  shift,
                  target !== undefined && format(t.board.cell.teleportTarget, { n: target }),
                ].filter(Boolean).join(" · ");
                return (
                  <li key={position} title={caption} aria-label={caption}
                    className={`flex min-w-11 items-center justify-center gap-1 border px-1.5 py-1 font-mono text-xs text-zinc-100 ${CELL_THEME[cellType].box}`}>
                    {cellType !== "normal" && <CellTypeIcon type={cellType} className="size-4" />}
                    #{position}
                    {amount !== null && <strong className={(points ?? 0) > 0 ? "text-emerald-300" : "text-red-300"}>{amount}</strong>}
                    {shift && <strong>{shift}</strong>}
                    {target !== undefined && <>
                      <ArrowRightIcon className="size-3" aria-hidden />
                      <strong className="text-violet-300">#{target}</strong>
                    </>}
                  </li>
                );
              })}
            </ol>
          </div>
        );
      })}
      <p className="text-base leading-snug text-zinc-300">{f.details}</p>
    </>
  );
}

/** Choices expire when the dialog or the offered route changes. */
function PassPlan({ target, bypass, fork, pending }: { target: number | null; bypass?: Bypass; fork?: ForkOffer; pending: boolean }) {
  const { t } = useI18n();
  const [choice, setChoice] = useState<"main" | "stop" | "bypass">("main");
  const routeKey = fork ? forkKey(fork) : bypass?.key;
  return (
    <div className="flex flex-col gap-2">
      {routeKey && <div className="space-y-2 border border-sky-300/40 bg-sky-950/30 p-3">
        {fork ? <ForkPreview fork={fork} short={choice === "bypass"} /> : bypass && <BypassPreview lane={bypass} />}
        <Switch checked={choice === "bypass"} disabled={pending}
          onChange={(v) => setChoice(v ? "bypass" : "main")} label={fork ? t.board.forks.choose : t.board.bypass.choose} />
        {choice === "bypass" && <input type="hidden" name="bypass" value={routeKey} />}
      </div>}
      {target !== null && <div className="border border-amber/40 bg-amber/5 p-3">
        <Switch checked={choice === "stop"} disabled={pending}
          onChange={(v) => setChoice(v ? "stop" : "main")} label={format(t.iee.stops.confirm, { position: target })} />
        <p className="mt-2 text-sm leading-snug text-zinc-300">{t.iee.stops.cost}</p>
        {choice === "stop" && <input type="hidden" name="stopAt" value={target} />}
      </div>}
      {target !== null && routeKey && <p className="text-base text-dim">{fork ? t.board.forks.exclusive : t.board.bypass.exclusive}</p>}
    </div>
  );
}

export default function RollCard({
  bypass,
  fork,
  tacticalStops,
  seasonPlayerId,
  openRoll,
  pendingReroll,
  pendingCompletion,
  rerollAvailability,
  rerollNeedsApproval,
  rerollApproved: approved,
  technicalReplacements = false,
  lastDice,
  catalogGames = [],
  reacting = false,
  choosing = false,
  openingChallenge = false,
  difficultyChallenge,
  opener,
  peers = [],
  conditions = NO_CONDITIONS,
}: RollCardProps) {
  const { t } = useI18n();
  const d = t.core.dashboard;
  const technical = d.technical;
  const challenge = d.difficultyChallenge;
  // Keep the accepted roll locked while the server refresh is in flight.
  const [acceptedRoll, setAcceptedRoll] = useState<string>();
  const [confirmedRoll, setConfirmedRoll] = useState<string>();
  const accepted = !!openRoll && (difficultyChallenge === "accepted" || acceptedRoll === openRoll.id);
  const confirmed = accepted && confirmedRoll === openRoll.id;
  const [rollState, rollFormAction, rollPending] = useActionState(rollAction, initialState);
  const resolveWithFeedback = useTurnFeedbackAction(resolveAction);
  const { confirmedTurnId, goal } = useContext(TurnFeedbackContext) ?? {};
  const marker = tacticalStops?.available && canStopAt(goal, tacticalStops.position, tacticalStops.finish)
    ? goal : null;
  const offRoute = marker !== null && tacticalStops?.crossroads &&
    !canReachOnMain({ size: tacticalStops.finish + 1, loop: false, crossroads: true }, tacticalStops.position, marker);
  const stopTarget = offRoute ? null : marker;
  const [resolveState, resolveFormAction, resolvePending] = useActionState(resolveWithFeedback, initialState);
  const [rerollState, rerollFormAction, rerollPending] = useActionState(resolveAction, initialState);
  // A technical request always waits for a judge, even when normal rerolls are instant.
  const [requestState, requestTechnical, requestPending] = useActionState(resolveAction, initialState);
  const [technicalReason, setTechnicalReason] = useState("");
  useActionToast(rollState);
  useActionToast(resolveState);
  useActionToast(rerollState);
  const [modal, setModal] = useState<"drop" | "pass" | "reroll" | "technical" | "details" | null>(null);
  // Modal keeps its children through the exit animation, even on a quick reopen.
  const [passDialog, setPassDialog] = useState(0);
  const [now, setNow] = useState<number | null>(null);

  const [carouselPhase, setCarouselPhase] = useState<CarouselPhase>("idle");
  const [targetIdx, setTargetIdx] = useState<number | null>(null);
  const [carouselGames, setCarouselGames] = useState<PreviewGame[]>(catalogGames);
  const prevOpenRollId = useRef<string | null>(openRoll?.id ?? null);
  const hasMounted = useRef(false);

  useEffect(() => {
    setNow(Date.now());
    const id = window.setInterval(() => setNow(Date.now()), 1000);
    return () => window.clearInterval(id);
  }, []);

  const handleDecelerateEnd = useCallback(() => setCarouselPhase("revealed"), []);

  // start spinning when rollPending becomes true — or when an instant reroll
  // is on its way, which also hands the player a new game
  // Instant: the season needs no approval, or a judge has already given it.
  const freeSwap = approved === "technical" && technicalReplacements;
  const technicalDisabled = approved === "technical" && !technicalReplacements;
  const rerollLocked = approved === "technical" ? technicalDisabled : accepted || rerollAvailability !== "allowed";
  const rerollApproved = !!approved && !rerollLocked;
  const rerollIsInstant = !rerollNeedsApproval || rerollApproved;
  const instantRerollPending = rerollPending && rerollIsInstant;
  const rerollFromId = useRef<string | null>(null);
  useEffect(() => {
    // A reroll starts from a game already on screen, so the carousel is usually
    // still "revealed" from the roll that produced it, not "idle".
    const canStart = carouselPhase === "idle" || (instantRerollPending && carouselPhase === "revealed");
    if ((rollPending || instantRerollPending) && canStart) {
      if (instantRerollPending) rerollFromId.current = openRoll?.id ?? null;
      setCarouselGames(catalogGames.length ? catalogGames : []);
      setTargetIdx(null);
      setCarouselPhase("spinning");
    }
  }, [rollPending, instantRerollPending, carouselPhase, catalogGames, openRoll]);

  // An instant reroll that did not produce a new game (refused, or the pool ran
  // out) must not leave the carousel spinning over the old one.
  useEffect(() => {
    if (rerollPending || carouselPhase !== "spinning" || rerollFromId.current === null) return;
    if ((openRoll?.id ?? null) !== rerollFromId.current) {
      rerollFromId.current = null;
      return;
    }
    const t = setTimeout(() => {
      rerollFromId.current = null;
      setCarouselPhase("idle");
    }, rerollState.error ? 0 : 3500);
    return () => clearTimeout(t);
  }, [rerollPending, carouselPhase, openRoll, rerollState.error]);

  // when a new openRoll appears while spinning, find target and decelerate
  useEffect(() => {
    if (!hasMounted.current) {
      hasMounted.current = true;
      prevOpenRollId.current = openRoll?.id ?? null;
      return;
    }
    const prevId = prevOpenRollId.current;
    const newId = openRoll?.id ?? null;
    // new roll created
    if (newId && newId !== prevId && carouselPhase === "spinning") {
      const pool = catalogGames.slice(0, 14);
      let idx = -1;
      if (openRoll?.game) {
        idx = pool.findIndex((g) => g.title === openRoll.game!.title);
        if (idx === -1) {
          const poolLen = pool.length;
          const insertAt = poolLen === 0 ? 0 : Math.floor(Math.random() * Math.min(poolLen, 8));
          pool.splice(insertAt, 0, {
            title: openRoll.game.title,
            coverUrl: openRoll.game.coverUrl,
            platform: openRoll.game.platform,
          });
          idx = insertAt;
          if (pool.length > 14) pool.pop();
        }
      } else {
        idx = 0;
      }
      setCarouselGames(pool);
      setTargetIdx(idx >= 0 ? idx : 0);
      setCarouselPhase("decelerating");
    }
    prevOpenRollId.current = newId;

    // if roll was resolved (openRoll cleared) reset carousel after reveal
    if (!newId && prevId && carouselPhase === "revealed") {
      const timer = setTimeout(() => setCarouselPhase("idle"), 600);
      return () => clearTimeout(timer);
    }
    if (!newId && carouselPhase !== "idle" && carouselPhase !== "spinning" && carouselPhase !== "decelerating") {
      if (carouselPhase === "revealed" && !newId) {
        const t = setTimeout(() => {
          setCarouselPhase("idle");
          setTargetIdx(null);
        }, 500);
        return () => clearTimeout(t);
      }
    }
  }, [openRoll, carouselPhase, catalogGames]);

  // A roll that opened a choice of games brings no roll to land on (spec §7.12): the carousel stops at once.
  useEffect(() => {
    if (choosing && !rollPending && carouselPhase === "spinning") setCarouselPhase("idle");
  }, [choosing, rollPending, carouselPhase]);

  // if rollPending finished but no openRoll appeared (error), reset to idle after longer grace
  useEffect(() => {
    const currentId = (openRoll as OpenRollView | null)?.id ?? null;
    if (!rollPending && carouselPhase === "spinning" && !openRoll) {
      const capturedPrev = prevOpenRollId.current;
      const capturedNewId = currentId;
      const t = setTimeout(() => {
        if (!capturedPrev || capturedPrev === capturedNewId) {
          setCarouselPhase("idle");
        }
      }, 3500);
      return () => clearTimeout(t);
    }
  }, [rollPending, carouselPhase, openRoll]);

  const prevResolvePending = useRef(false);
  useEffect(() => {
    if (confirmedTurnId) setModal(null);
  }, [confirmedTurnId]);
  useEffect(() => {
    if (prevResolvePending.current && !resolvePending && !resolveState.error) setModal(null);
    prevResolvePending.current = resolvePending;
  }, [resolvePending, resolveState.error]);

  const prevRerollPending = useRef(false);
  useEffect(() => {
    if (prevRerollPending.current && !rerollPending && !rerollState.error) setModal(null);
    prevRerollPending.current = rerollPending;
  }, [rerollPending, rerollState.error]);

  const prevRequestPending = useRef(false);
  useEffect(() => {
    if (prevRequestPending.current && !requestPending && !requestState.error) {
      setModal(null);
      setTechnicalReason("");
    }
    prevRequestPending.current = requestPending;
  }, [requestPending, requestState.error]);

  const busy = rollPending || resolvePending || rerollPending || requestPending;
  const error = openRoll ? resolveState.error : rollState.error;
  const showPendingBanner = !!pendingReroll && !!openRoll;
  const showCompletionPending = !!pendingCompletion && !!openRoll;
  const showReacting = reacting && !!openRoll;
  const showCarousel = carouselPhase === "spinning" || carouselPhase === "decelerating";
  const locked = busy || showPendingBanner || showCompletionPending || showReacting;
  const game = openRoll?.game;
  const showIdle = !openRoll && carouselPhase === "idle";
  const canRequestTechnical = !!openRoll && technicalReplacements && !approved &&
    !showPendingBanner && !showCompletionPending && !showReacting && !showCarousel;
  const pendingLabel = pendingReroll?.technical ? technical.pending : d.rerollPending;
  const rerollLabel = showPendingBanner ? pendingLabel : showCompletionPending ? d.pendingLabel
    : freeSwap ? technical.replace : rerollApproved ? d.rerollApprovedButton : d.rerollButton;
  const rerollTitle = technicalDisabled ? technical.unavailable : freeSwap ? technical.cost
    : accepted ? challenge.lock
    : rerollAvailability === "disabled" ? d.rerollDisabledTitle : rerollLocked ? d.rerollLockedTitle
    : rerollApproved ? d.rerollApprovedHint : rerollLabel;
  const rerollButton = (
    <button
      type="button"
      className={`hud-btn inline-flex min-h-11 items-center justify-center gap-1.5 ${rerollApproved ? "hud-btn-primary" : ""}`}
      disabled={locked || rerollLocked}
      title={rerollTitle}
      onClick={() => setModal("reroll")}
    >
      <ArrowPathIcon className="size-4 shrink-0" aria-hidden />
      {rerollLabel}
    </button>
  );

  return (
    <section className={`hud-card overflow-hidden p-0 ${styles.stage}`}>
      <div className="flex flex-wrap items-center gap-x-2 gap-y-1 border-b border-[#3d3d34] bg-raised/40 px-3 py-2 sm:px-4 sm:py-3">
        <span className="relative inline-flex size-2.5 items-center justify-center" aria-hidden>
          <span className="absolute inline-flex size-2.5 animate-ping bg-amber opacity-40 [clip-path:polygon(2px_0,100%_0,100%_calc(100%-2px),calc(100%-2px)_100%,0_100%,0_2px)]" />
          <span className="relative inline-block size-2 bg-amber [clip-path:polygon(2px_0,100%_0,100%_calc(100%-2px),calc(100%-2px)_100%,0_100%,0_2px)]" />
        </span>
        <h2 className="font-display text-sm uppercase tracking-wide text-amber">{d.currentGame}</h2>
        {openRoll && now ? (
          <span className="ml-auto inline-flex items-center gap-1.5 font-mono text-[11px] tracking-wide text-dim">
            <ClockIcon className="size-3.5" aria-hidden />
            {format(d.rolledAt, { time: formatDuration(now - new Date(openRoll.rolledAt).getTime()) })}
          </span>
        ) : (
          <span className="ml-auto hidden font-mono text-[10px] uppercase tracking-widest text-dim sm:inline">{"// ACTIVE ROLL"}</span>
        )}
      </div>

      <div className="p-3 sm:p-4">
        {showPendingBanner ? (
          <div className="mb-4 border border-amber/50 bg-amber/10 p-3 [clip-path:polygon(6px_0,100%_0,100%_calc(100%-6px),calc(100%-6px)_100%,0_100%,0_6px)]">
            <div className="flex items-center gap-2 font-mono text-xs font-semibold uppercase tracking-widest text-amber">
              <ExclamationTriangleIcon className="size-4" aria-hidden />
              {pendingReroll?.technical ? technical.label : d.rerollPending} · {d.awaitingModeration}
            </div>
            {!pendingReroll!.technical && <p className="mt-2 border-l-2 border-amber/40 pl-2 text-sm leading-snug">{pendingReroll!.reason}</p>}
            <p className="mt-2 flex items-center gap-1.5 font-mono text-xs text-dim">
              <ClockIcon className="size-3.5" aria-hidden />
              {now ? format(d.timeAgo, { time: formatDuration(now - new Date(pendingReroll!.requestedAt).getTime()) }) : ""}
            </p>
            <p className="mt-1 text-base leading-snug text-zinc-300">{pendingReroll!.technical ? technical.pendingHint : d.rerollPendingHint}</p>
          </div>
        ) : null}
        {rerollApproved && openRoll ? (
          <div className="mb-4 border border-military/50 bg-military/10 p-3 [clip-path:polygon(6px_0,100%_0,100%_calc(100%-6px),calc(100%-6px)_100%,0_100%,0_6px)]">
            <div className="flex items-center gap-2 font-mono text-xs font-semibold uppercase tracking-widest text-military">
              <CheckCircleIcon className="size-4" aria-hidden />
              {freeSwap ? technical.approved : d.rerollApprovedBanner}
            </div>
            <p className="mt-1 text-base leading-snug text-zinc-300">{freeSwap ? technical.cost : d.rerollApprovedHint}</p>
          </div>
        ) : null}
        {technicalDisabled && openRoll && <p className="mb-4 border-l-2 border-amber pl-3 text-base">{technical.unavailable}</p>}
        {showCompletionPending ? (
          <div className="mb-4 border border-emerald-500/50 bg-emerald-500/10 p-3 [clip-path:polygon(6px_0,100%_0,100%_calc(100%-6px),calc(100%-6px)_100%,0_100%,0_6px)]">
            <div className="flex items-center gap-2 font-mono text-xs font-semibold uppercase tracking-widest text-emerald-400">
              <ClockIcon className="size-4" aria-hidden />
              {pendingCompletion!.outcome === "passed" ? d.completionPendingLabel : d.dropPendingLabel} · {d.awaitingModeration}
            </div>
            {pendingCompletion!.reason ? <p className="mt-2 border-l-2 border-emerald-500/40 pl-2 text-sm leading-snug">{pendingCompletion!.reason}</p> : null}
            {pendingCompletion!.rating ? <p className="mt-1 font-mono text-xs text-amber">{format(d.ratingValue, { value: pendingCompletion!.rating })}</p> : null}
            <p className="mt-2 flex items-center gap-1.5 font-mono text-xs text-dim">
              <ClockIcon className="size-3.5" aria-hidden />
              {now ? format(d.timeAgo, { time: formatDuration(now - new Date(pendingCompletion!.requestedAt).getTime()) }) : ""}
            </p>
            <p className="mt-1 font-mono text-[11px] leading-snug text-dim">{d.awaitingReview}</p>
          </div>
        ) : null}

        {showReacting ? (
          <div className="mb-4 border border-amber/50 bg-amber/10 p-3 [clip-path:polygon(6px_0,100%_0,100%_calc(100%-6px),calc(100%-6px)_100%,0_100%,0_6px)]">
            <div className="flex items-center gap-2 font-mono text-xs font-semibold uppercase tracking-widest text-amber">
              <BoltIcon className="size-4" aria-hidden />
              {t.iee.reaction.heading}
            </div>
            <p className="mt-1 text-sm leading-snug text-zinc-300">{t.iee.reaction.rollCardHint}</p>
          </div>
        ) : null}

        {/* carousel states */}
        {showCarousel ? (
          <div className="flex flex-col gap-4">
            <InlineGameCarousel
              games={carouselGames}
              phase={carouselPhase === "spinning" ? "spinning" : "decelerating"}
              targetIndex={targetIdx}
              onDecelerateEnd={handleDecelerateEnd}
            />
            <div className="flex flex-wrap items-center justify-center gap-3">
              <p className="text-center text-base text-zinc-300" role="status">{carouselPhase === "spinning" ? d.rolling : d.gameReady}</p>
              {carouselPhase === "decelerating" && (
                <button type="button" className="hud-btn min-h-11" onClick={handleDecelerateEnd}>{d.skipReveal}</button>
              )}
            </div>
          </div>
        ) : openRoll ? (
          game ? (
            <>
              <GameRollReveal key={openRoll.id} game={game} fresh={carouselPhase === "revealed"}>
                <RollConditions conditions={conditions} />
                <div className={styles.metadata}>
                  <GameMetaBadges game={game} />
                  <GameCategoryChips genres={game.genres} tags={game.tags} limit={2} className="mt-2" />
                  <p className="mt-2 line-clamp-3 text-base leading-snug text-zinc-300">{game.description || d.rollHint}</p>
                </div>
              </GameRollReveal>
              {accepted ? <AcceptedDifficulty /> : difficultyChallenge === "available" && !approved &&
                !showPendingBanner && !showCompletionPending && !showReacting && !choosing && (
                  <DifficultyOffer key={`difficulty-${openRoll.id}`} rollId={openRoll.id} game={game.title}
                    technical={technicalReplacements} disabled={busy} onAccept={setAcceptedRoll} />
                )}
              <div className={styles.actions}>
                <button type="button" className="hud-btn hud-btn-primary" onClick={() => setModal("details")}>
                  <BookOpenIcon aria-hidden />{t.core.gameInfo.details}
                </button>
                <button type="button" className="hud-btn" disabled={locked} onClick={() => {
                  setPassDialog((n) => n + 1);
                  setConfirmedRoll(undefined);
                  setModal("pass");
                }}>
                  <CheckCircleIcon className="text-emerald-400" aria-hidden />{d.passedButton}
                </button>
                <button type="button" className="hud-btn" disabled={locked} onClick={() => setModal("drop")}>
                  <XCircleIcon className="text-red-400" aria-hidden />{d.dropButton}
                </button>
                {rerollButton}
              </div>
              <GameCompany key={`company-${openRoll.id}`} title={game.title} peers={peers} />
            </>
          ) : (
            <div className="border border-danger/30 bg-danger/5 p-4">
              <span className="font-mono text-xs text-dim">NO ENTRY</span>
              <p className="flex items-center gap-1.5 text-lg text-red-400"><ExclamationTriangleIcon className="size-5" aria-hidden />{d.missingCatalogEntry}</p>
              {accepted && <AcceptedDifficulty />}
              {!canRequestTechnical && !freeSwap && !pendingReroll?.technical && <p className="mt-2 text-base">{d.missingCatalogHint}</p>}
              <div className="mt-3 flex flex-wrap gap-2">
                {freeSwap && rerollButton}
                <button type="button" className="hud-btn hud-btn-danger min-h-11" disabled={locked} onClick={() => setModal("drop")}>{d.resetRoll}</button>
              </div>
            </div>
          )
        ) : showIdle ? (
          <form action={rollFormAction} className={styles.draw}>
            <input type="hidden" name="seasonPlayerId" value={seasonPlayerId} />
            {!choosing && (
              <>
                <div className={styles.deck} aria-hidden><span><BoltIcon className="size-9" /></span></div>
                <span className="font-mono text-[11px] tracking-widest text-amber">{"// READY TO ROLL"}</span>
                <p className="font-display text-xl uppercase leading-tight tracking-wide">{d.noCurrentGame}</p>
                {openingChallenge && (
                  <p className="max-w-md text-base leading-snug text-amber [overflow-wrap:anywhere]">
                    {opener ? <>
                      {format(d.company.opening, { title: opener.title })}
                      <span className="block text-zinc-300">{opener.hours === null ? d.company.untimed
                        : format(d.company.timed, { hours: opener.hours })}</span>
                    </> : t.rules.ieeFirstRoll}
                  </p>
                )}
              </>
            )}
            <button type="submit" className="hud-btn hud-btn-primary inline-flex min-h-12 items-center justify-center gap-2 px-7 text-base" disabled={busy || choosing}>
              <BoltIcon className="size-5" aria-hidden />{rollPending ? d.rolling : d.rollButton}
            </button>
            <span className={`max-w-md text-base leading-snug ${choosing ? "text-amber" : "text-zinc-300"}`}>{choosing ? d.choosingHint : d.shuffleLockHint}</span>
          </form>
        ) : null}

        {error ? (
          <div role="alert" className="mt-4 border border-danger/30 bg-danger/10 p-3 [clip-path:polygon(6px_0,100%_0,100%_calc(100%-6px),calc(100%-6px)_100%,0_100%,0_6px)]">
            <div className="flex items-center gap-2 font-mono text-xs font-semibold uppercase tracking-widest text-danger">
              <XCircleIcon className="size-4" aria-hidden /> {d.errorLabel}
            </div>
            <p className="mt-1 text-sm text-danger">{error}</p>
            <DebugError debug={openRoll ? resolveState.debug : rollState.debug} title="game" />
          </div>
        ) : null}

        {canRequestTechnical && (
          <div className="mt-3 flex flex-wrap items-center gap-x-3 gap-y-2 border-t border-[#47473b] pt-3">
            <p className="min-w-0 flex-1 basis-52 text-base leading-snug text-zinc-300">{technical.hint}</p>
            <button type="button" className="hud-btn inline-flex min-h-11 items-center justify-center gap-2 text-sm"
              disabled={busy} onClick={() => setModal("technical")}>
              <WrenchScrewdriverIcon className="size-4 shrink-0 text-amber" aria-hidden />
              {technical.label}
            </button>
          </div>
        )}
        {tacticalStops && !showCompletionPending && !reacting && tacticalStops.position < tacticalStops.finish - 1 && (
          <div className="mt-4 flex flex-wrap items-baseline gap-x-3 gap-y-1 border-l-2 border-amber pl-3 text-sm">
            <span className="font-mono text-amber">{format(t.iee.stops.balance, { count: tacticalStops.available })}</span>
            <span className="text-zinc-300">
              {!tacticalStops.available ? t.iee.stops.earn : offRoute ? t.board.forks.offRoute : stopTarget === null
                ? t.iee.stops.mark : format(t.iee.stops.ready, { position: stopTarget })}
            </span>
          </div>
        )}
        {lastDice && lastDice.length > 0 && (
          <div className="mt-4 flex flex-wrap items-center justify-between gap-2 border-t border-[#47473b] pt-3">
            <span className="inline-flex items-center gap-2 font-mono text-[11px] uppercase tracking-widest text-dim">
              <StarIcon className="size-4" aria-hidden />{d.lastRoll}
            </span>
            <span className="ammo-counter text-base text-amber" aria-label={format(d.diceResult, { values: lastDice.join(" + ") })}>
              {lastDice.join(" + ")}{lastDice.length > 1 ? ` = ${lastDice.reduce((a, b) => a + b, 0)}` : ""}
            </span>
          </div>
        )}
      </div>

      <Modal open={modal === "drop" && !!openRoll} onClose={() => setModal(null)}>
        <ModalHeader title={d.dropModalTitle} subtitle={openRoll?.game?.title ?? null} />
        {accepted && <AcceptedDifficulty />}
        <p className="mt-2 text-sm text-zinc-300">{d.publicNote}</p>
        <form action={resolveFormAction} className="mt-4 flex flex-col gap-3">
          <input type="hidden" name="seasonPlayerId" value={seasonPlayerId} />
          <input type="hidden" name="rollId" value={openRoll?.id ?? ""} />
          <input type="hidden" name="outcome" value="dropped" />
          <label className="text-sm">
            <span className="font-mono text-xs uppercase tracking-widest text-dim">{d.dropReasonLabel} *</span>
            <textarea name="reason" required minLength={5} rows={3} placeholder={d.dropReasonPlaceholder} className="mt-1" disabled={resolvePending} />
          </label>
          <div className="flex gap-2 pt-2">
            <button type="submit" className="hud-btn hud-btn-danger inline-flex items-center gap-1.5" disabled={resolvePending}>
              <XCircleIcon className="size-4" aria-hidden /> {d.dropButton}
            </button>
            <button type="button" className="hud-btn" onClick={() => setModal(null)} disabled={resolvePending}>
              {d.cancel}
            </button>
          </div>
        </form>
      </Modal>

      <Modal open={modal === "pass" && !!openRoll} onClose={() => setModal(null)}>
        <ModalHeader title={d.passModalTitle} subtitle={openRoll?.game?.title ?? null} />
        <RollConditions conditions={conditions} />
        {accepted && <AcceptedDifficulty />}
        <p className="mt-2 text-sm text-zinc-300">{d.publicNote}</p>
        <form action={resolveFormAction} className="mt-4 flex flex-col gap-3"
          onSubmit={(event) => { if (accepted && !confirmed) event.preventDefault(); }}>
          <input type="hidden" name="seasonPlayerId" value={seasonPlayerId} />
          <input type="hidden" name="rollId" value={openRoll?.id ?? ""} />
          <input type="hidden" name="outcome" value="passed" />
          {accepted && (
            <div className="space-y-2">
              <Switch checked={confirmed} disabled={resolvePending} label={challenge.attest}
                onChange={(checked) => setConfirmedRoll(checked ? openRoll.id : undefined)} />
              {confirmed && <input type="hidden" name="difficultyConfirmed" value="1" />}
              <p className="text-base leading-snug text-zinc-300">{challenge.evidence}</p>
            </div>
          )}
          {modal === "pass" && (stopTarget !== null || bypass || fork) && (
            <PassPlan key={`${passDialog}-${openRoll?.id}-${stopTarget}-${bypass?.key}-${fork?.start}`}
              target={stopTarget} bypass={bypass} fork={fork} pending={resolvePending} />
          )}
          <label className="text-sm">
            <span className="font-mono text-xs uppercase tracking-widest text-dim">{d.passCommentLabel}</span>
            <textarea name="comment" rows={3} placeholder={d.passCommentPlaceholder} className="mt-1" disabled={resolvePending} />
          </label>
          <label className="text-sm">
            <span className="flex items-center gap-1.5 font-mono text-xs uppercase tracking-widest text-dim">
              <StarSolid className="size-3.5 text-amber" aria-hidden /> {d.ratingLabel}
            </span>
            <input name="rating" type="number" min={1} max={10} step={1} placeholder={d.ratingPlaceholder} className="mt-1" disabled={resolvePending} />
          </label>
          <div className="flex gap-2 pt-2">
            <button type="submit" className="hud-btn hud-btn-primary inline-flex items-center gap-1.5" disabled={resolvePending || (accepted && !confirmed)}>
              <CheckCircleIcon className="size-4" aria-hidden /> {d.submit}
            </button>
            <button type="button" className="hud-btn" onClick={() => setModal(null)} disabled={resolvePending}>
              {d.cancel}
            </button>
          </div>
        </form>
      </Modal>

      <Modal open={modal === "technical" && canRequestTechnical} onClose={() => { if (!requestPending) setModal(null); }}>
        <ModalHeader title={technical.label} subtitle={game?.title} />
        <p className="mt-3 border-l-2 border-amber pl-3 text-base leading-snug">{technical.cost}</p>
        <form action={requestTechnical} className="mt-4 flex flex-col gap-3">
          <input type="hidden" name="seasonPlayerId" value={seasonPlayerId} />
          <input type="hidden" name="rollId" value={openRoll?.id ?? ""} />
          <input type="hidden" name="outcome" value="rerolled" />
          <input type="hidden" name="technical" value="1" />
          <label>
            <span className="text-base">{technical.reason}</span>
            <Textarea name="reason" required minLength={5} rows={3} placeholder={technical.placeholder}
              className="mt-1" value={technicalReason} onChange={(event) => setTechnicalReason(event.target.value)}
              disabled={requestPending} />
          </label>
          <p className="text-base leading-snug text-zinc-300">{technical.privacy}</p>
          {requestState.error && <p role="alert" className="text-base text-danger">{requestState.error}</p>}
          <div className="flex flex-wrap gap-2">
            <button type="submit" className="hud-btn hud-btn-primary min-h-11"
              disabled={requestPending || technicalReason.trim().length < 5}>
              {requestPending ? t.core.common.working : technical.request}
            </button>
            <button type="button" className="hud-btn min-h-11" disabled={requestPending} onClick={() => setModal(null)}>
              {d.cancel}
            </button>
          </div>
        </form>
      </Modal>

      <Modal open={modal === "reroll" && !!openRoll && !rerollLocked} onClose={() => setModal(null)}>
        <ModalHeader title={freeSwap ? technical.confirm : rerollIsInstant ? d.rerollModalTitleNow : d.rerollModalTitle} subtitle={openRoll?.game?.title ?? null} />
        {!rerollIsInstant && <p className="mt-2 text-sm text-zinc-300">{d.publicNote}</p>}
        <form action={rerollFormAction} className="mt-4 flex flex-col gap-3">
          <input type="hidden" name="seasonPlayerId" value={seasonPlayerId} />
          <input type="hidden" name="rollId" value={openRoll?.id ?? ""} />
          <input type="hidden" name="outcome" value="rerolled" />
          {/* An approved reroll was argued for already; the request carries the reason. */}
          {rerollApproved ? null : (
            <label className="text-sm">
              <span className="font-mono text-xs uppercase tracking-widest text-dim">{d.rerollReasonLabel} *</span>
              <textarea name="reason" required minLength={5} rows={3} placeholder={d.rerollReasonPlaceholder} className="mt-1" disabled={rerollPending} />
            </label>
          )}
          <p className="border border-dim/20 bg-background/40 px-2 py-2 font-mono text-xs leading-relaxed text-dim [clip-path:polygon(4px_0,100%_0,100%_calc(100%-4px),calc(100%-4px)_100%,0_100%,0_4px)]">
            {freeSwap ? technical.cost : rerollApproved ? d.rerollConfirmApproved : rerollNeedsApproval ? d.rerollConfirm : d.rerollConfirmInstant}
          </p>
          {rerollState.error ? <p className="text-sm text-danger">{rerollState.error}</p> : null}
          <div className="flex gap-2 pt-2">
            <button type="submit" className="hud-btn inline-flex items-center gap-1.5" disabled={rerollPending}>
              <ArrowPathIcon className="size-4" aria-hidden /> {freeSwap ? technical.replace : d.submit}
            </button>
            <button type="button" className="hud-btn" onClick={() => setModal(null)} disabled={rerollPending}>
              {d.cancel}
            </button>
          </div>
        </form>
      </Modal>


      <GameDetailsModal
        game={modal === "details" && openRoll && openRoll.game ? toGameDetails(openRoll.game as unknown as Record<string, unknown>) : null}
        onClose={() => setModal(null)}
      />
    </section>
  );
}
