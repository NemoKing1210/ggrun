import { describe, expect, it } from "vitest";
import { BoardConfigSchema } from "../config/board";
import { ROUTE_TEMPLATES, routeFromTemplate, routeSections } from "./route";

describe("season routes", () => {
  it("keeps historical cell groupings intact when no template was configured", () => {
    expect(routeSections(12)).toEqual([{ slot: 0, start: 0, end: 6 }, { slot: 1, start: 6, end: 12 }]);
    expect(BoardConfigSchema.parse({})).not.toHaveProperty("route");
  });

  it("allocates every stop once, in order, across the allowed board sizes", () => {
    for (const template of ROUTE_TEMPLATES) {
      const route = routeFromTemplate(template);
      expect(BoardConfigSchema.parse({ route }).route).toEqual(route);
      for (let size = 0; size <= 200; size++) {
        const sections = routeSections(size, route);
        const slots = [...new Set(sections.map((section) => section.slot))];
        expect(slots).toEqual(route.biomes.slice(0, size).map((biome) => biome.slot));
        let consumed = 0;
        for (const { start, end } of sections) {
          if (start !== consumed || end <= start || end - start > route.stopsPerSector) {
            throw new Error(`Invalid ${template} section [${start}, ${end}) after ${consumed} stops on a ${size}-cell board`);
          }
          consumed = end;
        }
        expect(consumed).toBe(size);
      }
    }
  });

  it("honours custom order and allocates longer stretches to larger weights", () => {
    const route = routeFromTemplate("trail");
    route.biomes = [{ slot: 3, weight: 3 }, { slot: 2, weight: 1 }];
    expect(routeSections(14, route)).toEqual([
      { slot: 3, start: 0, end: 5 }, { slot: 3, start: 5, end: 10 }, { slot: 2, start: 10, end: 14 },
    ]);
    expect(routeSections(1, route)).toEqual([{ slot: 3, start: 0, end: 1 }]);
    routeFromTemplate("highlands").biomes[0].weight = 5;
    expect(routeFromTemplate("highlands").biomes[0].weight).toBe(1);
  });

  it.each([
    { template: "unknown" }, { stopsPerSector: 2 }, { stopsPerSector: 7 }, { stopsPerSector: 4.5 },
    { biomes: [] }, { biomes: [{ slot: 4, weight: 1 }] }, { biomes: [{ slot: 0, weight: 0 }] },
    { biomes: [{ slot: 2, weight: 9 }] }, { biomes: [{ slot: 0, weight: 1 }, { slot: 0, weight: 2 }] },
  ])("rejects invalid route settings %j", (override) => {
    expect(BoardConfigSchema.safeParse({ route: { ...routeFromTemplate("trail"), ...override } }).success).toBe(false);
  });
});
