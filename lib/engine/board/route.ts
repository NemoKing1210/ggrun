import type { BiomeSlot, BoardRoute, RouteTemplate } from "../types/board";

export const ROUTE_TEMPLATES = ["trail", "highlands", "waterways"] as const;
export const BIOME_SLOTS = [0, 1, 2, 3] as const;

const presets = {
  trail: { stopsPerSector: 6, biomes: [{ slot: 0, weight: 1 }, { slot: 1, weight: 1 }, { slot: 2, weight: 1 }, { slot: 3, weight: 1 }] },
  highlands: { stopsPerSector: 4, biomes: [{ slot: 0, weight: 1 }, { slot: 1, weight: 4 }, { slot: 3, weight: 2 }] },
  waterways: { stopsPerSector: 5, biomes: [{ slot: 2, weight: 4 }, { slot: 0, weight: 1 }, { slot: 3, weight: 3 }] },
} satisfies Record<RouteTemplate, Omit<BoardRoute, "template">>;

export function routeFromTemplate(template: RouteTemplate): BoardRoute {
  const preset = presets[template];
  return { template, stopsPerSector: preset.stopsPerSector, biomes: preset.biomes.map((biome) => ({ ...biome })) };
}

/** start/end are ordered cell offsets, with an exclusive end. */
export function routeSections(size: number, route?: BoardRoute) {
  const sections: { slot: BiomeSlot; start: number; end: number }[] = [];
  if (size === 0) return sections;
  if (!route) {
    const count = Math.ceil(size / 6);
    for (let i = 0; i < count; i++) {
      sections.push({
        slot: BIOME_SLOTS[Math.floor(i * Math.min(count, BIOME_SLOTS.length) / count)],
        start: Math.floor(i * size / count), end: Math.floor((i + 1) * size / count),
      });
    }
    return sections;
  }

  // Reserve a real stop for each biome, then apportion the rest by largest remainder.
  const biomes = route.biomes.slice(0, size);
  const totalWeight = biomes.reduce((sum, biome) => sum + biome.weight, 0);
  const remaining = size - biomes.length;
  const shares = biomes.map(({ slot, weight }) => ({
    slot, length: 1 + Math.floor(remaining * weight / totalWeight), remainder: (remaining * weight) % totalWeight,
  }));
  const unassigned = size - shares.reduce((sum, share) => sum + share.length, 0);
  for (const share of [...shares].sort((a, b) => b.remainder - a.remainder).slice(0, unassigned)) share.length++;

  let offset = 0;
  for (const { slot, length } of shares) {
    const count = Math.ceil(length / route.stopsPerSector);
    for (let i = 0; i < count; i++) {
      sections.push({ slot, start: offset + Math.floor(i * length / count), end: offset + Math.floor((i + 1) * length / count) });
    }
    offset += length;
  }
  return sections;
}
