import type { SeasonConfig } from "../types/season";

export function tacticalStopsEnabled(config: SeasonConfig): boolean {
  return config.iee.enabled && config.iee.tacticalStops && !config.board.loop && config.board.size >= 3;
}

export function canStopAt(target: number | null | undefined, position: number, finish: number): target is number {
  return typeof target === "number" && Number.isSafeInteger(target) && target > position && target < finish;
}
