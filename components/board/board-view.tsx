"use client";

import { createContext, useContext, useEffect, useLayoutEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { AnimatePresence, MotionConfig, motion } from "framer-motion";
import Link from "next/link";
import { BoardBar } from "./BoardBar";
import type { BoardCharacterProps } from "./BoardCharacter";
import {
  ArrowPathIcon,
  ArrowRightIcon,
  Bars3Icon,
  CheckCircleIcon,
  ClockIcon,
  MapIcon,
  PhotoIcon,
  PuzzlePieceIcon,
  QueueListIcon,
  SignalIcon,
  Squares2X2Icon,
  TrophyIcon,
  UserGroupIcon,
  XCircleIcon,
} from "@heroicons/react/24/outline";

import type { BoardCell, GameRoll, SeasonPlayer } from "@/db/schema";

import { PeerInventoryButton } from "@/components/dashboard/PeerInventoryButton";
import { AdventureMap, type AdventureMapProps } from "./adventure/AdventureMap";
import { RouteField } from "./field/RouteField";
import type { RouteMilestones } from "./field/Milestones";
import { Lighthouse } from "./Lighthouse";
import { ExpeditionPanel } from "./ExpeditionPanel";
import type { ExpeditionSite } from "@/lib/modules/game/service/expedition";
import type { LighthouseProgress } from "@/lib/modules/season/service/lighthouse";
import { useFieldGoal } from "./field/use-field-goal";
import type { PassRules } from "./field/plan";
import { useBoardJourneys } from "./adventure/use-board-journeys";
import { withCurrentGames } from "./adventure/current-games";
import { CELL_THEME } from "./cell-theme";
import { CellDetailsDialog } from "./CellDetailsDialog";
import { cellRule, type CellGuideSettings } from "./cell-guide";
import { CellTypeIcon } from "./CellTypeIcon";
export { CellTypeIcon } from "./CellTypeIcon";
import { format } from "@/lib/i18n/format";
import { useI18n } from "@/lib/i18n/client";
import { AvatarFallback } from "@/components/ui/AvatarFallback";
import { AvatarWithPresence } from "@/components/ui/Presence";
import { BotBadge } from "@/components/ui/BotBadge";
import { isBotUsername } from "@/lib/shared/utils/bots";
import { EffectBadges } from "@/components/iee/EffectBadges";
import { IeeIcon } from "@/components/iee/IeeIcon";
import type { BoardObjectView, EffectBadge } from "@/lib/engine";

export type BoardPlayer = {
  seasonPlayerId: string;
  username: string;
  displayName: string | null;
  avatarUrl: string | null;
  lastSeenAt: string | null;
  position: number;
  balancePoints: number;
  status: SeasonPlayer["status"];
  streakPass: number;
  streakDrop: number;
  rerollsUsed: number;
  canInspectInventory?: boolean;
  /** Active statuses, for the roster badges. Empty for a clean player. */
  effects: EffectBadge[];
};

export type BoardRoll = {
  username: string;
  displayName: string | null;
  avatarUrl: string | null;
  lastSeenAt: string | null;
  gameTitle: string | null;
  platform: string | null;
  rolledAt: string;
  status: GameRoll["status"];
  coverUrl: string | null;
  genres: string[];
  metacritic: number | null;
  releasedAt: string | null;
  description: string | null;
  playtimeHours: number | null;
  externalSource: string | null;
};

export type BoardStats = {
  totalMoves: number;
  passedRolls: number;
  droppedRolls: number;
  rerolls: number;
};

type ViewMode = "adventure" | "scenery" | "grid" | "linear";
const VIEW_STORAGE_KEY = "ggrun.board.viewMode";

function formatDuration(ms: number, units: Record<"d" | "h" | "m" | "s", string>) {
  const total = Math.max(0, Math.floor(ms / 1000));
  const d = Math.floor(total / 86400);
  const h = Math.floor((total % 86400) / 3600);
  const m = Math.floor((total % 3600) / 60);
  const s = total % 60;
  if (d > 0) return `${d}${units.d} ${h}${units.h}`;
  if (h > 0) return `${h}${units.h} ${m}${units.m}`;
  if (m > 0) return `${m}${units.m} ${s}${units.s}`;
  return `${s}${units.s}`;
}

function Avatar({
  username,
  displayName,
  avatarUrl,
  className,
}: {
  username: string;
  displayName: string | null;
  avatarUrl: string | null;
  className?: string;
}) {
  if (avatarUrl) {
    return (
      <img
        src={avatarUrl}
        alt={displayName ?? username}
        className={`${className ?? "size-7"} border border-dim/40 object-cover [clip-path:polygon(3px_0,100%_0,100%_calc(100%-3px),calc(100%-3px)_100%,0_100%,0_3px)]`}
      />
    );
  }
  return (
    <AvatarFallback
      seed={username}
      name={displayName ?? username}
      className={`${className ?? "size-7"} border border-dim/50 [clip-path:polygon(3px_0,100%_0,100%_calc(100%-3px),calc(100%-3px)_100%,0_100%,0_3px)]`}
      emojiClassName={
        className?.includes("size-9")
          ? "text-lg"
          : className?.includes("size-6")
            ? "text-[13px]"
            : "text-sm"
      }
    />
  );
}

/** Isomorphic layout effect — `useLayoutEffect` warns on SSR, and this view
 * renders on the server too. */
const useIsomorphicLayoutEffect = typeof window === "undefined" ? useEffect : useLayoutEffect;

/** One token flight: board coordinates captured before/after a snapshot. */
interface TokenFlight {
  username: string;
  player: BoardPlayer;
  fromX: number;
  fromY: number;
  dx: number;
  dy: number;
}

/** Fixed flight avatar size — uniform stage, no cross-size morphing. */
const FLIGHT_SIZE = 36;

/**
 * Player token. `data-token` is the measuring hook for the flight system;
 * `ghost` hides the destination copy while its flight clone is airborne.
 */
function TokenAvatar({
  player,
  className,
  size,
  glow,
  ghost,
}: {
  player: BoardPlayer;
  className: string;
  size: "sm" | "md";
  glow?: boolean;
  ghost?: boolean;
}) {
  return (
    <span
      data-token={player.username}
      className={`inline-flex transition-opacity duration-150 ${glow ? "drop-shadow-[0_0_6px_rgba(242,169,0,0.55)]" : ""} ${ghost ? "opacity-0" : ""}`}
    >
      <AvatarWithPresence lastSeenAt={player.lastSeenAt} size={size}>
        <Avatar {...player} className={className} />
      </AvatarWithPresence>
    </span>
  );
}

/**
 * Airborne clone: `position: fixed` in a body portal, so no cell
 * `overflow-hidden` can clip the flight. Arc path (up then down) with a
 * distance-based duration; the destination ghost fades back in on landing.
 */
function FlightClone({
  flight,
  onDone,
}: {
  flight: TokenFlight;
  onDone: (username: string) => void;
}) {
  const dist = Math.hypot(flight.dx, flight.dy);
  const lift = Math.min(140, Math.max(48, dist * 0.18));
  const duration = Math.min(0.95, Math.max(0.45, dist / 1800));
  return createPortal(
    <motion.span
      aria-hidden
      initial={{ x: 0, y: 0, scale: 1 }}
      animate={{ x: flight.dx, y: [0, -lift, flight.dy], scale: [1, 1.12, 1] }}
      transition={{ duration, ease: [0.22, 1, 0.36, 1], times: [0, 0.42, 1] }}
      onAnimationComplete={() => onDone(flight.username)}
      className="pointer-events-none fixed left-0 top-0 z-[70] inline-flex drop-shadow-[0_0_12px_rgba(242,169,0,0.7)]"
      style={{ left: flight.fromX, top: flight.fromY, width: FLIGHT_SIZE, height: FLIGHT_SIZE }}
    >
      <Avatar {...flight.player} className="size-9 !border-amber/70" />
    </motion.span>,
    document.body,
  );
}
function CellAvatarStack({
  occupants,
  ghosts,
}: {
  occupants: BoardPlayer[];
  ghosts?: Set<string>;
}) {
  const ghostOf = (username: string) => ghosts?.has(username) ?? false;
  if (occupants.length === 1) {
    const solo = occupants[0];
    return (
      <TokenAvatar
        player={solo}
        className="size-9 !border-amber/70"
        size="md"
        glow
        ghost={ghostOf(solo.username)}
      />
    );
  }
  const shown = occupants.slice(0, 4);
  return (
    <span className="flex -space-x-1.5">
      {shown.map((p) => (
        <TokenAvatar
          key={p.username}
          player={p}
          className="size-6"
          size="sm"
          ghost={ghostOf(p.username)}
        />
      ))}
      {occupants.length > shown.length ? (
        <span className="inline-flex size-6 items-center justify-center border border-dim/50 bg-raised font-mono text-[9px] leading-none text-dim [clip-path:polygon(3px_0,100%_0,100%_calc(100%-3px),calc(100%-3px)_100%,0_100%,0_3px)]">
          +{occupants.length - shown.length}
        </span>
      ) : null}
    </span>
  );
}

function StatTile({
  label,
  value,
  accent,
  icon: Icon,
}: {
  label: string;
  value: string;
  accent?: boolean;
  icon: React.ComponentType<{ className?: string }>;
}) {
  return (
    <motion.div
      variants={{
        hidden: { opacity: 0, y: 8 },
        show: { opacity: 1, y: 0, transition: { duration: 0.18, ease: "easeOut" } },
      }}
      className="hud-card relative overflow-hidden px-3 py-2.5"
    >
      <div
        className="absolute inset-x-0 top-0 h-px bg-gradient-to-r from-transparent via-amber/20 to-transparent"
        aria-hidden
      />
      <div className="flex items-center gap-1.5 font-mono text-[10px] uppercase tracking-widest text-dim">
        <Icon className="size-3.5 opacity-60" aria-hidden />
        {label}
      </div>
      <div
        className={`ammo-counter mt-1 truncate font-display text-lg leading-none ${accent ? "text-amber" : "text-foreground"}`}
        title={value}
      >
        {value}
      </div>
    </motion.div>
  );
}

function CellWatermark({ type }: { type: BoardCell["cellType"] }) {
  if (type === "normal") return null;
  return (
    <span className="pointer-events-none absolute inset-0 flex items-center justify-center opacity-[0.07]">
      <CellTypeIcon type={type} className="size-12 sm:size-14" />
    </span>
  );
}

function MicroEffectBadge({ cell, settings }: { cell: BoardCell; settings?: CellGuideSettings }) {
  const { cfg, key, points, target } = cellRule(cell, settings);
  let text: string | null = null;
  let tone = "text-dim border-dim/30 bg-background/60";
  if (points !== undefined) {
    text = points > 0 ? `+${points}` : String(points);
    tone =
      key === "bonus"
        ? "text-emerald-300 border-emerald-600/40 bg-emerald-950/40"
        : "text-red-300 border-red-600/40 bg-red-950/40";
  } else if (target !== undefined) {
    text = `→ ${target}`;
    tone = "text-violet-300 border-violet-500/40 bg-violet-950/40";
  } else if (cell.cellType === "event") {
    text = "!?";
    tone = "text-sky-300 border-sky-500/40 bg-sky-950/40";
  } else if (cell.cellType === "custom" && typeof cfg.effectKey === "string") {
    text = String(cfg.effectKey).slice(0, 10);
    tone = "text-zinc-300 border-zinc-600/40 bg-zinc-800/50";
  }
  if (!text) return null;
  return (
    <span
      className={`pointer-events-none inline-flex items-center border px-1.5 py-0.5 font-mono text-[10px] leading-none tracking-widest ${tone} [clip-path:polygon(3px_0,100%_0,100%_calc(100%-3px),calc(100%-3px)_100%,0_100%,0_3px)]`}
    >
      {text}
    </span>
  );
}

/**
 * An object standing on a cell (wave D, spec §6.18): its item's picture in a
 * small frame, tinted by what it does to whoever enters — a trap reads red,
 * a boost amber.
 */
function ObjectMarker({ object, className = "size-5" }: { object: BoardObjectView; className?: string }) {
  const { locale } = useI18n();
  const name = object.name[locale] || object.name.ru;
  const tone = object.polarity === "negative" ? "border-danger/60 bg-danger/15 text-danger" : "border-amber/60 bg-amber/15 text-amber";
  return (
    <span
      title={name}
      data-object={object.cell}
      className={`inline-flex shrink-0 items-center justify-center border p-0.5 [clip-path:polygon(2px_0,100%_0,100%_calc(100%-2px),calc(100%-2px)_100%,0_100%,0_2px)] ${tone} ${className}`}
    >
      <IeeIcon kind="item" glyph={object.glyph} entryKey={object.key} art={object.art} alt={name} className="size-full" />
    </span>
  );
}

const BoardClock = createContext<number | null>(null);

function BoardTimes({ children }: { children: ReactNode }) {
  const [now, setNow] = useState<number | null>(null);
  useEffect(() => {
    setNow(Date.now());
    const id = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(id);
  }, []);
  return <BoardClock.Provider value={now}>{children}</BoardClock.Provider>;
}

function UptimeTile({ seasonStartedAt }: { seasonStartedAt: string | null }) {
  const { t } = useI18n();
  const now = useContext(BoardClock);
  const uptime =
    now !== null && seasonStartedAt
      ? formatDuration(now - new Date(seasonStartedAt).getTime(), t.board.units)
      : "—";
  return <StatTile label={t.board.stats.uptime} value={uptime} accent icon={ClockIcon} />;
}

function RollAge({ rolledAt }: { rolledAt: string }) {
  const { t } = useI18n();
  const now = useContext(BoardClock);
  return now === null ? null : format(t.board.live.since, {
    time: formatDuration(now - new Date(rolledAt).getTime(), t.board.units),
  });
}

export function BoardView({
  seasonTitle,
  seasonSlug,
  character,
  seasonStatus,
  seasonNav,
  cells,
  players,
  rolls,
  stats,
  seasonStartedAt,
  seasonId,
  theme,
  route,
  loop,
  focusPlayerId,
  initialPosition,
  rulesHref,
  cellSettings,
  rules,
  milestones,
  lighthouse,
  sites,
  objects = [],
}: {
  seasonTitle?: string;
  seasonSlug?: string;
  character?: BoardCharacterProps;
  seasonStatus?: ReactNode;
  seasonNav?: ReactNode;
  cells: BoardCell[];
  players: BoardPlayer[];
  seasonId: string;
  loop: boolean;
  theme: AdventureMapProps["theme"];
  route?: AdventureMapProps["route"];
  focusPlayerId?: string;
  initialPosition?: number;
  rulesHref?: string;
  cellSettings?: CellGuideSettings;
  rules?: PassRules;
  milestones?: RouteMilestones;
  lighthouse?: LighthouseProgress;
  sites?: ExpeditionSite[];
  rolls: BoardRoll[];
  stats: BoardStats;
  seasonStartedAt: string | null;
  /** The objects standing on the cells (wave D, spec §6.18); one per cell. */
  objects?: BoardObjectView[];
}) {
  const { t, locale } = useI18n();
  const [savedMode, setMode] = useState<ViewMode>("adventure");
  // The straight tracks in the scenery and list views would connect the two lanes.
  const mode = rules?.crossroads && savedMode !== "grid" ? "adventure" : savedMode;
  const { goal, setGoal } = useFieldGoal(seasonId, focusPlayerId);
  const usesRoute = mode === "adventure" || mode === "scenery";
  const [selectedPos, setSelectedPos] = useState<number | null>(null);
  const { journey, positions, complete } = useBoardJourneys({ seasonId, players, enabled: usesRoute });
  const rosterWithGames = useMemo(() => withCurrentGames(players, rolls), [players, rolls]);
  const adventurePlayers = useMemo(() => rosterWithGames.map((p) => ({
    ...p, position: positions.get(p.seasonPlayerId) ?? p.position,
  })), [rosterWithGames, positions]);
  const openerRef = useRef<HTMLElement | null>(null);
  const selectCell = (position: number) => {
    openerRef.current = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    setSelectedPos(position);
  };
  const closeCell = () => {
    setSelectedPos(null);
    openerRef.current?.focus({ preventScroll: true });
  };
  const legacyBoardRef = useRef<HTMLDivElement | null>(null);
  const gridRef = useRef<HTMLDivElement | null>(null);
  const [cols, setCols] = useState(6);
  /** Airborne token clones (see `FlightClone`). */
  const [flights, setFlights] = useState<TokenFlight[]>([]);
  const flying = useMemo(() => new Set(flights.map((f) => f.username)), [flights]);
  /** username → cell position at the previous commit; null = first mount. */
  const prevPosRef = useRef<Map<string, number> | null>(null);
  /** username → token rect at the previous commit (pre-update geometry). */
  const lastRectsRef = useRef(new Map<string, DOMRect>());

  // Token flights: after every snapshot, players whose *position* changed
  // get a fixed-portal clone gliding from the previous rect to the new one.
  // Runs in a layout effect so destination ghosts apply before paint.
  useIsomorphicLayoutEffect(() => {
    if (usesRoute) {
      prevPosRef.current = null;
      lastRectsRef.current.clear();
      return;
    }
    const prev = prevPosRef.current;
    prevPosRef.current = new Map(players.map((p) => [p.username, p.position]));
    const fresh = new Map<string, DOMRect>();
    for (const el of legacyBoardRef.current?.querySelectorAll("[data-token]") ?? []) {
      const name = el.getAttribute("data-token");
      if (name) fresh.set(name, el.getBoundingClientRect());
    }
    if (prev) {
      const movers: TokenFlight[] = [];
      for (const p of players) {
        const was = prev.get(p.username);
        if (was === undefined || was === p.position) continue;
        const from = lastRectsRef.current.get(p.username);
        const to = fresh.get(p.username);
        if (!from || !to) continue;
        const fromCx = from.left + from.width / 2;
        const fromCy = from.top + from.height / 2;
        movers.push({
          username: p.username,
          player: p,
          fromX: fromCx - FLIGHT_SIZE / 2,
          fromY: fromCy - FLIGHT_SIZE / 2,
          dx: to.left + to.width / 2 - fromCx,
          dy: to.top + to.height / 2 - fromCy,
        });
      }
      if (movers.length > 0) setFlights(movers);
    }
    lastRectsRef.current = fresh;
  }, [players, mode, usesRoute]);

  useEffect(() => {
    if (initialPosition !== undefined) return;
    try {
      const saved = window.localStorage.getItem(VIEW_STORAGE_KEY);
      if (saved === "grid" || saved === "linear" || saved === "scenery" || saved === "adventure") setMode(saved);
    } catch { /* Storage is optional in private browsing. */ }
  }, [initialPosition]);

  useEffect(() => {
    const el = gridRef.current;
    if (!el) return;
    const compute = () => {
      const w = el.clientWidth;
      if (w > 0) setCols(Math.min(8, Math.max(3, Math.floor(w / 148))));
    };
    compute();
    const ro = new ResizeObserver(compute);
    ro.observe(el);
    return () => ro.disconnect();
  }, [mode]);

  const changeMode = (next: ViewMode) => {
    setMode(next);
    try { window.localStorage.setItem(VIEW_STORAGE_KEY, next); } catch { /* In-memory choice remains usable. */ }
  };

  const byPosition = useMemo(() => {
    const acc: Record<number, BoardPlayer[]> = {};
    for (const p of players) {
      (acc[p.position] ??= []).push(p);
    }
    return acc;
  }, [players]);

  const objectAt = useMemo(() => {
    const acc: Record<number, BoardObjectView> = {};
    for (const o of objects) acc[o.cell] ??= o;
    return acc;
  }, [objects]);

  const leader = useMemo(
    () =>
      players.reduce<BoardPlayer | null>(
        (best, p) =>
          !best ||
          p.position > best.position ||
          (p.position === best.position && p.balancePoints > best.balancePoints)
            ? p
            : best,
        null,
      ),
    [players],
  );

  const activeCount = players.filter((p) => p.status === "active").length;

  const rows: BoardCell[][] = [];
  for (let i = 0; i < cells.length; i += cols) rows.push(cells.slice(i, i + cols));

  const views = (
    <div className="board-modes flex flex-wrap gap-1 border border-[#3d3d34] bg-raised p-1 [clip-path:polygon(6px_0,100%_0,100%_calc(100%-6px),calc(100%-6px)_100%,0_100%,0_6px)]">
      {([
        ["adventure", MapIcon], ["scenery", PhotoIcon], ["grid", Squares2X2Icon], ["linear", QueueListIcon],
      ] as const).filter(([value]) => !rules?.crossroads || value === "adventure" || value === "grid").map(([value, Icon]) => (
        <button
          key={value}
          type="button"
          onClick={() => changeMode(value)}
          aria-pressed={mode === value}
          aria-label={t.board.view[value]} title={t.board.view[value]}
          className={`inline-flex min-h-10 items-center gap-1.5 px-2.5 font-display text-xs uppercase tracking-wider transition-colors [clip-path:polygon(4px_0,100%_0,100%_calc(100%-4px),calc(100%-4px)_100%,0_100%,0_4px)] sm:px-3 ${mode === value ? "bg-amber text-black" : "text-dim hover:bg-white/5 hover:text-foreground"}`}
        >
          <Icon className="size-4 shrink-0" aria-hidden />
          <span>{t.board.view[value]}</span>
        </button>
      ))}
    </div>
  );
  const progress = lighthouse || sites?.length ? <>
    <Lighthouse progress={lighthouse} participant={!!focusPlayerId} />
    {sites?.length ? <ExpeditionPanel sites={sites} /> : null}
  </> : null;
  const report = (
    <div className="flex flex-col gap-5">
      {seasonNav}
      {/* Event status */}
      <section aria-label={t.board.stats.title}>
        <motion.div
          className="grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-7"
          variants={{ hidden: {}, show: { transition: { staggerChildren: 0.05 } } }}
          initial="hidden"
          animate="show"
        >
          <UptimeTile seasonStartedAt={seasonStartedAt} />
          <StatTile
            label={t.board.stats.participants}
            value={`${activeCount}/${players.length}`}
            icon={UserGroupIcon}
          />
          <StatTile
            label={t.board.stats.moves}
            value={String(stats.totalMoves)}
            icon={SignalIcon}
          />
          <StatTile
            label={t.board.stats.passed}
            value={String(stats.passedRolls)}
            accent
            icon={CheckCircleIcon}
          />
          <StatTile
            label={t.board.stats.dropped}
            value={String(stats.droppedRolls)}
            icon={XCircleIcon}
          />
          <StatTile
            label={t.board.stats.rerolls}
            value={String(stats.rerolls)}
            icon={ArrowPathIcon}
          />
          <StatTile
            label={t.board.stats.leader}
            value={leader ? (leader.displayName ?? leader.username) : t.board.stats.noLeader}
            accent
            icon={TrophyIcon}
          />
        </motion.div>
      </section>

      {/* Roster: all participants + current game + status */}
      <section aria-label={t.board.roster.title} className="hud-card p-3 sm:p-4">
        <div className="mb-3 flex flex-wrap items-center justify-between gap-3">
          <h2 className="flex items-center gap-2 font-display text-sm uppercase tracking-widest">
            <UserGroupIcon className="size-4 text-amber" aria-hidden />
            {t.board.roster.title}
            <span className="hidden font-mono text-[10px] tracking-widest text-dim sm:inline">
              — {t.board.roster.hint}
            </span>
          </h2>
          <span className="font-mono text-[10px] uppercase tracking-widest text-dim">
            {t.board.stats.participants} · {players.length}
          </span>
        </div>
        {players.length === 0 ? (
          <p className="border border-dashed border-dim/20 bg-background/40 px-3 py-6 text-center font-mono text-xs tracking-wide text-dim">
            {t.board.roster.noGame}
          </p>
        ) : (
          <>
            {/* header row - desktop */}
            <div className="hidden grid-cols-[1fr_110px_70px_1.6fr] gap-2 border-b border-[#2a2a22] pb-1.5 font-mono text-[10px] uppercase tracking-[0.18em] text-dim sm:grid">
              <span>{t.board.roster.colPlayer}</span>
              <span>{t.board.roster.colStatus}</span>
              <span className="text-center">{t.board.roster.colPosition}</span>
              <span>{t.board.roster.colGame}</span>
            </div>
            <ul className="divide-y divide-[#1e1e18]">
              {(() => {
                const rollByUser: Record<string, BoardRoll> = {};
                for (const r of rolls) rollByUser[r.username] = r;
                return players.map((p) => {
                  const roll = rollByUser[p.username] ?? null;
                  const statusLabel =
                    (t.core.playerStatuses as Record<string, string>)[p.status] ?? p.status;
                  return (
                    <motion.li
                      layout
                      initial={{ opacity: 0, y: 6 }}
                      animate={{ opacity: 1, y: 0 }}
                      exit={{ opacity: 0 }}
                      transition={{ duration: 0.18, ease: "easeOut" }}
                      key={p.username}
                      className="grid grid-cols-1 gap-2 py-2.5 sm:grid-cols-[1fr_110px_70px_1.6fr] sm:items-start sm:gap-3 sm:py-3"
                    >
                      <div className="flex min-w-0 items-center gap-2.5">
                        <AvatarWithPresence
                          lastSeenAt={p.lastSeenAt}
                          size="sm"
                          locale={locale}
                          href={`/players/${p.username}`}
                        >
                          <Avatar
                            username={p.username}
                            displayName={p.displayName}
                            avatarUrl={p.avatarUrl}
                          />
                        </AvatarWithPresence>
                        <div className="min-w-0">
                          <Link
                            href={`/players/${p.username}`}
                            className="block truncate font-mono text-xs font-semibold tracking-wide text-foreground hover:text-amber hover:underline"
                          >
                            {p.displayName ?? p.username}
                          </Link>
                          <span className="truncate font-mono text-[10px] tracking-wide text-dim">
                            @{p.username}
                          </span>
                          {isBotUsername(p.username) ? (
                            <BotBadge label={t.core.common.bot} />
                          ) : null}
                          <EffectBadges badges={p.effects} locale={locale} className="mt-1" />
                        </div>
                      </div>
                      <div className="flex flex-wrap items-center gap-2 sm:flex-col sm:items-start">
                        <span className="font-mono text-[10px] uppercase tracking-widest text-dim sm:hidden">
                          {t.board.roster.colStatus}
                        </span>
                        <span className="inline-flex border border-dim/30 bg-background/60 px-1.5 py-0.5 font-mono text-[10px] uppercase tracking-widest text-dim [clip-path:polygon(3px_0,100%_0,100%_calc(100%-3px),calc(100%-3px)_100%,0_100%,0_3px)]">
                          {statusLabel}
                        </span>
                        {p.canInspectInventory && <PeerInventoryButton player={p} compact />}
                      </div>
                      <div className="flex items-center gap-2 sm:justify-center">
                        <span className="font-mono text-[10px] uppercase tracking-widest text-dim sm:hidden">
                          {t.board.roster.colPosition}
                        </span>
                        <span className="ammo-counter text-sm text-amber">#{p.position}</span>
                      </div>
                      <div className="min-w-0">
                        <div className="flex items-center gap-2 sm:hidden">
                          <span className="font-mono text-[10px] uppercase tracking-widest text-dim">
                            {t.board.roster.colGame}
                          </span>
                        </div>
                        {roll ? (
                          <div className="flex gap-2.5">
                            {roll.coverUrl ? (
                              // eslint-disable-next-line @next/next/no-img-element
                              <img
                                src={roll.coverUrl}
                                alt={roll.gameTitle ?? ""}
                                className="h-[76px] w-[56px] shrink-0 border border-[#3d3d34] object-cover [clip-path:polygon(3px_0,100%_0,100%_calc(100%-3px),calc(100%-3px)_100%,0_100%,0_3px)]"
                              />
                            ) : (
                              <span className="flex h-[76px] w-[56px] shrink-0 items-center justify-center border border-[#3d3d34] bg-raised [clip-path:polygon(3px_0,100%_0,100%_calc(100%-3px),calc(100%-3px)_100%,0_100%,0_3px)]">
                                <PuzzlePieceIcon className="size-5 text-dim/40" aria-hidden />
                              </span>
                            )}
                            <div className="min-w-0 flex-1">
                              <div
                                className="truncate text-sm font-semibold leading-tight text-foreground"
                                title={roll.gameTitle ?? undefined}
                              >
                                {roll.gameTitle ?? t.board.live.unknownGame}
                              </div>
                              <div className="mt-1 flex flex-wrap items-center gap-1">
                                {roll.platform ? (
                                  <span className="border border-dim/40 bg-background/60 px-1.5 py-0.5 font-mono text-[10px] leading-none uppercase tracking-widest text-dim [clip-path:polygon(3px_0,100%_0,100%_calc(100%-3px),calc(100%-3px)_100%,0_100%,0_3px)]">
                                    {roll.platform}
                                  </span>
                                ) : null}
                                {roll.releasedAt ? (
                                  <span className="border border-dim/30 bg-background/40 px-1.5 py-0.5 font-mono text-[10px] leading-none text-dim [clip-path:polygon(3px_0,100%_0,100%_calc(100%-3px),calc(100%-3px)_100%,0_100%,0_3px)]">
                                    {new Date(roll.releasedAt).getFullYear()}
                                  </span>
                                ) : null}
                                {roll.playtimeHours ? (
                                  <span className="font-mono text-[10px] leading-none text-dim">
                                    ≈{roll.playtimeHours}h
                                  </span>
                                ) : null}
                                {roll.metacritic ? (
                                  <span className="inline-flex items-center gap-1 border border-amber/30 bg-amber/10 px-1.5 py-0.5 font-mono text-[10px] leading-none text-amber [clip-path:polygon(3px_0,100%_0,100%_calc(100%-3px),calc(100%-3px)_100%,0_100%,0_3px)]">
                                    ★ {roll.metacritic}
                                  </span>
                                ) : null}
                                <span
                                  className={`border px-1.5 py-0.5 font-mono text-[10px] leading-none uppercase tracking-widest [clip-path:polygon(3px_0,100%_0,100%_calc(100%-3px),calc(100%-3px)_100%,0_100%,0_3px)] ${roll.status === "in_progress" ? "border-military/30 bg-military/10 text-military" : "border-amber/30 bg-amber/10 text-amber"}`}
                                >
                                  {roll.status === "in_progress" ? "IN PROGRESS" : "ROLLED"}
                                </span>
                              </div>
                              {roll.genres.length > 0 ? (
                                <div className="mt-1 flex flex-wrap gap-1">
                                  {roll.genres.slice(0, 3).map((g) => (
                                    <span
                                      key={g}
                                      className="border border-[#2a2a22] bg-[#1a1a16] px-1.5 py-0.5 font-mono text-[10px] leading-none tracking-wide text-dim [clip-path:polygon(2px_0,100%_0,100%_calc(100%-2px),calc(100%-2px)_100%,0_100%,0_2px)]"
                                    >
                                      {g}
                                    </span>
                                  ))}
                                </div>
                              ) : null}
                              {roll.description ? (
                                <p className="mt-1 line-clamp-2 font-mono text-[11px] leading-snug text-dim">
                                  {roll.description}
                                </p>
                              ) : null}
                              <div className="mt-1.5 flex flex-wrap items-center gap-1.5 font-mono text-[10px] leading-none text-dim/70">
                                <ClockIcon className="size-3 shrink-0" aria-hidden />
                                <span>
                                  <RollAge rolledAt={roll.rolledAt} />
                                </span>
                                {roll.externalSource ? (
                                  <span className="border border-dim/20 bg-background/40 px-1 py-0.5 text-[9px] uppercase tracking-widest">
                                    {roll.externalSource}
                                  </span>
                                ) : null}
                              </div>
                            </div>
                          </div>
                        ) : (
                          <span className="font-mono text-xs tracking-wide text-dim">
                            {t.board.roster.noGame}
                          </span>
                        )}
                      </div>
                    </motion.li>
                  );
                });
              })()}
            </ul>
          </>
        )}
      </section>
    </div>
  );

  const title = seasonTitle ?? t.board.pageTitle;
  const renderBar = (controls?: ReactNode) => (
    <BoardBar title={title} status={seasonStatus} seasonSlug={seasonSlug} views={views} character={character}>
      {controls}
    </BoardBar>
  );

  return (
    <MotionConfig reducedMotion="user">
      <BoardTimes>
      <div className="board-view flex flex-col gap-6">
        {mode !== "adventure" && <div id="adventure-map">
          {renderBar(
            <button type="button" className="hud-btn inline-flex min-h-10 items-center gap-2" onClick={() => changeMode("adventure")}>
              <MapIcon className="size-5 text-amber" aria-hidden />{t.board.view.adventure}
            </button>
          )}
          <p className="mt-4 font-mono text-[11px] uppercase tracking-widest text-dim">
            {mode === "scenery" ? t.board.view.adventureHint : t.board.view.hint}
          </p>
        </div>}

        {/* Board */}
        {mode === "adventure" ? (
          <RouteField
            workspace={{
              title, renderBar, report, progress,
              preview: !rules?.crossroads && <Link href="/board/expedition" className="hud-btn inline-flex min-h-11 items-center gap-2 text-sm text-amber">
                <MapIcon className="size-5" aria-hidden />{t.board.forks.preview}<ArrowRightIcon className="size-4" aria-hidden />
              </Link>,
            }}
            key={seasonId}
            cells={cells} players={adventurePlayers} loop={loop} theme={theme} route={route} rulesHref={rulesHref}
            objects={objects} focusPlayerId={focusPlayerId} initialPosition={initialPosition}
            journey={journey} onJourneyComplete={complete} onSelectCell={selectCell}
            settings={cellSettings} rules={rules} goal={goal} setGoal={setGoal} milestones={milestones}
            sites={sites}
          />
        ) : mode === "scenery" ? (
          <AdventureMap
            cells={cells}
            players={adventurePlayers}
            loop={loop}
            theme={theme}
            route={route}
            rulesHref={rulesHref}
            objects={objects}
            focusPlayerId={focusPlayerId}
            initialPosition={initialPosition}
            journey={journey}
            onJourneyComplete={complete}
            onSelectCell={selectCell}
          />
        ) : (
        <div ref={legacyBoardRef} className="hud-card overflow-hidden bg-[#121210] p-2 sm:p-4">
          <div className="mb-3 flex flex-wrap items-center justify-between gap-2 border-b border-[#2a2a22] pb-2">
            <span className="font-mono text-[10px] uppercase tracking-[0.2em] text-dim">
              {"// TRACK MAP "}
              <span className="text-amber">[{String(cells.length).padStart(2, "0")} CELLS]</span>
            </span>
            <span className="flex items-center gap-2 font-mono text-[10px] uppercase tracking-widest text-dim">
              <span className="flex items-center gap-1">
                <Bars3Icon className="size-3" aria-hidden /> {cols} cols
              </span>
              <span className="hidden h-3 w-px bg-dim/30 sm:block" aria-hidden />
              <span className="hidden sm:inline">click cell for intel</span>
            </span>
          </div>

          <AnimatePresence mode="wait" initial={false}>
            <motion.div
              key={mode}
              initial={{ opacity: 0, y: 8 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -6 }}
              transition={{ duration: 0.18, ease: "easeOut" }}
            >
              {mode === "grid" ? (
                <div ref={gridRef} className="w-full">
                  <div className="flex flex-col gap-2 sm:gap-2.5">
                    {rows.map((row, ri) => (
                      <ol
                        key={ri}
                        className={`flex gap-2 sm:gap-2.5 ${ri % 2 === 1 ? "flex-row-reverse" : ""}`}
                      >
                        {row.map((cell, ci) => {
                          const theme = CELL_THEME[cell.cellType];
                          const here = byPosition[cell.position] ?? [];
                          const isSpecial = cell.cellType !== "normal";
                          return (
                            <motion.li
                              key={cell.id}
                              className="min-w-0 flex-1"
                              initial={{ opacity: 0, scale: 0.96 }}
                              animate={{ opacity: 1, scale: 1 }}
                              transition={{
                                duration: 0.18,
                                ease: "easeOut",
                                delay: Math.min(ri * 0.03 + ci * 0.012, 0.28),
                              }}
                            >
                              <button
                                type="button"
                                onClick={() => selectCell(cell.position)}
                                className={`group relative flex aspect-square w-full flex-col justify-between overflow-hidden border p-2 text-left transition-all hover:-translate-y-0.5 hover:brightness-[1.12] hover:shadow-[0_4px_12px_rgba(0,0,0,0.4)] [clip-path:polygon(6px_0,100%_0,100%_calc(100%-6px),calc(100%-6px)_100%,0_100%,0_6px)] ${theme.box} ${here.length > 0 ? "!border-amber/70" : cell.cellType === "start" || cell.cellType === "finish" ? "ring-1 ring-amber/30" : ""}`}
                              >
                                <CellWatermark type={cell.cellType} />
                                {here.length > 0 ? (
                                  <motion.span
                                    key={here
                                      .map((p) => p.username)
                                      .sort()
                                      .join(",")}
                                    initial={{ opacity: 0 }}
                                    animate={{ opacity: 1 }}
                                    transition={{ duration: 0.4, ease: "easeOut" }}
                                    className="pointer-events-none absolute inset-0 bg-amber/[0.08] shadow-[inset_0_0_18px_rgba(242,169,0,0.25)]"
                                    aria-hidden
                                  />
                                ) : null}
                                {/* top */}
                                <span className="relative flex items-start justify-between gap-1">
                                  <span
                                    className={`inline-flex items-center gap-1.5 font-mono text-[10px] uppercase tracking-widest ${isSpecial ? "text-foreground/90" : "text-dim"}`}
                                  >
                                    <CellTypeIcon
                                      type={cell.cellType}
                                      className="size-3.5 opacity-80"
                                    />
                                    <span className="hidden truncate sm:inline">
                                      {cell.label ?? t.core.cellTypes[cell.cellType]}
                                    </span>
                                    <span className="truncate sm:hidden">
                                      {(cell.label ?? t.core.cellTypes[cell.cellType]).slice(0, 3)}
                                    </span>
                                  </span>
                                  <span className="flex shrink-0 items-center gap-1">
                                    {objectAt[cell.position] ? <ObjectMarker object={objectAt[cell.position]!} /> : null}
                                    {here.length > 0 ? (
                                      <motion.span
                                        key={here.length}
                                        initial={{ scale: 0.6, opacity: 0 }}
                                        animate={{ scale: 1, opacity: 1 }}
                                        transition={{ duration: 0.18, ease: "easeOut" }}
                                        className="inline-flex items-center gap-1 border border-amber/60 bg-amber/15 px-1.5 py-0.5 font-mono text-[10px] font-bold leading-none text-amber [clip-path:polygon(2px_0,100%_0,100%_calc(100%-2px),calc(100%-2px)_100%,0_100%,0_2px)]"
                                      >
                                        <UserGroupIcon className="size-3" aria-hidden />
                                        {here.length}
                                      </motion.span>
                                    ) : null}
                                    {isSpecial ? (
                                      <span
                                        className={`size-1.5 shrink-0 ${theme.dot} [clip-path:polygon(1px_0,100%_0,100%_calc(100%-1px),calc(100%-1px)_100%,0_100%,0_1px)]`}
                                        aria-hidden
                                      />
                                    ) : null}
                                  </span>
                                </span>

                                {/* micro badge centered if special */}
                                <span className="pointer-events-none absolute left-1/2 top-[46%] hidden -translate-x-1/2 -translate-y-1/2 sm:inline-flex">
                                  {isSpecial ? <MicroEffectBadge cell={cell} settings={cellSettings} /> : null}
                                </span>

                                {/* position */}
                                <span className="relative flex items-end justify-between gap-1">
                                  {here.length > 0 ? (
                                    <span className="absolute -bottom-0.5 -left-0.5">
                                      <CellAvatarStack occupants={here} ghosts={flying} />
                                    </span>
                                  ) : (
                                    <span />
                                  )}
                                  <span
                                    className={`ammo-counter ml-auto text-xl leading-none tracking-tight sm:text-2xl${here.length > 0 ? " text-amber" : ""}`}
                                  >
                                    {String(cell.position).padStart(2, "0")}
                                  </span>
                                </span>

                                {/* hover corner */}
                                <span
                                  className="pointer-events-none absolute right-0 top-0 size-3 border-r border-t border-amber/0 transition-colors group-hover:border-amber/50"
                                  aria-hidden
                                />
                              </button>
                            </motion.li>
                          );
                        })}
                      </ol>
                    ))}
                  </div>
                </div>
              ) : (
                <ol className="flex flex-col gap-1.5">
                  {cells.map((cell, li) => {
                    const theme = CELL_THEME[cell.cellType];
                    const here = byPosition[cell.position] ?? [];
                    const isSpecial = cell.cellType !== "normal";
                    return (
                      <motion.li
                        key={cell.id}
                        initial={{ opacity: 0, y: 6 }}
                        animate={{ opacity: 1, y: 0 }}
                        transition={{
                          duration: 0.16,
                          ease: "easeOut",
                          delay: Math.min(li * 0.02, 0.3),
                        }}
                      >
                        <button
                          type="button"
                          onClick={() => selectCell(cell.position)}
                          className={`group relative flex w-full items-center gap-3 border bg-raised px-3 py-2.5 text-left transition-all hover:brightness-[1.08] [clip-path:polygon(4px_0,100%_0,100%_calc(100%-4px),calc(100%-4px)_100%,0_100%,0_4px)] ${theme.box} border-l-4 ${here.length > 0 ? "!border-amber/60" : isSpecial ? "" : "border-l-dim/30"}`}
                        >
                          <span className="ammo-counter w-10 shrink-0 text-right font-display text-xl leading-none text-foreground/90">
                            {String(cell.position).padStart(2, "0")}
                          </span>
                          <span className="hidden size-8 shrink-0 items-center justify-center border border-dim/20 bg-background/40 sm:inline-flex [clip-path:polygon(4px_0,100%_0,100%_calc(100%-4px),calc(100%-4px)_100%,0_100%,0_4px)]">
                            <CellTypeIcon
                              type={cell.cellType}
                              className={`size-4 ${isSpecial ? "" : "opacity-40"}`}
                            />
                          </span>
                          <span
                            className={`inline-block size-2 shrink-0 sm:hidden ${theme.dot} [clip-path:polygon(2px_0,100%_0,100%_calc(100%-2px),calc(100%-2px)_100%,0_100%,0_2px)]`}
                            aria-hidden
                          />
                          <span className="hidden w-28 shrink-0 font-mono text-[10px] uppercase tracking-widest text-dim sm:block">
                            {t.core.cellTypes[cell.cellType]}
                          </span>
                          <span className="min-w-0 flex-1 truncate text-sm">
                            {cell.label ?? t.core.cellTypes[cell.cellType]}
                          </span>
                          {isSpecial ? <MicroEffectBadge cell={cell} settings={cellSettings} /> : null}
                          {objectAt[cell.position] ? <ObjectMarker object={objectAt[cell.position]!} className="size-6" /> : null}
                          {here.length > 0 ? (
                            <CellAvatarStack occupants={here} ghosts={flying} />
                          ) : null}
                          <ArrowRightIcon
                            className="size-3.5 shrink-0 opacity-0 transition-opacity group-hover:opacity-60"
                            aria-hidden
                          />
                        </button>
                      </motion.li>
                    );
                  })}
                </ol>
              )}
            </motion.div>
          </AnimatePresence>

          <div className="mt-3 h-1.5 w-full overflow-hidden border border-[#2a2a22] bg-[#1a1a14] [clip-path:polygon(3px_0,100%_0,100%_calc(100%-3px),calc(100%-3px)_100%,0_100%,0_3px)]">
            <div
              className="h-full w-full bg-[repeating-linear-gradient(90deg,rgba(242,169,0,0.18)_0_18px,transparent_18px_28px)] opacity-60"
              aria-hidden
            />
          </div>
        </div>
        )}

        {mode !== "adventure" && <>{progress}{report}</>}

        {/* Airborne token clones — portalled to body, see `FlightClone`. */}
        {flights.map((flight) => (
          <FlightClone
            key={flight.username}
            flight={flight}
            onDone={(username) => setFlights((prev) => prev.filter((f) => f.username !== username))}
          />
        ))}

        <CellDetailsDialog
          cells={cells} position={selectedPos} settings={cellSettings} objects={objects}
          players={usesRoute ? adventurePlayers : rosterWithGames}
          goal={goal} onGoal={mode === "adventure" ? setGoal : undefined}
          onChange={setSelectedPos} onClose={closeCell}
        />
      </div>
      </BoardTimes>
    </MotionConfig>
  );
}
