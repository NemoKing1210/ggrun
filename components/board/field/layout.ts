import type { BoardRoute, BoardTheme } from "@/lib/engine/types";
import { routeSections } from "@/lib/engine/board/route";
import { landscapes, type Landscape } from "../adventure/layout";
import type { InspectableCell } from "../cell-guide";

export type Point = { x: number; y: number };
export type Station = Point & { cell: InspectableCell; landscape: Landscape; row: number; column: number };
export type Region = { landscape: Landscape; from: number; to: number };
export type Scale = "overview" | "standard" | "large";

/** Lay out one continuous course. Every second row runs back towards the first column. */
export function layoutField(cells: readonly InspectableCell[], width: number, scale: Scale, theme: BoardTheme, route?: BoardRoute) {
  const ordered = [...cells].sort((a, b) => a.position - b.position);
  const sections = routeSections(ordered.length, route);
  const regions: Region[] = [];
  const biomes: Landscape[] = [];
  for (const { slot, start, end } of sections) {
    const landscape = landscapes[theme][slot];
    const last = regions.at(-1);
    if (last?.landscape === landscape) last.to = ordered[end - 1].position;
    else regions.push({ landscape, from: ordered[start].position, to: ordered[end - 1].position });
    for (let i = start; i < end; i++) biomes.push(landscape);
  }
  const compact = scale === "overview";
  const pitch = compact ? 48 : scale === "large" ? 132 : width < 600 ? 66 : 91;
  const capacity = Math.max(2, Math.floor(width / pitch));
  const ideal = Math.max(2, Math.ceil(Math.sqrt(ordered.length * (compact ? 2 : 1.6))));
  const columns = Math.min(capacity, ideal, Math.max(1, ordered.length));
  const rows = Math.ceil(ordered.length / columns);
  const step = Math.min(width / columns, compact ? 97 : scale === "large" ? 172 : 145);
  const rowHeight = compact ? 72 : scale === "large" ? 145 : width < 600 ? 99 : 104;
  const height = rows * rowHeight + 20;
  const stations: Station[] = ordered.map((cell, i) => {
    const row = Math.floor(i / columns);
    const column = row % 2 ? columns - 1 - i % columns : i % columns;
    const wave = Math.sin(column * 1.6 + row * .7) * (compact ? 0 : width < 600 ? 3 : 9);
    return {
      cell, landscape: biomes[i], row, column,
      x: width / 2 + (column - (columns - 1) / 2) * step,
      y: Math.round(rowHeight * (row + .5) + 22 + wave),
    };
  });
  return { stations, regions, height, columns, byPosition: new Map(stations.map((stop) => [stop.cell.position, stop])) };
}

export function linkPath(a: Station, b: Station, width: number) {
  const bend = a.row === b.row ? 0 : (a.column === 0 ? -1 : 1) * Math.min(42, a.x * .8, (width - a.x) * .8);
  return bend
    ? `M${a.x} ${a.y} C${a.x + bend} ${a.y},${b.x + bend} ${b.y},${b.x} ${b.y}`
    : `M${a.x} ${a.y} L${b.x} ${b.y}`;
}

/** Keep loop and portal connections distinct from adjacent stops. */
export function shortcut(a: Station, b: Station, width: number) {
  if (a.row === b.row) {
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
