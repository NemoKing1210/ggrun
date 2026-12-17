"use client";

import { useEffect, useMemo, useRef, useState, type KeyboardEvent } from "react";
import {
  ArrowRightIcon, ArrowsRightLeftIcon, BookOpenIcon, CheckIcon, CubeIcon, FlagIcon,
  MagnifyingGlassMinusIcon, MagnifyingGlassPlusIcon, MapPinIcon,
  TrophyIcon, ViewfinderCircleIcon, XMarkIcon,
} from "@heroicons/react/24/outline";
import { useI18n } from "@/lib/i18n/client";
import { format } from "@/lib/i18n/format";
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
import { layoutField, diceTotals, linkPath, shortcut, type Scale, type Station } from "./layout";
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
};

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
      <span>{plan.distance === null ? f.behind : plan.distance === 0 ? f.arrived : format(f.distance, { n: plan.distance })}</span>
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
  goal, setGoal, watchRequest, milestones, sites = [],
}: Props) {
  const { t, locale } = useI18n();
  const { field: f, adventure: a, reference: ref, expedition } = t.board;
  const viewport = useRef<HTMLDivElement>(null);
  const [width, setWidth] = useState(1000);
  const [scale, setScale] = useState<Scale>("standard");
  const [showLandings, setShowLandings] = useState(true);
  const [showPortals, setShowPortals] = useState(false);
  const [picking, setPicking] = useState(false);
  const [watchId, setWatchId] = useState<string>();
  const [linked, setLinked] = useState(initialPosition);
  const [hover, setHover] = useState<number>();
  const [reference, setReference] = useState<MapReferenceTarget | null>(null);
  const trigger = useRef<{ button: HTMLButtonElement; notify?: (open: boolean) => void } | null>(null);
  const layout = useMemo(() => layoutField(cells, width, scale, theme, route), [cells, width, scale, theme, route]);
  const { stations, height, regions, byPosition } = layout;
  const size = settings?.size ?? (stations.at(-1)?.cell.position ?? -1) + 1;
  const { frame, movingPlayer, stepMs, result } = useRoutePlayback({ journey, players, size, loop, onJourneyComplete });
  const travelling = frame && byPosition.get(frame.position);
  const self = players.find((p) => p.seasonPlayerId === focusPlayerId);
  const checkpoints = loop ? undefined : milestones;
  const landmarks = loop ? [] : sites.filter((site) => byPosition.has(site.position));
  const watched = players.find((p) => p.seasonPlayerId === watchId) ?? self ?? players[0];
  const origin = watched?.position ?? stations[0]?.cell.position ?? 0;
  const target = goal !== null && byPosition.has(goal) ? goal : null;
  const plan = useMemo(() => planRoute({
    cells, settings: { size, loop }, origin, target, balancePoints: watched?.balancePoints,
    rules: rules?.stopAvailable && watched !== self ? { ...rules, stopAvailable: false } : rules,
  }), [cells, size, loop, rules, origin, target, watched, self]);
  const path = new Set(plan.path);
  const lane = watched && plan.bypass;
  const fork = lane && byPosition.get(Math.min(lane.bonus, lane.penalty) - 1);
  const rejoin = lane && byPosition.get(Math.max(lane.bonus, lane.penalty) + 1);
  const portals = useMemo(() => stations.flatMap((stop) => {
    const { target: to } = cellRule(stop.cell, settings);
    const end = to === undefined ? undefined : byPosition.get(to);
    return end && end !== stop ? [{ from: stop, to: end }] : [];
  }), [stations, settings, byPosition]);
  const zoom = scales.indexOf(scale);
  const projected = showLandings && plan.landings.size > 0;
  const subject = movingPlayer && movingPlayer === watched && travelling ? travelling.cell.position : origin;

  useEffect(() => {
    const el = viewport.current;
    if (!el) return;
    const measure = () => { if (el.clientWidth > 0) setWidth(el.clientWidth); };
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

  // Pan inside the board only. A spectator reading another card keeps their place.
  const centerY = byPosition.get(linked ?? subject)?.y;
  useEffect(() => {
    const el = viewport.current;
    if (!el || centerY === undefined || el.clientHeight === 0) return;
    el.scrollTop = centerY - el.clientHeight / 2;
  }, [centerY, watchRequest, width, scale]);
  function locate(position: number, focus = true) {
    const el = viewport.current;
    const stop = byPosition.get(position);
    if (!el || !stop) return;
    el.scrollTop = stop.y - el.clientHeight / 2;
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
      ? stations.find((s) => s.row === stop.row + delta && s.column === stop.column)
      : stations[loop ? (i + delta + stations.length) % stations.length : i + delta];
    if (next) locate(next.cell.position);
  }

  if (!stations.length) return null;
  return (
    <div className={styles.field} data-scale={scale} data-theme={theme}
      onKeyDown={(e) => { if (e.key === "Escape") setPicking(false); }}>
      <MilestoneStrip milestones={checkpoints} position={self?.position} onLocate={locate} />
      <div className={styles.bar}>
        <button type="button" className={`hud-btn inline-flex min-h-11 items-center gap-2 text-sm ${picking ? "hud-btn-primary" : ""}`}
          aria-pressed={picking} onClick={() => setPicking(!picking)}>
          <FlagIcon className="size-4 text-amber" aria-hidden style={picking ? { color: "currentColor" } : undefined} />
          {picking ? f.cancel : target === null ? f.pick : f.change}
        </button>
        {watched && <div className={styles.watch}>
          <Select aria-label={a.follow} value={watched.seasonPlayerId} onChange={(e) => follow(e.target.value)}>
            {players.map((p) => <option key={p.seasonPlayerId} value={p.seasonPlayerId}>
              {nameOf(p)} · #{p.position}
            </option>)}
          </Select>
          {self && <button className={styles.tool} type="button" title={a.locate} aria-label={a.locate}
            onClick={() => follow(self.seasonPlayerId)}><ViewfinderCircleIcon /></button>}
        </div>}
        <div className={styles.tools}>
          {!!plan.landings.size && <button type="button" className={styles.tool} title={f.projection} aria-label={f.projection}
            aria-pressed={showLandings} onClick={() => setShowLandings(!showLandings)}><CubeIcon /></button>}
          {portals.length > 0 && <button type="button" className={styles.tool} title={f.portals} aria-label={f.portals}
            aria-pressed={showPortals} onClick={() => setShowPortals(!showPortals)}><ArrowsRightLeftIcon /></button>}
          <button type="button" className={styles.tool} title={f.overview} aria-label={f.overview}
            disabled={zoom === 0} onClick={() => setScale(scales[zoom - 1])}><MagnifyingGlassMinusIcon /></button>
          <button type="button" className={styles.tool} title={f.large} aria-label={f.large}
            disabled={zoom === scales.length - 1} onClick={() => setScale(scales[zoom + 1])}><MagnifyingGlassPlusIcon /></button>
          <button type="button" aria-haspopup="dialog" className={styles.tool} title={ref.guide} aria-label={ref.guide}
            onClick={(e) => inspect({ kind: "guide" }, e.currentTarget)}><BookOpenIcon /></button>
        </div>
      </div>
      {picking ? <p className={styles.hint} role="status">{f.hint}</p> : target !== null &&
        <GoalSummary goal={target} plan={plan} clear={() => setGoal(null)} locate={() => locate(target)} />}
      {lane && fork && rejoin && <div className="border-t border-sky-300/30 bg-sky-950/30 px-3 py-2">
        <BypassPreview lane={lane} onMap />
      </div>}
      {result}
      <div ref={viewport} className={styles.viewport} role="region" aria-label={format(f.mapTitle, { n: cells.length })}>
        <div className={styles.canvas} style={{ height }}>
          <svg aria-hidden className={styles.tracks} viewBox={`0 0 ${width} ${height}`} preserveAspectRatio="none">
            {stations.slice(1).map((b, i) => {
              const d = linkPath(stations[i], b, width);
              return <g key={b.cell.position} data-path={path.has(b.cell.position)}>
                <path d={d} className={styles.road} />
                <path d={d} className={styles.dashes} />
              </g>;
            })}
            {fork && rejoin && <g>
              <path className={styles.road} d={shortcut(fork, rejoin, width)} />
              <path className={styles.bypass} d={shortcut(fork, rejoin, width)} />
            </g>}
            {loop && stations.length > 1 && <path className={styles.loop} data-path={path.has(stations[0].cell.position)}
              d={shortcut(stations.at(-1)!, stations[0], width)} />}
            {portals.map(({ from, to }) => (showPortals || hover === from.cell.position || hover === to.cell.position ||
              target === to.cell.position || target === from.cell.position) &&
              <path className={styles.portal} key={from.cell.position} d={shortcut(from, to, width)} />)}
          </svg>
          {stations.map((stop, i) => {
            const { cell } = stop;
            const n = cell.position;
            const occupants = players.filter((p) => p.position === n && !(travelling && p === movingPlayer));
            const token = occupants.find((p) => p === watched) ?? occupants[0];
            const names = occupants.map(nameOf).join(", ");
            const here = objects.filter((o) => o.cell === n);
            const object = here[0];
            const { target: exit } = cellRule(cell, settings);
            const totals = plan.landings.get(n);
            const checkpoint = checkpoints?.positions.includes(n);
            const reached = self && checkpoints?.reached.includes(n);
            const site = landmarks.find((landmark) => landmark.position === n);
            const caption = [format(a.cell, { n }), t.core.cellTypes[cell.cellType], cell.label, a.landscapes[stop.landscape],
              checkpoint && format(reached ? t.board.milestones.reached : t.board.milestones.point, { n }),
              site && expedition[site.kind].name, site && expedition[site.state],
              site && (site.state === "hidden" ? format(expedition.discover, { position: n })
                : format(expedition.progress, { count: site.contributors, target: site.target })),
              exit != null && format(t.board.cell.teleportTarget, { n: exit }), names,
              totals && projected && format(f.sum, { n: diceTotals(totals) })].filter(Boolean).join(" · ");
            return <div key={n} className={styles.station} style={place(stop)}
              data-marked={target === n} data-here={n === subject} data-linked={linked === n}
              data-on-path={path.has(n)} data-reachable={projected && !!totals}>
              <button type="button" data-map-stop={n} data-type={cell.cellType} data-site={site?.state} title={caption} aria-label={caption}
                className={styles.stop} onKeyDown={(e) => navigate(e, stop, i)}
                onPointerEnter={() => setHover(n)} onPointerLeave={() => setHover(undefined)}
                onFocus={() => setHover(n)} onBlur={() => setHover(undefined)}
                onClick={() => {
                  if (!picking) return onSelectCell?.(n);
                  setGoal(n); setPicking(false);
                }}>
                <span className={styles.face}>
                  {cell.cellType !== "normal" && <CellTypeIcon type={cell.cellType} className={styles.glyph} />}
                  <b>{n}</b>
                </span>
                {site && <span className={styles.siteMarker} aria-hidden><SiteIcon kind={site.kind} /></span>}
                {target === n && <FlagIcon className={styles.flag} aria-hidden />}
                {checkpoint && <span className={styles.checkpoint} data-reached={reached} aria-hidden>
                  {reached ? <CheckIcon /> : <TrophyIcon />}
                </span>}
                {exit != null && <span className={styles.destination}><ArrowRightIcon />{exit}</span>}
                {loop && i === stations.length - 1 && exit == null &&
                  <span className={styles.destination}>{format(f.loopTo, { n: stations[0].cell.position })}</span>}
              </button>
              {token && <button type="button" aria-haspopup="dialog" title={names}
                aria-label={format(ref.playersButton, { n })} className={styles.token}
                onClick={(e) => inspect({ kind: "players", position: n }, e.currentTarget)}>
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
          {travelling && movingPlayer && <span className={styles.traveller} aria-hidden
            style={{ ...place(travelling), transitionDuration: frame.jump ? "0ms" : `${stepMs}ms` }}><Token player={movingPlayer} /></span>}
        </div>
      </div>
      {landmarks.length > 0 && (
        <div className={styles.landmarks} role="group" aria-label={expedition.heading}>
          {landmarks.map(({ kind, position, state }) => {
            const name = expedition[kind].name;
            const label = format(expedition.locate, { name, position, state: expedition[state] });
            return (
              <button key={kind} type="button" data-site={state} aria-label={label} title={label} onClick={() => locate(position)}>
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
      <div className={styles.biomes} role="group" aria-label={a.biomes}>
        {regions.map(({ landscape, from, to }) => <button key={from} type="button"
          onClick={(e) => inspect({ kind: "landmark", landscape, from, to }, e.currentTarget)}>
          <BiomeIcon landscape={landscape} className="size-5 shrink-0" />
          <span>{a.landscapes[landscape]}</span><b>{from}–{to}</b>
        </button>)}
      </div>
      <MapReferenceDialog target={reference} field onClose={closeReference} cells={cells}
        players={players} objects={objects} loop={loop} rulesHref={rulesHref} />
    </div>
  );
}
