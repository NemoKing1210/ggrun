"use client";

import { useEffect, useLayoutEffect, useMemo, useRef, useState, type CSSProperties, type KeyboardEvent, type ReactNode } from "react";
import {
  ArrowLeftIcon, ArrowPathIcon, ArrowRightIcon, ArrowsPointingInIcon, ArrowsRightLeftIcon, BookOpenIcon, CheckIcon, CubeIcon, FlagIcon, InformationCircleIcon,
  MagnifyingGlassMinusIcon, MagnifyingGlassPlusIcon, MapPinIcon,
  TrophyIcon, UserGroupIcon, ViewfinderCircleIcon, XMarkIcon,
} from "@heroicons/react/24/outline";
import { useI18n } from "@/lib/i18n/client";
import { format } from "@/lib/i18n/format";
import { forkKey } from "@/lib/engine/board/forks";
import type { ExpeditionSite } from "@/lib/modules/game/service/expedition";
import { AvatarBadge } from "@/components/ui/AvatarBadge";
import { Select } from "@/components/ui/Select";
import { IeeIcon } from "@/components/iee/IeeIcon";
import { CellTypeIcon } from "../CellTypeIcon";
import { cellRule, type InspectableCell, type CellGuideSettings } from "../cell-guide";
import type { AdventureMapProps, AdventurePlayer } from "../adventure/AdventureMap";
import { BiomeIcon } from "../adventure/BiomeIcon";
import { MapReferenceDialog, type MapReferenceTarget } from "../adventure/MapReferenceDialog";
import { useRoutePlayback } from "../adventure/use-route-playback";
import { layoutField, diceTotals, linkShape, shortcut, verticalNeighbor, type Scale, type Station } from "./layout";
import { FieldKey, MapPanel, RoadChoice, usePan } from "./WorldLayer";
import { Terrain } from "./Terrain";
import { planRoute, type PassRules, type RoutePlan } from "./plan";
import { MilestoneStrip, type RouteMilestones } from "./Milestones";
import { BypassPreview } from "./BypassPreview";
import styles from "./RouteField.module.css";

type Props = Omit<AdventureMapProps, "cells" | "compact"> & {
  cells: readonly InspectableCell[];
  settings?: CellGuideSettings;
  rules?: PassRules;
  milestones?: RouteMilestones;
  sites?: ExpeditionSite[];
  goal: number | null;
  setGoal: (position: number | null) => void;
  watchRequest?: { id: string };
  workspace?: { title: string; renderBar?: (controls: ReactNode) => ReactNode; report?: ReactNode; progress?: ReactNode; preview?: ReactNode };
  demo?: { position: number; balancePoints: number; via?: number; move: (position: number, via?: number) => void };
};

const HINT_SEEN = "ggrun.board.hintSeen";
const scales: Scale[] = ["overview", "standard", "large"];
const nameOf = (player: AdventurePlayer) => player.displayName || player.username;
const place = ({ x, y }: Station) => ({ left: x, top: y });

function GoalSummary({ goal, plan, clear, locate }: {
  goal: number; plan: RoutePlan; clear: () => void; locate: () => void;
}) {
  const { t } = useI18n();
  const f = t.board.field;
  const via = [...new Set(plan.sums.map((n) => plan.via.get(n)).filter((pos) => pos !== goal))];
  const cells = (list: readonly (number | undefined)[]) => list.map((n) => `#${n}`).join(", ");
  return (
    <div className={styles.summary} aria-live="polite">
      <button type="button" className={styles.goalButton} onClick={locate}>
        <FlagIcon />{format(f.goal, { n: goal })}
      </button>
      <span>{plan.offRoute ? t.board.forks.offRoute : plan.distance === null ? f.behind : plan.distance === 0 ? f.arrived : format(f.distance, { n: plan.distance })}</span>
      {plan.distance !== 0 && plan.via.size > 0 && (!plan.stop || plan.sums.length > 0) && <span>
        {plan.sums.length ? format(f.sum, { n: diceTotals(plan.sums) }) : f.beyond}
        {via.length > 0 && <> · {format(f.via, { cells: cells(via) })}</>}
      </span>}
      {plan.stop && <span className="text-amber">
        {format(t.iee.stops.forecast, { dice: diceTotals(plan.stop.sums), end: plan.stop.end })}
      </span>}
      {plan.risks.length > 0 && <span className="text-red-300">{format(f.risks, { cells: cells(plan.risks) })}</span>}
      <button type="button" className={styles.tool} aria-label={f.clear} title={f.clear} onClick={clear}><XMarkIcon /></button>
    </div>
  );
}

function Token({ player }: { player: AdventurePlayer }) {
  return <AvatarBadge square size="sm" name={nameOf(player)} seed={player.username} src={player.avatarUrl} />;
}

function SiteIcon({ kind }: Pick<ExpeditionSite, "kind">) {
  return (
    <svg aria-hidden viewBox="0 0 24 18" fill="none" stroke="currentColor" strokeWidth="2"
      strokeLinecap="round" strokeLinejoin="round">
      {kind === "bridge" ? (
        <path d="M2 13h20M6 16V2m12 14V2M2 9l4-5q6 10 12 0l4 5m-10 0v4" />
      ) : (
        <path d="M3 16h18M5 16v-5a7 7 0 0 1 14 0v5M4 11h16m-8 0 9-9m-3 0 3 3" />
      )}
    </svg>
  );
}

export function RouteField({
  cells, players, theme, route, loop, settings, rules, objects = [], journey, onJourneyComplete,
  focusPlayerId, initialPosition, onSelectCell, onReferenceOpenChange, rulesHref = "/rules",
  goal, setGoal, watchRequest, milestones, sites = [], demo, workspace,
}: Props) {
  const { t, locale } = useI18n();
  const { field: f, adventure: a, reference: ref, expedition } = t.board;
  const viewport = useRef<HTMLDivElement>(null);
  const camera = useRef<{ position: number; point?: { x: number; y: number } } | null>(null);
  const [panel, setPanel] = useState<"progress" | "report" | null>(null);
  const [pickedRoad, setPickedRoad] = useState<{ choice: string; origin: number; player?: string }>();
  const [{ width, available }, setViewport] = useState({ width: workspace ? 1200 : 1000, available: 680 });
  const [chosenScale, setScale] = useState<Scale>();
  const [showLandings, setShowLandings] = useState(true);
  const [showPortals, setShowPortals] = useState(false);
  const canShowHint = !!workspace && !demo;
  const [showHint, setShowHint] = useState(false);
  useEffect(() => {
    if (!canShowHint) return;
    try {
      setShowHint(!localStorage.getItem(HINT_SEEN));
    } catch { /* Storage is optional. */ }
  }, [canShowHint]);
  function dismissHint() {
    setShowHint(false);
    try {
      localStorage.setItem(HINT_SEEN, "1");
    } catch { /* Keep it dismissed for this visit. */ }
  }
  const [picking, setPicking] = useState(false);
  const [watchId, setWatchId] = useState<string>();
  const [linked, setLinked] = useState(initialPosition);
  const [hover, setHover] = useState<number>();
  const [reference, setReference] = useState<MapReferenceTarget | null>(null);
  const trigger = useRef<{ button: HTMLButtonElement; notify?: (open: boolean) => void } | null>(null);
  const crossroads = !!rules?.crossroads && !loop;
  const defaultOverview = !!workspace || (width < 690 && crossroads && cells.length >= 60);
  const scale = chosenScale ?? (defaultOverview ? "overview" : "standard");
  const fit = !!workspace && scale === "overview";
  usePan(viewport, !fit);
  const boundedHeight = workspace ? available : undefined;
  const layout = useMemo(() => layoutField(cells, width, scale, theme, route, crossroads, boundedHeight),
    [cells, width, scale, theme, route, crossroads, boundedHeight]);
  const { stations, height, regions, byPosition, worldWidth } = layout;
  // At biome zoom each quadrant has its own visible edges.
  const biomeZoom = !!workspace && layout.four && scale === "standard";
  const panelHeight = biomeZoom ? height / 2 : height;
  const panelWidth = biomeZoom ? worldWidth / 2 : worldWidth;
  const size = settings?.size ?? (stations.at(-1)?.cell.position ?? -1) + 1;
  const { frame, movingPlayer, stepMs, result } = useRoutePlayback({ journey, players, size, loop, onJourneyComplete });
  const travelling = frame && byPosition.get(frame.position);
  const self = players.find((p) => p.seasonPlayerId === focusPlayerId);
  const checkpoints = loop ? undefined : milestones;
  const landmarks = loop ? [] : sites.filter((site) => byPosition.has(site.position));
  const watched = players.find((p) => p.seasonPlayerId === watchId) ?? self ?? players[0];
  const origin = demo?.position ?? watched?.position ?? stations[0]?.cell.position ?? 0;
  const balancePoints = demo?.balancePoints ?? watched?.balancePoints;
  const target = goal !== null && byPosition.has(goal) ? goal : null;
  const choice = pickedRoad?.origin === origin && pickedRoad.player === watched?.seasonPlayerId ? pickedRoad.choice : undefined;
  const plan = useMemo(() => planRoute({
    cells, settings: { size, loop }, origin, target, balancePoints, choice,
    rules: rules && watched !== self ? { ...rules, stopAvailable: false, maxDifficulty: false } : rules,
  }), [cells, size, loop, rules, origin, target, balancePoints, watched, self, choice]);
  const path = new Set(plan.path);
  const visited = new Map(plan.path.map((n, i) => [n, plan.path[i - 1] ?? origin]));
  const lane = watched && plan.bypass;
  const fork = lane && byPosition.get(Math.min(lane.bonus, lane.penalty) - 1);
  const rejoin = lane && byPosition.get(Math.max(lane.bonus, lane.penalty) + 1);
  const bypassPath = fork && rejoin && shortcut(fork, rejoin, worldWidth, { height, scale });
  const portals = useMemo(() => stations.flatMap((stop) => {
    const { target: to } = cellRule(stop.cell, settings);
    const end = to === undefined ? undefined : byPosition.get(to);
    return end && end !== stop ? [{ from: stop, to: end }] : [];
  }), [stations, settings, byPosition]);
  const zoom = scales.indexOf(scale);
  const projected = showLandings && plan.landings.size > 0;
  const subject = movingPlayer && movingPlayer === watched && travelling ? travelling.cell.position : origin;

  useLayoutEffect(() => {
    const el = viewport.current;
    if (!el) return;
    const measure = () => {
      const w = el.clientWidth;
      const h = el.clientHeight;
      if (w && h) setViewport(prev => w === prev.width && h === prev.available ? prev : { width: w, available: h });
    };
    measure();
    if (typeof ResizeObserver === "undefined") return;
    const observer = new ResizeObserver(measure);
    observer.observe(el);
    return () => observer.disconnect();
  }, []);
  useEffect(() => () => trigger.current?.notify?.(false), []);
  useEffect(() => { setLinked(initialPosition); }, [initialPosition]);
  useEffect(() => {
    if (watchRequest) { setLinked(undefined); setWatchId(watchRequest.id); }
  }, [watchRequest]);

  // Follow a new target or a moving runner even after a manual jump.
  useLayoutEffect(() => {
    camera.current = null;
  }, [linked, subject, watched?.seasonPlayerId, watchRequest]);
  useLayoutEffect(() => {
    const el = viewport.current;
    const stop = byPosition.get(camera.current?.position ?? linked ?? subject);
    if (!el || !stop || !el.clientHeight) return;
    if (fit) {
      el.scrollLeft = el.scrollTop = 0;
      return;
    }
    const point = camera.current?.point;
    const x = point ? point.x * worldWidth : stop.x;
    const y = point ? point.y * height : stop.y;
    const alignRow = !point && layout.four && height / 2 <= el.clientHeight && el.clientWidth >= worldWidth / 2;
    el.scrollLeft = biomeZoom ? (x < worldWidth / 2 ? 0 : worldWidth / 2) : x - el.clientWidth / 2;
    el.scrollTop = biomeZoom || alignRow
      ? (y < height / 2 ? 0 : height - el.clientHeight) : y - el.clientHeight / 2;
  }, [byPosition, linked, subject, watched?.seasonPlayerId, watchRequest, height, worldWidth, layout.four, fit, scale, biomeZoom]);

  // One wheel gesture selects a biome, the next explores it in detail.
  const wheelAt = useRef(-Infinity);
  const standalone = !!workspace;
  useEffect(() => {
    const el = viewport.current;
    if (!el || !standalone) return;
    function wheel(event: WheelEvent) {
      if (!el || event.ctrlKey || event.metaKey || !event.deltaY || Math.abs(event.deltaX) > Math.abs(event.deltaY)) return;
      event.preventDefault();
      const next = scales[zoom - Math.sign(event.deltaY)];
      if (!next || event.timeStamp - wheelAt.current < 180) return;
      wheelAt.current = event.timeStamp;
      const rect = el.getBoundingClientRect();
      camera.current = { position: linked ?? subject, point: {
        x: (el.scrollLeft + event.clientX - rect.left) / worldWidth,
        y: (el.scrollTop + event.clientY - rect.top) / height,
      } };
      setScale(next);
    }
    el.addEventListener("wheel", wheel, { passive: false });
    return () => el.removeEventListener("wheel", wheel);
  }, [standalone, zoom, linked, subject, worldWidth, height]);

  function zoomTo(next: Scale) {
    const el = viewport.current;
    const stop = byPosition.get(camera.current?.position ?? linked ?? subject);
    if (el && stop && el.clientWidth && el.clientHeight) {
      // On an axis that already fits, zoom into the last destination instead of the atlas seam.
      const x = worldWidth > el.clientWidth ? el.scrollLeft + el.clientWidth / 2 : stop.x;
      const y = height > el.clientHeight ? el.scrollTop + el.clientHeight / 2 : stop.y;
      if (layout.four || workspace) {
        camera.current = { position: stop.cell.position, point: { x: x / worldWidth, y: y / height } };
      } else {
        // A custom course can change its row count at a new scale. Anchor it to a visible stop.
        const distance = (s: Station) => Math.hypot(s.x - x, s.y - y);
        const nearest = stations.reduce((a, b) => distance(a) <= distance(b) ? a : b);
        camera.current = { position: nearest.cell.position };
      }
    }
    setScale(next);
  }

  function locate(position: number, focus = true, region = false) {
    const el = viewport.current;
    const stop = byPosition.get(position);
    if (!el || !stop) return;
    camera.current = { position };
    const tile = layout.four && (region || workspace && scale === "standard") &&
      layout.terrain.find(p => stop.x >= p.x && stop.x < p.x + p.width && stop.y >= p.y && stop.y < p.y + p.height);
    if (!fit) {
      el.scrollLeft = tile && el.clientWidth >= tile.width
        ? tile.x + (tile.width - el.clientWidth) / 2 : stop.x - el.clientWidth / 2;
      el.scrollTop = tile && el.clientHeight >= tile.height
        ? tile.y + (tile.height - el.clientHeight) / 2 : stop.y - el.clientHeight / 2;
    }
    if (focus) el.querySelector<HTMLButtonElement>(`[data-map-stop="${position}"]`)?.focus({ preventScroll: true });
  }
  function follow(id: string) {
    setLinked(undefined);
    setWatchId(id);
    const next = players.find((p) => p.seasonPlayerId === id);
    if (next) locate(next.position, false);
  }
  function inspect(value: MapReferenceTarget, button: HTMLButtonElement) {
    trigger.current = { button, notify: onReferenceOpenChange };
    onReferenceOpenChange?.(true);
    setReference(value);
  }
  function closeReference() {
    const opener = trigger.current;
    trigger.current = null;
    opener?.notify?.(false);
    setReference(null);
    if (opener && !opener.button.isConnected && reference && "position" in reference) locate(reference.position);
  }
  function navigate(event: KeyboardEvent<HTMLButtonElement>, stop: Station, i: number) {
    const directions: Record<string, number> = { ArrowRight: 1, ArrowLeft: -1, ArrowDown: 1, ArrowUp: -1 };
    const delta = directions[event.key];
    if (!delta) return;
    event.preventDefault();
    const next = event.key === "ArrowUp" || event.key === "ArrowDown"
      ? verticalNeighbor(stations, stop, delta)
      : stations[loop ? (i + delta + stations.length) % stations.length : i + delta];
    if (next) locate(next.cell.position);
  }

  if (!stations.length) return null;
  const comparison = plan.fork && <RoadChoice fork={plan.fork} short={choice === forkKey(plan.fork)} demo={!!demo}
    onChange={(short) => {
      const current = plan.fork!;
      setPickedRoad(short ? { choice: forkKey(current), origin, player: watched?.seasonPlayerId } : undefined);
      locate(short ? current.mainEnd + 1 : current.start + 2, false);
    }} />;
  function showStop(position: number) {
    setPanel(null);
    locate(position);
  }
  const progress = <>
      <MilestoneStrip milestones={checkpoints} position={self?.position} onLocate={showStop} crossroads={crossroads} size={size} />
      {landmarks.length > 0 && (
        <div className={styles.landmarks} role="group" aria-label={expedition.heading}>
          {landmarks.map(({ kind, position, state }) => {
            const name = expedition[kind].name;
            const label = format(expedition.locate, { name, position, state: expedition[state] });
            return (
              <button key={kind} type="button" data-site={state} aria-label={label} title={label} onClick={() => showStop(position)}>
                <SiteIcon kind={kind} />
                <span>{name}</span>
                <b>#{position}</b>
                <small>{expedition[state]}</small>
              </button>
            );
          })}
        </div>
      )}
      <div className={styles.legend}>
        {watched && <span><MapPinIcon className="size-4 text-amber" aria-hidden />
          {format(f.watching, { name: nameOf(watched) })} · #{subject}
          {watched.currentGame?.title && <> · {watched.currentGame.title}</>}</span>}
        {projected && rules && <span>
          <CubeIcon className="size-4 text-amber" aria-hidden />{format(f.forecast, {
            dice: `${rules.passDiceCount}d${rules.sides}${plan.bonus ? " +" + plan.bonus : ""}`,
          })}
        </span>}
      </div>
  </>;
  const tools = (
    <div className={styles.tools}>
      {!!plan.landings.size && <button type="button" className={styles.tool} title={f.projection} aria-label={f.projection}
        aria-pressed={showLandings} onClick={() => setShowLandings(!showLandings)}><CubeIcon /></button>}
      {portals.length > 0 && <button type="button" className={styles.tool} title={f.portals} aria-label={f.portals}
        aria-pressed={showPortals} onClick={() => setShowPortals(!showPortals)}><ArrowsRightLeftIcon /></button>}
      {workspace && <button type="button" className={styles.tool} title={f.fit} aria-label={f.fit}
        disabled={fit} onClick={() => zoomTo("overview")}><ArrowsPointingInIcon /></button>}
      <button type="button" className={styles.tool} title={f.overview} aria-label={f.overview}
        disabled={zoom === 0} onClick={() => zoomTo(scales[zoom - 1])}><MagnifyingGlassMinusIcon /></button>
      <button type="button" className={styles.tool} title={f.large} aria-label={f.large}
        disabled={zoom === scales.length - 1} onClick={() => zoomTo(scales[zoom + 1])}><MagnifyingGlassPlusIcon /></button>
      <button type="button" aria-haspopup="dialog" className={styles.tool} title={ref.guide} aria-label={ref.guide}
        onClick={(e) => inspect({ kind: "guide" }, e.currentTarget)}><BookOpenIcon /></button>
    </div>
  );
  const controls = (
    <div className={styles.bar}>
      <button type="button" title={picking ? f.cancel : target === null ? f.pick : f.change}
        aria-label={picking ? f.cancel : target === null ? f.pick : f.change}
        className={`hud-btn inline-flex min-h-11 items-center gap-2 text-sm ${picking ? "hud-btn-primary" : ""}`}
        aria-pressed={picking} onClick={() => setPicking(!picking)}>
        <FlagIcon className="size-4 text-amber" aria-hidden style={picking ? { color: "currentColor" } : undefined} />
        <span>{picking ? f.cancel : target === null ? f.pick : f.change}</span>
      </button>
      {demo && <div className={styles.demo}>
        <strong aria-live="polite">
          {demo.via !== undefined && demo.via !== origin && <span className="text-red-300">
            {format(f.via, { cells: `#${demo.via}` })} <ArrowRightIcon className="size-4" aria-hidden />
          </span>}
          {format(a.cell, { n: origin })}{plan.bonus > 0 && ` · +${plan.bonus}`}
        </strong>
        {origin < size - 1 ? [...plan.landings].flatMap(([end, totals]) => totals.map(total => ({ total, end })))
          .sort((a, b) => a.total - b.total).map(({ total, end }) => {
            const label = format(t.board.forks.tryRoll, { dice: total, end });
            return <button type="button" key={total} data-roll={total} className={styles.tool}
              title={label} aria-label={label}
              onClick={() => { setPickedRoad(undefined); demo.move(end, plan.via.get(total)); locate(end, false); }}>
              <span>{total}</span><small>#{end}</small>
            </button>;
          }) : <span>{t.core.cellTypes.finish}</span>}
        <button type="button" className={styles.tool} title={t.board.forks.start} aria-label={t.board.forks.start}
          onClick={() => { setPickedRoad(undefined); demo.move(0); locate(0, false); }}><ArrowPathIcon /></button>
      </div>}
      {watched && <div className={styles.watch}>
        <Select aria-label={a.follow} value={watched.seasonPlayerId} onChange={(e) => follow(e.target.value)}>
          {players.map((p) => <option key={p.seasonPlayerId} value={p.seasonPlayerId}>
            {nameOf(p)} · #{p.position}{workspace && p.currentGame?.title && ` · ${p.currentGame.title}`}
          </option>)}
        </Select>
        {self && <button className={`${styles.tool} ${styles.locate}`} type="button" title={a.locate} aria-label={f.findMe}
          onClick={() => {
            follow(self.seasonPlayerId);
            if (scale === "overview") setScale("standard");
          }}><ViewfinderCircleIcon /><span>{f.findMe}</span></button>}
      </div>}
      {workspace && <div className={styles.actions}>
        {workspace.report && <button type="button" aria-haspopup="dialog" className={styles.tool}
          title={t.board.roster.title} aria-label={t.board.roster.title} onClick={() => setPanel("report")}>
          <UserGroupIcon /><b>{players.length}</b>
        </button>}
        {(checkpoints?.positions.length || workspace.progress || !!landmarks.length) ? <button type="button" aria-haspopup="dialog" className={styles.tool}
          title={f.progress} aria-label={f.progress} onClick={() => setPanel("progress")}>
          <TrophyIcon /><span>{f.progress}</span>
        </button> : null}
      </div>}
      {!workspace && <>{comparison}{tools}</>}
    </div>
  );
  return (
    <div className={styles.field} data-scale={scale} data-theme={theme} data-demo={!!demo}
      id={workspace ? "adventure-map" : undefined} data-map-page={workspace ? "" : undefined} aria-label={workspace?.title}
      data-small={!!layout.tile && layout.tile < 30} data-portrait={layout.portrait}
      style={layout.tile ? { "--tile-h": `${layout.tile}px` } as CSSProperties : undefined}
      onKeyDown={(e) => { if (e.key === "Escape") setPicking(false); }}>
      {workspace?.renderBar ? workspace.renderBar(controls) : controls}
      {showHint && !picking && target === null && !journey && (
        <div className={styles.firstVisit}>
          <span>{f.firstVisit}</span>
          <button type="button" aria-label={t.core.dashboard.close} onClick={dismissHint}>
            <XMarkIcon className="size-5" aria-hidden />
          </button>
        </div>
      )}
      {picking ? <p className={styles.hint} role="status">{f.hint}</p> : target !== null &&
        <GoalSummary goal={target} plan={plan} clear={() => setGoal(null)} locate={() => locate(target)} />}
      {lane && fork && rejoin && <div className="border-t border-sky-300/30 bg-sky-950/30 px-3 py-2">
        <BypassPreview lane={lane} onMap />
      </div>}
      {result}
      <div ref={viewport} className={styles.viewport} role="region" aria-label={format(f.mapTitle, { n: cells.length })}>
        <div className={styles.canvas} style={{ height, width: worldWidth }}>
          <Terrain theme={theme} world={layout} />
          <svg aria-hidden className={styles.tracks} viewBox={`0 0 ${worldWidth} ${height}`} preserveAspectRatio="none">
            {layout.roads.map(({ a, b, short, fork: junction }) => {
              const { d, direction, length } = linkShape(a, b);
              const showDirection = length > (scale === "overview" ? 60 : scale === "large" ? 98 : 75)
                && (a.landscape !== b.landscape || scale !== "overview" && junction &&
                  (junction.start === a.cell.position || junction.end === b.cell.position));
              const active = junction && plan.fork?.start === junction.start && short === (choice === forkKey(junction));
              return <g key={`${a.cell.position}-${b.cell.position}`} data-short={short} data-selected={active}
                data-path={visited.get(b.cell.position) === a.cell.position}>
                <path d={d} className={styles.road} />
                <path d={d} className={styles.dashes} />
                {showDirection && <path transform={direction} className={styles.direction} d="M-5 -6 5 0 -5 6Z" />}
              </g>;
            })}
            {bypassPath && <g>
              <path className={styles.road} d={bypassPath} />
              <path className={styles.bypass} d={bypassPath} />
            </g>}
            {loop && stations.length > 1 && <path className={styles.loop} data-path={path.has(stations[0].cell.position)}
              d={shortcut(stations.at(-1)!, stations[0], worldWidth)} />}
            {portals.map(({ from, to }) => (showPortals || hover === from.cell.position || hover === to.cell.position ||
              target === to.cell.position || target === from.cell.position) &&
              <path className={styles.portal} data-portal={from.cell.position} key={from.cell.position} d={shortcut(from, to, worldWidth)} />)}
          </svg>
          {stations.map((stop, i) => {
            const { cell } = stop;
            const n = cell.position;
            const localY = stop.y % panelHeight;
            const occupants = players.filter((p) => p.position === n && !(travelling && p === movingPlayer));
            const token = occupants.find((p) => p === watched) ?? occupants[0];
            const peer = workspace && occupants.length === 1 && token?.canInspectInventory ? token : undefined;
            const peerTitle = peer && format(t.iee.panel.peer.title, { name: nameOf(peer) });
            const names = occupants.map(nameOf).join(", ");
            const here = objects.filter((o) => o.cell === n);
            const object = here[0];
            const { target: exit, points, steps, key } = cellRule(cell, settings);
            const type = key === "bonus" || key === "penalty" || key === "teleport" ? key : cell.cellType;
            const junction = layout.forks.find(j => j.start === n);
            const branch = layout.forks.find(j => j.start < n && n < j.end);
            const effect = steps || points;
            const signed = effect && (effect > 0 ? `+${effect}` : String(effect));
            const totals = plan.landings.get(n);
            const checkpoint = checkpoints?.positions.includes(n);
            const reached = self && checkpoints?.reached.includes(n);
            const site = landmarks.find((landmark) => landmark.position === n);
            const caption = [format(a.cell, { n }), t.core.cellTypes[type], cell.label, a.landscapes[stop.landscape],
              junction && format(t.board.forks.heading, { start: n, end: junction.end }),
              branch && (n > branch.mainEnd ? t.board.forks.short : t.board.forks.main),
              points && format(t.board.cell.amount, { n: points > 0 ? `+${points}` : points }),
              steps && format(a.walk, { n: steps > 0 ? `+${steps}` : steps }),
              settings?.wheels && (cell.cellType === "bonus" ? ref.positiveWheel : cell.cellType === "penalty" && ref.negativeWheel),
              settings?.challenges && cell.cellType === "event" && ref.eventChallenge,
              checkpoint && format(reached ? t.board.milestones.reached : t.board.milestones.point, { n }),
              site && expedition[site.kind].name, site && expedition[site.state],
              site && (site.state === "hidden" ? format(expedition.discover, { position: n })
                : format(expedition.progress, { count: site.contributors, target: site.target })),
              exit != null && format(t.board.cell.teleportTarget, { n: exit }), names,
              totals && projected && format(f.sum, { n: diceTotals(totals) })].filter(Boolean).join(" · ");
            return <div key={n} className={styles.station} style={place(stop)}
              data-top={localY < 55} data-bottom={panelHeight - localY < 48} data-right={panelWidth - stop.x % panelWidth < 50}
              data-marked={target === n} data-here={n === subject} data-linked={linked === n}
              data-on-path={path.has(n)} data-reachable={projected && !!totals}>
              <button type="button" data-map-stop={n} data-type={type} data-site={site?.state} title={caption} aria-label={caption}
                className={styles.stop} onKeyDown={(e) => navigate(e, stop, i)}
                onPointerEnter={() => setHover(n)} onPointerLeave={() => setHover(undefined)}
                onFocus={() => setHover(n)} onBlur={() => setHover(undefined)}
                onClick={() => {
                  if (!picking) return onSelectCell?.(n);
                  setGoal(n); setPicking(false);
                }}>
                <span className={styles.face}>
                  {(type === "start" || type === "finish") && <CellTypeIcon type={type} className={styles.glyph} />}
                  <b>{n}</b>
                </span>
                {!!signed && exit == null && (scale === "large" || (workspace && !fit) || hover === n) && <span className={styles.value} aria-hidden>
                  {!!steps && (steps > 0 ? <ArrowRightIcon /> : <ArrowLeftIcon />)}{signed}
                </span>}
                {site && <span className={styles.siteMarker} aria-hidden><SiteIcon kind={site.kind} /></span>}
                {target === n && <FlagIcon className={styles.flag} aria-hidden />}
                {checkpoint && <span className={styles.checkpoint} data-reached={reached} aria-hidden>
                  {reached ? <CheckIcon /> : <TrophyIcon />}
                </span>}
                {exit != null && (hover === n || scale === "large" || showPortals) && <span className={styles.destination}><ArrowRightIcon />{exit}</span>}
                {loop && i === stations.length - 1 && exit == null &&
                  <span className={styles.destination}>{format(f.loopTo, { n: stations[0].cell.position })}</span>}
              </button>
              {token && <button type="button" aria-haspopup="dialog" title={peerTitle ?? names}
                aria-label={peerTitle ?? format(ref.playersButton, { n })} className={styles.token}
                onClick={(e) => inspect({ kind: "players", position: n, peerId: peer?.seasonPlayerId }, e.currentTarget)}>
                <Token player={token} />
                {occupants.length > 1 && <b>+{occupants.length - 1}</b>}
              </button>}
              {object && <button type="button" aria-haspopup="dialog" title={here.map((o) => o.name[locale] || o.name.ru).join(", ")}
                className={styles.object} aria-label={format(ref.objectsButton, { n })}
                onClick={(e) => inspect({ kind: "objects", position: n }, e.currentTarget)}>
                <IeeIcon kind="item" glyph={object.glyph} entryKey={object.key} art={object.art} className="size-4" />
              </button>}
            </div>;
          })}
          {travelling && movingPlayer && <span className={styles.traveller} data-top={travelling.y % panelHeight < 55} aria-hidden
            style={{ ...place(travelling), transitionDuration: frame.jump ? "0ms" : `${stepMs}ms` }}><Token player={movingPlayer} /></span>}
        </div>
      </div>
      {workspace && <div className={styles.strip}>
        {comparison}
        <FieldKey world={layout} draggable={!fit} comparing={!!comparison} />
        {tools}
      </div>}
      <div className={styles.nav} role="group" aria-label={a.biomes}>
        {regions.map(({ landscape, from, to }) => <div key={from}>
          <button type="button"
            aria-current={subject >= from && subject <= to ? "location" : undefined}
            aria-label={format(t.board.forks.switchView, { name: a.landscapes[landscape], range: `${from}–${to}` })}
            onClick={() => {
              locate(from, true, true);
              if (workspace && layout.four) setScale("standard");
            }}>
            <BiomeIcon landscape={landscape} className="size-5 shrink-0" />
            <span>{a.landscapes[landscape]}</span><b>{from}–{to}</b>
          </button>
          <button type="button" aria-haspopup="dialog"
            aria-label={format(ref.landmarkButton, { name: a.landscapes[landscape] })}
            onClick={e => inspect({ kind: "landmark", landscape, from, to }, e.currentTarget)}>
            <InformationCircleIcon className="size-5 text-dim" aria-hidden />
          </button>
        </div>)}
      </div>
      {!workspace && <FieldKey world={layout} />}
      {workspace ? <>
        <MapPanel title={t.board.stats.title} open={panel === "report"} onClose={() => setPanel(null)}>
          {workspace.report}
          {workspace.preview}
        </MapPanel>
        <MapPanel title={f.progress} open={panel === "progress"} onClose={() => setPanel(null)}>
          {progress}
          {workspace.progress}
        </MapPanel>
      </> : progress}
      <MapReferenceDialog target={reference} field onClose={closeReference} cells={cells}
        players={players} objects={objects} loop={loop} rulesHref={rulesHref} preview={!!demo} />
    </div>
  );
}
