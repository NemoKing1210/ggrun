import { describe, expect, it } from "vitest";
import { routeFromTemplate } from "@/lib/engine/board/route";
import { diceTotals, layoutField } from "./layout";

const cells = Array.from({ length: 40 }, (_, position) => ({ position, cellType: "normal" as const }));

describe("continuous board geometry", () => {
  it.each([[1920, 880], [1197, 810], [1366, 565], [390, 590], [844, 240]])(
    "fits the whole expedition in %d × %d and keeps every biome reachable at close zoom", (width, height) => {
      const course = Array.from({ length: 120 }, (_, position) => ({ position, cellType: "normal" as const }));
      const field = layoutField(course, width, "overview", "expedition", routeFromTemplate("trail"), true, height);
      expect([field.worldWidth, field.height]).toEqual([width, height]);
      expect(field.stations).toHaveLength(course.length);
      const tile = field.tile!;
      expect(tile).toBeGreaterThanOrEqual(13);
      for (const [i, a] of field.stations.entries()) {
        expect(Math.min(a.x, a.y, width - a.x, height - a.y)).toBeGreaterThanOrEqual(tile / 2);
        expect(field.stations.slice(i + 1).some(b =>
          Math.abs(a.x - b.x) < tile && Math.abs(a.y - b.y) < tile)).toBe(false);
      }
      const detail = layoutField(course, width, "standard", "expedition", routeFromTemplate("trail"), true, height);
      for (const panel of detail.terrain) {
        expect([panel.width, panel.height]).toEqual([width, height]);
        const inside = detail.stations.filter(({ x, y }) => x > panel.x && x < panel.x + width && y > panel.y && y < panel.y + height);
        expect(inside.map(s => s.cell.position)).toEqual(Array.from({ length: 30 }, (_, i) => i + panel.from));
      }
    },
  );

  it.each([5, 24, 40, 60, 200])("fits custom %d-stop routes without dropping any cells", (size) => {
    const course = Array.from({ length: size }, (_, position) => ({ position, cellType: "normal" as const }));
    const field = layoutField(course, 1100, "overview", "expedition", routeFromTemplate("trail"), size >= 60, 540);
    expect([field.worldWidth, field.height]).toEqual([1100, 540]);
    expect(field.stations.map(s => s.cell.position)).toEqual(course.map(c => c.position));
    expect(field.stations.every(s => s.x > 0 && s.y > 0 && s.x < 1100 && s.y < 540)).toBe(true);
  });

  it.each([5, 24, 40, 60, 120, 200])("keeps all %d stops inside the world at every zoom", (size) => {
    const course = Array.from({ length: size }, (_, position) => ({ position, cellType: "normal" as const }));
    for (const width of [288, 1024]) {
      for (const scale of ["overview", "standard", "large"] as const) {
        const { stations, height, worldWidth } = layoutField([...course].reverse(), width, scale, "expedition",
          routeFromTemplate("trail"), size >= 60);
        expect(stations.map(station => station.cell)).toEqual(course);
        expect(worldWidth).toBeGreaterThanOrEqual(width);
        expect(stations.every(stop => Math.min(stop.x, worldWidth - stop.x, stop.y, height - stop.y) >= 22)).toBe(true);
        const separation = Math.min(...stations.flatMap((stop, i) => stations.slice(0, i).map(other =>
          Math.hypot(stop.x - other.x, stop.y - other.y))));
        expect(separation).toBeGreaterThanOrEqual(scale === "overview" ? 44 : 68);
      }
    }
  });

  it("draws two independent lanes per junction, with the finish in the fourth biome", () => {
    const course = Array.from({ length: 120 }, (_, position) => ({ position, cellType: "normal" as const }));
    const { terrain, roads, forks, stations } = layoutField(course, 1100, "standard", "expedition",
      routeFromTemplate("trail"), true);
    expect(terrain.map(panel => panel.from)).toEqual([0, 30, 60, 90]);
    expect(forks).toHaveLength(8);
    expect(roads).toHaveLength(127);
    for (const { a, b } of roads) {
      expect(a.x === b.x || a.y === b.y).toBe(true);
      const crosses = stations.some(stop => stop !== a && stop !== b &&
        stop.x >= Math.min(a.x, b.x) && stop.x <= Math.max(a.x, b.x) &&
        stop.y >= Math.min(a.y, b.y) && stop.y <= Math.max(a.y, b.y));
      expect(crosses).toBe(false);
    }
    const exits = (from: number) => roads.filter(road => road.a.cell.position === from).map(road => road.b.cell.position);
    expect(exits(2)).toEqual([3, 7]);
    expect(exits(6)).toEqual([9]);
    expect(exits(8)).toEqual([9]);
    expect(exits(119)).toEqual([]);
    expect(stations[119].landscape).toBe("waterfront");
  });

  it("keeps host-defined biome ranges intact across row breaks and zoom changes", () => {
    for (const scale of ["overview", "large"] as const) {
      const { regions, byPosition } = layoutField(cells, 392, scale, "expedition", {
        template: "waterways", stopsPerSector: 4, biomes: [{ slot: 2, weight: 1 }, { slot: 0, weight: 1 }],
      });
      expect(regions).toEqual([
        { landscape: "wetlands", from: 0, to: 19 },
        { landscape: "pine-pass", from: 20, to: 39 },
      ]);
      expect(byPosition.get(19)?.landscape).toBe("wetlands");
      expect(byPosition.get(20)?.landscape).toBe("pine-pass");
    }
  });

  it("keeps gaps in possible dice totals visible", () => {
    expect(diceTotals([1, 2, 3, 5, 7, 8])).toBe("1–3, 5, 7–8");
    expect(diceTotals([0])).toBe("0");
  });
});
