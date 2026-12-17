import { describe, expect, it } from "vitest";
import { diceTotals, layoutField } from "./layout";

const cells = Array.from({ length: 40 }, (_, position) => ({ position, cellType: "normal" as const }));

describe("continuous board geometry", () => {
  it.each([288, 1024])("keeps every stop inside a %d px field and joins rows at the same edge", (width) => {
    const sizes = (["overview", "standard", "large"] as const).map((scale) => {
      const { stations, height } = layoutField([...cells].reverse(), width, scale, "expedition");
      expect(stations.map((station) => station.cell)).toEqual(cells);
      for (const [i, stop] of stations.entries()) {
        expect(stop.x).toBeGreaterThanOrEqual(22);
        expect(stop.x).toBeLessThanOrEqual(width - 22);
        expect(stop.y).toBeGreaterThanOrEqual(22);
        expect(stop.y).toBeLessThanOrEqual(height - 22);
        const previous = stations[i - 1];
        if (!previous) continue;
        if (previous.row === stop.row) {
          expect(Math.abs(stop.x - previous.x)).toBeGreaterThanOrEqual(44);
        } else {
          expect(stop.x).toBe(previous.x);
          expect(stop.y).toBeGreaterThan(previous.y);
        }
      }
      return height;
    });
    expect(sizes[0]).toBeLessThan(sizes[1]);
    expect(sizes[1]).toBeLessThan(sizes[2]);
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
