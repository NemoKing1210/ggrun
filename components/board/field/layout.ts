import type { BoardRoute, BoardTheme } from "@/lib/engine/types";
import { routeSections } from "@/lib/engine/board/route";
import { courseForks, type Fork } from "@/lib/engine/board/forks";
import { landscapes, type Landscape } from "../adventure/layout";
import type { InspectableCell } from "../cell-guide";

export type Point = { x: number; y: number };
export type Station = Point & { cell: InspectableCell; landscape: Landscape };
export type Region = { landscape: Landscape; from: number; to: number };
export type Scale = "overview" | "standard" | "large";
type Panel = Point & { width: number; height: number; landscape: Landscape; from: number };
type Road = { a: Station; b: Station; fork?: Fork; short: boolean };

// The long course uses six horizontal lanes. Both roads leave a split at
// right angles and meet at the same stop. Leave clearings for landmarks.
const crossing = [
  [64, 180], [162, 180], [260, 180], [260, 64], [370, 64], [480, 64], [590, 64],
  [370, 180], [480, 180], [590, 180], [705, 180], [820, 180], [936, 180], [936, 296], [936, 412],
  [820, 412], [705, 412], [590, 412], [460, 412], [330, 412], [197, 412], [64, 412],
  [590, 528], [330, 528], [64, 528], [64, 646], [282, 646], [500, 646], [718, 646], [936, 646],
];
const switchback = [
  [64, 64], [178, 64], [292, 64], [292, 180], [410, 180], [528, 180], [646, 180],
  [410, 64], [528, 64], [646, 64], [790, 64], [936, 64], [936, 180], [936, 296], [803, 296],
  [670, 296], [537, 296], [404, 296], [290, 296], [177, 296], [64, 296], [64, 412],
  [404, 412], [404, 528], [64, 528], [64, 646], [282, 646], [500, 646], [718, 646], [936, 646],
];
const ridge = [
  [66, 131], [147, 195], [230, 215], [320, 130], [426, 91], [531, 117], [613, 181],
  [324, 302], [487, 318], [640, 288], [733, 233], [779, 132], [903, 103], [944, 216], [909, 337],
];
const winding = [
  [102, 180], [249, 246], [373, 147], [540, 147], [656, 276],
  [547, 426], [328, 437], [465, 606], [708, 563], [902, 601],
];
const trail = [[103, 152], [335, 152], [335, 362], [617, 362], [617, 558], [897, 558]];

export function layoutField(cells: readonly InspectableCell[], width: number, scale: Scale, theme: BoardTheme,
  route?: BoardRoute, crossroads = false, viewportHeight?: number) {
  const ordered = [...cells].sort((a, b) => a.position - b.position);
  const forks = courseForks({ size: ordered.length, loop: false, crossroads });
  const regions: Region[] = [];
  const biomes: Landscape[] = [];
  for (const { slot, start, end } of routeSections(ordered.length, route)) {
    const landscape = landscapes[theme][slot];
    const last = regions.at(-1);
    if (last?.landscape === landscape) last.to = ordered[end - 1].position;
    else regions.push({ landscape, from: ordered[start].position, to: ordered[end - 1].position });
    for (let i = start; i < end; i++) biomes.push(landscape);
  }
  const compact = scale === "overview";
  const large = scale === "large";
  const stations: Station[] = [];
  const terrain: Panel[] = [];
  const four = regions.length === 4 && (forks.length
    ? regions.every(r => r.to - r.from === 29)
    : regions.every(r => r.to - r.from < 10));
  // The public map owns a bounded viewport. HQ embeds the same route in a flowing page.
  // Lay out the roads in actual CSS pixels so numbers and artwork stay sharp at every zoom.
  const portrait = !!viewportHeight && four && viewportHeight > width;
  // One step in from the overview shows exactly one quadrant of a four-biome world.
  const factor = compact ? 1 : large ? 3 : 2;
  const frame = viewportHeight ? {
    width: Math.round((portrait ? viewportHeight : width) * factor),
    height: Math.round((portrait ? width : viewportHeight) * factor),
  } : null;
  let worldWidth: number;
  let height: number;
  function place(i: number, x: number, y: number) {
    stations.push({ cell: ordered[i], landscape: biomes[i], x: Math.round(x), y: Math.round(y) });
  }
  if (four) {
    const dense = forks.length > 0;
    const min = dense ? (large ? 2540 : compact ? 1024 : 1700) : (large ? 1520 : compact ? 740 : 1000);
    worldWidth = frame?.width ?? Math.max(width, min);
    const w = worldWidth / 2;
    const h = frame ? frame.height / 2 : w * (dense ? compact && width < 690 ? .68 : .57 : compact ? .47 : .56);
    height = Math.round(2 * h);
    let offset = 0;
    regions.forEach(({ from, to, landscape }, r) => {
      const left = r === 0 || r === 3;
      const x = left ? 0 : w;
      const y = r < 2 ? 0 : h;
      terrain.push({ from, landscape, x, y, width: w, height: h });
      const points = dense ? (r % 2 ? switchback : crossing) : to - from < 6 ? trail : winding;
      for (let j = 0; j <= to - from; j++) {
        const [u, v] = points[Math.round((points.length - 1) * j / Math.max(1, to - from))];
        place(offset++, x + w * (r < 2 ? u : 1000 - u) / 1000,
          y + h * (left ? 710 - v : v) / 710);
      }
    });
  } else {
    // Uneven custom boards grow southwards. Keep a junction and both of
    // its lanes on one ridge even when a host changes a chapter boundary.
    const pitch = compact ? 59 : large ? 155 : 104;
    const columns = frame ? Math.ceil(Math.sqrt(ordered.length * frame.width / frame.height)) : Math.min(10, Math.floor(width / pitch));
    const count = forks.length ? 15 : Math.max(2, columns);
    worldWidth = frame?.width ?? Math.max(width, pitch * (forks.length ? 10 : 2));
    const rows = Math.ceil(ordered.length / count);
    const inset = frame ? Math.min(36, frame.height * .06) : 40;
    const gap = frame ? (frame.height - 2 * inset) / Math.max(1, rows) : pitch * (forks.length ? 4.25 : 1.55);
    height = frame?.height ?? Math.ceil(rows * gap + 70);
    ordered.forEach((_, i) => {
      const col = i % count;
      const row = Math.floor(i / count);
      const [x, y] = forks.length ? ridge[col] : [
        1000 * (col + .5) / count, 210 + 86 * Math.sin(row * 2.7 + col * 1.05),
      ];
      place(i, worldWidth * (row % 2 ? 1000 - x : x) / 1000, inset + gap * (row + y / 430));
    });
    let edge = 0;
    for (const region of regions) {
      const last = ordered.findLastIndex(c => c.position === region.to);
      const end = last === ordered.length - 1 ? height : Math.round(inset + (last + 1) * gap / count);
      terrain.push({ x: 0, y: edge, width: worldWidth, height: end - edge, landscape: region.landscape, from: region.from });
      edge = end;
    }
  }
  if (portrait) {
    [worldWidth, height] = [height, worldWidth];
    for (const stop of stations) [stop.x, stop.y] = [stop.y, stop.x];
    for (const panel of terrain) {
      [panel.x, panel.y] = [panel.y, panel.x];
      [panel.width, panel.height] = [panel.height, panel.width];
    }
  }
  const byPosition = new Map(stations.map((stop) => [stop.cell.position, stop]));
  const roads: Road[] = [];
  for (const [i, a] of stations.entries()) {
    const n = a.cell.position;
    const fork = forks.find(f => n >= f.start && n < f.end);
    const next = fork && n === fork.mainEnd ? byPosition.get(fork.end) : stations[i + 1];
    if (next) roads.push({ a, b: next, fork, short: !!fork && n > fork.mainEnd });
    if (fork && n === fork.start) {
      const branch = byPosition.get(fork.mainEnd + 1);
      if (branch) roads.push({ a, b: branch, short: true, fork });
    }
  }
  const tile = frame ? markerSize(stations, worldWidth, height, large ? 54 : compact ? 44 : 48) : undefined;
  return { stations, regions, height, worldWidth, byPosition, terrain, roads, forks, four, portrait, tile };
}

/** Leave a visible road between adjacent markers and room for the two end caps. */
function markerSize(stations: Station[], width: number, height: number, limit: number) {
  let room = limit;
  for (const [i, a] of stations.entries()) {
    room = Math.min(room, 1.45 * Math.min(a.x, width - a.x, a.y, height - a.y));
    for (let j = i + 1; j < stations.length; j++) {
      const b = stations[j];
      const gap = Math.max(Math.abs(a.x - b.x), Math.abs(a.y - b.y));
      room = Math.min(room, gap * .73);
    }
  }
  return Math.max(10, Math.floor(room));
}

export function linkShape(a: Station, b: Station) {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const x = (a.x + b.x) / 2;
  const y = (a.y + b.y) / 2;
  return {
    d: `M${a.x} ${a.y} L${b.x} ${b.y}`,
    direction: `translate(${x} ${y}) rotate(${Math.atan2(dy, dx) * 180 / Math.PI})`,
    length: Math.hypot(dx, dy),
  };
}

/** Give vertical arrows a spatial meaning even when two roads run side by side. */
export function verticalNeighbor(stations: readonly Station[], stop: Station, direction: number) {
  let nearest: Station | undefined;
  let distance = Infinity;
  for (const other of stations) {
    const dy = (other.y - stop.y) * direction;
    if (dy < 12) continue;
    const score = Math.hypot((other.x - stop.x) * 1.8, dy);
    if (score < distance) { distance = score; nearest = other; }
  }
  return nearest;
}

/** Keep loop and portal connections distinct from adjacent stops. */
export function shortcut(a: Station, b: Station, width: number, bypass?: { height: number; scale: Scale }) {
  if (bypass && Math.abs(a.x - b.x) > Math.abs(a.y - b.y)) {
    const middle = (a.y + b.y) / 2;
    const shift = bypass.scale === "overview" ? 114 : 164;
    const y = middle < bypass.height / 2 ? Math.min(bypass.height, middle + shift) : Math.max(0, middle - shift);
    return `M${a.x} ${a.y} Q${(a.x + b.x) / 2} ${y} ${b.x} ${b.y}`;
  }
  if (Math.abs(a.y - b.y) < 60) {
    return `M${a.x} ${a.y} Q${(a.x + b.x) / 2} ${Math.max(0, a.y - 88)} ${b.x} ${b.y}`;
  }
  const x = Math.min(width - 10, Math.max(10, (a.x + b.x) / 2 + (a.x > width / 2 ? 85 : -85)));
  return `M${a.x} ${a.y} Q${x} ${(a.y + b.y) / 2} ${b.x} ${b.y}`;
}

/** Inline consecutive rolls as ranges while keeping gaps from portals visible. */
export function diceTotals(values: readonly number[]) {
  const parts: string[] = [];
  for (let i = 0; i < values.length; i++) {
    const first = values[i];
    while (i + 1 < values.length && values[i + 1] === values[i] + 1) i++;
    parts.push(values[i] === first ? String(first) : `${first}–${values[i]}`);
  }
  return parts.join(", ");
}
