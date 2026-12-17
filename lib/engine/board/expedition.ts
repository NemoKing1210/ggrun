import type { SeasonConfig } from "../types/season";

export const EXPEDITION_KINDS = ["bridge", "observatory"] as const;
export type ExpeditionKind = typeof EXPEDITION_KINDS[number];
export type ExpeditionLocation = { kind: ExpeditionKind; position: number; key: string; target: number };

/** Place both landmarks inside the course, independent of the illustrated route and its checkpoints. */
export function expeditionPositions(board: Pick<SeasonConfig["board"], "size" | "loop">) {
  if (board.loop || board.size < 8) return undefined;
  const distance = board.size - 1;
  return { bridge: Math.floor(distance / 3), observatory: Math.floor(2 * distance / 3) };
}

export function expeditionKeys({ iee }: SeasonConfig): string[] {
  return EXPEDITION_KINDS.flatMap((kind) => iee.expedition?.[kind] ?? []);
}

export function expeditionConflict(config: SeasonConfig): boolean {
  const keys = expeditionKeys(config);
  return keys.length !== new Set(keys).size || keys.some((key) => config.iee.events.includes(key));
}

export function expeditionLocations(config: SeasonConfig): ExpeditionLocation[] {
  const { enabled, expedition } = config.iee;
  const positions = expeditionPositions(config.board);
  if (!enabled || !expedition || !positions || expeditionConflict(config)) return [];
  return EXPEDITION_KINDS.flatMap((kind) => {
    const key = expedition[kind];
    return key ? [{ kind, key, position: positions[kind], target: expedition.target }] : [];
  });
}

/** Keep the rules stable through pause, resume and edits to unrelated settings. */
export function expeditionChanged(before: SeasonConfig, after: SeasonConfig): boolean {
  const a = before.iee.expedition;
  const b = after.iee.expedition;
  if (EXPEDITION_KINDS.some((kind) => a?.[kind] !== b?.[kind])) return true;
  if (!a || !b || !expeditionKeys(before).length) return false;
  const from = expeditionPositions(before.board);
  const to = expeditionPositions(after.board);
  return a.target !== b.target || EXPEDITION_KINDS.some((kind) => a[kind] && from?.[kind] !== to?.[kind]);
}
