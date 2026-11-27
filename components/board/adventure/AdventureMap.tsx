"use client";

import { useEffect, useId, useMemo, useRef, useState, type KeyboardEvent } from "react";
import { motion, useReducedMotion } from "framer-motion";
import {
  ArrowPathIcon, ArrowRightIcon, ArrowsRightLeftIcon, ChevronLeftIcon, ChevronRightIcon,
  BookOpenIcon, FlagIcon, InformationCircleIcon, MapIcon, MapPinIcon, ShieldCheckIcon, UserGroupIcon, UserIcon, ViewfinderCircleIcon,
} from "@heroicons/react/24/outline";
import type { BoardJourney, BoardObjectView, BoardTheme, BoardRoute } from "@/lib/engine/types";
import { useI18n } from "@/lib/i18n/client";
import { format } from "@/lib/i18n/format";
import { IeeIcon } from "@/components/iee/IeeIcon";
import { Select } from "@/components/ui/Select";
import { CellTypeIcon } from "../CellTypeIcon";
import { makeSectors, travelFrames, type AdventureCell, type AdventurePlayer, type Landscape } from "./layout";
import { MapReferenceDialog, type MapReferenceTarget } from "./MapReferenceDialog";
import { BiomeNavigation } from "./BiomeNavigation";
import styles from "./AdventureMap.module.css";

export type { AdventureCell, AdventurePlayer } from "./layout";

// Coordinates of the landmark in each landscape plate.
const landmarks: Record<Landscape, [number, number]> = {
  "pine-pass": [50, 23], quarry: [42, 18], wetlands: [42, 25], waterfront: [25, 22],
  elderwood: [59, 20], forge: [46, 27], moonmarsh: [40, 21], citadel: [49, 21],
};

export interface AdventureMapProps {
  cells: readonly AdventureCell[];
  players: readonly AdventurePlayer[];
  loop: boolean;
  theme: BoardTheme;
  route?: BoardRoute;
  objects?: readonly BoardObjectView[];
  focusPlayerId?: string | null;
  initialPosition?: number | null;
  journey?: BoardJourney | null;
  onJourneyComplete?: (id: string) => void;
  onSelectCell?: (position: number) => void;
  onReferenceOpenChange?: (open: boolean) => void;
  rulesHref?: string;
  compact?: boolean;
}

export function AdventureMap({
  cells, players, loop, theme, route, objects = [], focusPlayerId, initialPosition,
  journey, onJourneyComplete, onSelectCell, onReferenceOpenChange, compact = false, rulesHref = "/rules",
}: AdventureMapProps) {
  const { t, locale } = useI18n();
  const labels = t.board.adventure;
  const sectors = useMemo(() => makeSectors(cells, theme, route), [cells, theme, route]);
  const sectorAt = useMemo(() => new Map(sectors.flatMap((sector, i) =>
    sector.stops.map(({ cell }) => [cell.position, i] as const))), [sectors]);
  const boardSize = sectors.at(-1)?.stops.at(-1)?.cell.position;
  const reduced = useReducedMotion();
  const [manualSector, setManualSector] = useState<number | null>(() =>
    initialPosition == null ? null : sectorAt.get(initialPosition) ?? null);
  const [overview, setOverview] = useState(false);
  const [watchId, setWatchId] = useState<string>();
  const [reference, setReference] = useState<MapReferenceTarget | null>(null);
  const referenceTrigger = useRef<{
    button: HTMLButtonElement;
    notify?: (open: boolean) => void;
  } | null>(null);
  const landmarkId = useId();
  const [playhead, setPlayhead] = useState({ id: "", index: 0 });
  const [lastJourney, setLastJourney] = useState<BoardJourney | null>(null);
  const finished = useRef<string | null>(null);
  const onComplete = useRef(onJourneyComplete);
  useEffect(() => { onComplete.current = onJourneyComplete; }, [onJourneyComplete]);
  useEffect(() => () => referenceTrigger.current?.notify?.(false), []);
  const frames = useMemo(() => journey ? travelFrames(journey, (boardSize ?? -1) + 1, loop) : [],
    [journey, boardSize, loop]);
  const currentFrame = playhead.id === journey?.id ? playhead.index : 0;
  const stepMs = Math.min(200, Math.max(55, 1050 / Math.max(1, frames.length - 1)));
  const playing = !!journey && lastJourney?.id !== journey.id;
  const frame = playing && !reduced ? frames[currentFrame] : undefined;
  const focusPlayer = players.find((p) => p.seasonPlayerId === (watchId ?? focusPlayerId));
  const preferredPosition = focusPlayer?.position;
  const following = manualSector === null && !overview && !!journey && focusPlayer?.seasonPlayerId === journey.seasonPlayerId;
  const focusSector = preferredPosition == null ? 0 : sectorAt.get(preferredPosition) ?? 0;
  const sectorIndex = Math.min(sectors.length - 1, manualSector ??
    (following && frame ? sectorAt.get(frame.position) ?? focusSector : focusSector));
  const sector = sectors[sectorIndex];
  const cursor = useRef<number | null>(null);
  const mapRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!journey || finished.current === journey.id) return;
    function settle(result: BoardJourney) {
      finished.current = result.id;
      setLastJourney(result);
      onComplete.current?.(result.id);
    }
    if (reduced || frames.length < 2) {
      settle(journey);
      return;
    }
    const timer = window.setTimeout(() => {
      if (currentFrame === frames.length - 1) settle(journey);
      else setPlayhead({ id: journey.id, index: currentFrame + 1 });
    }, currentFrame === 0 ? 90 : stepMs);
    return () => window.clearTimeout(timer);
  }, [journey, currentFrame, frames.length, reduced, stepMs]);

  useEffect(() => {
    if (cursor.current === null) return;
    mapRef.current?.querySelector<HTMLButtonElement>(`[data-map-stop="${cursor.current}"]`)?.focus();
    cursor.current = null;
  }, [sectorIndex, overview]);

  if (!sector) return null;
  const openSector = (index: number) => {
    setManualSector(index);
    setOverview(false);
  };
  const movingPlayer = playing ? players.find((p) => p.seasonPlayerId === journey.seasonPlayerId) : undefined;
  const visibleMovingStop = frame && sector.stops.find(({ cell }) => cell.position === frame.position);
  const lastPlayer = lastJourney && players.find((p) => p.seasonPlayerId === lastJourney.seasonPlayerId);
  const detail = journey ?? (lastPlayer?.position === lastJourney?.to ? lastJourney : null);
  const traveller = detail && players.find((p) => p.seasonPlayerId === detail.seasonPlayerId);
  const signedDistance = detail?.segments.reduce((sum, segment) => sum + segment.steps, 0) ?? 0;
  const landed = !playing || !!reduced || currentFrame === frames.length - 1;
  const status = detail?.cancelled ? labels.cancelled : detail?.landing === "absorbed" ? labels.absorbed
    : detail?.segments.some((s) => s.kind === "teleport") ? labels.teleport
    : detail?.segments.some((s) => s.kind === "push") ? labels.push
    : detail?.outcome === "relocated" ? labels.relocated
    : detail?.landing === "applied" && detail.cellType ? format(labels.landing, { type: t.core.cellTypes[detail.cellType] }) : "";
  const range = (from: number, to: number) => from === to ? format(labels.cell, { n: from }) : format(labels.range, { from, to });
  const sectorRange = range(sector.stops[0].cell.position, sector.stops[sector.stops.length - 1].cell.position);
  const landmarkName = labels.landscapes[sector.landscape];
  const landmarkLabel = format(t.board.reference.landmarkButton, { name: landmarkName });
  const [landmarkX, landmarkY] = landmarks[sector.landscape];
  const line = sector.stops.map(({ x, y }) => `${x * 10},${y * 5.625}`).join(" ");
  const TopologyIcon = loop ? ArrowPathIcon : FlagIcon;
  function inspect(target: MapReferenceTarget, trigger: HTMLButtonElement) {
    setManualSector(sectorIndex);
    if (!referenceTrigger.current) onReferenceOpenChange?.(true);
    referenceTrigger.current = { button: trigger, notify: onReferenceOpenChange };
    setReference(target);
  }
  function closeReference() {
    setReference(null);
    const trigger = referenceTrigger.current;
    referenceTrigger.current = null;
    trigger?.notify?.(false);
    if (trigger?.button.isConnected) trigger.button.focus({ preventScroll: true });
    else if (reference && "position" in reference) {
      mapRef.current?.querySelector<HTMLButtonElement>(`[data-map-stop="${reference.position}"]`)?.focus({ preventScroll: true });
    }
  }
  function navigateStops(event: KeyboardEvent<HTMLButtonElement>, position: number) {
    const offsets: Record<string, number> = { ArrowLeft: -1, ArrowRight: 1 };
    if (!(event.key in offsets)) return;
    event.preventDefault();
    const ordered = [...sectorAt.keys()];
    const next = ordered.indexOf(position) + offsets[event.key];
    const destination = ordered[loop ? (next + ordered.length) % ordered.length : Math.max(0, Math.min(ordered.length - 1, next))];
    const index = sectorAt.get(destination)!;
    if (index === sectorIndex) {
      setManualSector(index);
      mapRef.current?.querySelector<HTMLButtonElement>(`[data-map-stop="${destination}"]`)?.focus();
    }
    else { cursor.current = destination; openSector(index); }
  }
  return (
    <div ref={mapRef} className={`${styles.map} ${compact ? styles.compact : ""}`} data-adventure-theme={theme}>
      <BiomeNavigation sectors={sectors} activeIndex={sectorIndex} onSelect={openSector}
        player={focusPlayer && { name: focusPlayer.displayName || focusPlayer.username,
          position: following && frame ? frame.position : focusPlayer.position }} />
      <div className={styles.window}>
        <div className={styles.world}>
          <button type="button" id={landmarkId} className={styles.terrain} aria-haspopup="dialog"
            aria-label={landmarkLabel} title={landmarkLabel} style={{ backgroundImage: `url("/adventure/${sector.landscape}.webp")` }}
            onClick={(e) => inspect({
              kind: "landmark", landscape: sector.landscape, from: sector.stops[0].cell.position,
              to: sector.stops[sector.stops.length - 1].cell.position,
            }, e.currentTarget)}>
            <span aria-hidden="true" className={styles.landmarkPin} style={{ left: landmarkX + "%", top: landmarkY + "%" }}>
              <InformationCircleIcon />
            </span>
          </button>
          <svg aria-hidden="true" viewBox="0 0 1000 562.5" className={styles.trail}>
            <polyline points={line} className={styles.underlay} />
            <polyline points={line} className={styles.dashes} />
          </svg>
          {sector.stops.map(({ cell, x, y }) => {
            const occupants = players.filter((p) => p.position === cell.position && p !== (frame ? movingPlayer : undefined));
            const representative = occupants.find((p) => p.seasonPlayerId === focusPlayer?.seasonPlayerId) ?? occupants[0];
            const here = objects.filter((object) => object.cell === cell.position);
            const object = here[0];
            const caption = [format(labels.cell, { n: cell.position }), t.core.cellTypes[cell.cellType], cell.label,
              occupants.length ? format(labels.players, { names: occupants.map((p) => p.displayName || p.username).join(", ") }) : null,
              ...here.map((o) => format(t.board.cell.objectOn, {
                name: o.name[locale] || o.name.ru,
                owner: o.owner ? o.owner.displayName || o.owner.username : t.board.cell.objectByGone,
              }))].filter(Boolean).join(" · ");
            return (
              <div key={cell.position} className={styles.anchor} style={{ left: x + "%", top: y + "%" }}>
                <button type="button" data-map-stop={cell.position} data-type={cell.cellType}
                data-arrival={landed && detail?.to === cell.position ? detail.landing : undefined}
                aria-label={caption} title={caption} onKeyDown={(e) => navigateStops(e, cell.position)}
                onClick={() => { setManualSector(sectorIndex); onSelectCell?.(cell.position); }} className={styles.stop}>
                  <span className={styles.plate}>
                    {cell.cellType !== "normal" && <CellTypeIcon type={cell.cellType} className={styles.sign} />}
                    <span>{cell.position}</span>
                  </span>
                </button>
                {representative && <button type="button" className={styles.playerHit} aria-haspopup="dialog"
                  aria-label={format(t.board.reference.playersButton, { n: cell.position })} title={occupants.map(p => p.displayName || p.username).join(", ")}
                  onClick={(e) => inspect({ kind: "players", position: cell.position }, e.currentTarget)}>
                  <span className={styles.occupant} data-personal={representative.seasonPlayerId === focusPlayer?.seasonPlayerId}>
                    <PlayerMarker player={representative} />
                    {occupants.length > 1 && <span className={styles.count}>+{occupants.length - 1}</span>}
                  </span>
                </button>}
                {object && <button type="button" className={styles.objectHit} aria-haspopup="dialog"
                  aria-label={format(t.board.reference.objectsButton, { n: cell.position })} title={here.map(o => o.name[locale] || o.name.ru).join(", ")}
                  onClick={(e) => inspect({ kind: "objects", position: cell.position }, e.currentTarget)}>
                  <span className={styles.object} data-negative={object.polarity === "negative"}>
                    <IeeIcon kind="item" glyph={object.glyph} entryKey={object.key} art={object.art} className="size-4" />
                    {here.length > 1 && <span className={styles.count}>+{here.length - 1}</span>}
                  </span>
                </button>}
              </div>
            );
          })}
          {visibleMovingStop && movingPlayer && frame && (
            <motion.div key={`${journey?.id}-${sectorIndex}`} aria-hidden="true" className={styles.traveller}
              initial={false} animate={{ x: visibleMovingStop.x + "%", y: visibleMovingStop.y + "%" }}
              transition={{ duration: frame.jump ? 0 : stepMs / 1000, ease: "linear" }}>
              <span className={styles.pawn}><PlayerMarker player={movingPlayer} /></span>
            </motion.div>
          )}
        </div>
        <div className={styles.caption}>
          <span>{format(labels.sector, { n: String(sectorIndex + 1).padStart(2, "0"), total: String(sectors.length).padStart(2, "0") })}</span>
          <h2><label htmlFor={landmarkId}>{landmarkName}<InformationCircleIcon aria-hidden="true" /></label></h2>
        </div>
      </div>
      <div className={styles.controls}>
        <div className={styles.navigation}>
          <button type="button" aria-label={labels.previous} title={labels.previous} disabled={sectorIndex <= 0}
            onClick={() => openSector(sectorIndex - 1)}><ChevronLeftIcon /></button>
          <span className={styles.cellRange}>{sectorRange}</span>
          <button type="button" aria-label={labels.next} title={labels.next} disabled={sectorIndex >= sectors.length - 1}
            onClick={() => openSector(sectorIndex + 1)}><ChevronRightIcon /></button>
        </div>
        <div className={styles.tools}>
          <button type="button" aria-haspopup="dialog" onClick={(e) => inspect({ kind: "guide" }, e.currentTarget)}>
            <BookOpenIcon /><span>{t.board.reference.guide}</span>
          </button>
          {!compact && players.length > 0 && <Select className={styles.follow} aria-label={labels.follow}
            value={focusPlayer?.seasonPlayerId ?? ""} onChange={(e) => {
              setWatchId(e.target.value); setManualSector(null); setOverview(false);
            }}>
            <option value="">{labels.follow}</option>
            {players.map((p) => <option value={p.seasonPlayerId} key={p.seasonPlayerId}>{p.displayName || p.username}</option>)}
          </Select>}
          {focusPlayerId && <button type="button" title={labels.locate} aria-label={labels.locate}
            onClick={() => { setWatchId(focusPlayerId); setManualSector(null); setOverview(false); }}>
            <ViewfinderCircleIcon /></button>}
          {sectors.length > 1 && <button type="button" aria-expanded={overview} onClick={() => setOverview(!overview)}>
            <MapIcon /><span>{labels.route}</span></button>}
        </div>
      </div>
      {overview && <div className={styles.overview} aria-label={labels.route}>
        <div className={styles.course}><TopologyIcon />{loop ? labels.loop : labels.linear}</div>
        <div className={styles.sectors}>{sectors.map((part, i) => {
          const count = players.filter((p) => sectorAt.get(p.position) === i).length;
          const cellsLabel = range(part.stops[0].cell.position, part.stops[part.stops.length - 1].cell.position);
          return <button type="button" key={i} aria-current={i === sectorIndex ? "location" : undefined}
            aria-label={[format(labels.showSector, { n: i + 1 }), labels.landscapes[part.landscape], cellsLabel, format(labels.occupants, { n: count })].join(" · ")}
            onClick={() => { cursor.current = part.stops[0].cell.position; openSector(i); }} title={format(labels.showSector, { n: i + 1 })}>
            <span className={styles.index}>{String(i + 1).padStart(2, "0")}</span>
            <span><strong>{labels.landscapes[part.landscape]}</strong><small>{cellsLabel}</small></span>
            {count > 0 && <span className={styles.headcount} aria-label={format(labels.occupants, { n: count })}><UserGroupIcon />{count}</span>}
          </button>;
        })}</div>
      </div>}
      <MapReferenceDialog target={reference} onClose={closeReference} cells={cells} players={players}
        objects={objects} loop={loop} rulesHref={rulesHref} />
      {detail && traveller && <div className={styles.result}>
        {detail.landing === "absorbed" ? <ShieldCheckIcon /> : detail.segments.some((s) => s.kind !== "walk") ? <ArrowsRightLeftIcon /> : <MapPinIcon />}
        <p role="status">{format(labels.journey, { name: traveller.displayName || traveller.username, from: detail.from, to: detail.to })}
          {signedDistance !== 0 && <> · {format(labels.walk, { n: signedDistance > 0 ? `+${signedDistance}` : signedDistance })}</>}
          {landed && status && <strong> · {status}</strong>}</p>
        {playing && <button type="button" aria-label={labels.skip} title={labels.skip} onClick={() => {
          finished.current = journey.id; setLastJourney(journey); onComplete.current?.(journey.id);
        }}><ArrowRightIcon /></button>}
      </div>}
    </div>
  );
}

function PlayerMarker({ player }: { player: AdventurePlayer }) {
  return player.avatarUrl
    // User avatars may be stored on an external asset host.
    // eslint-disable-next-line @next/next/no-img-element
    ? <img src={player.avatarUrl} alt="" className={styles.portrait} />
    : <><UserIcon aria-hidden="true" /><b>{(player.displayName || player.username).slice(0, 2)}</b></>;
}
