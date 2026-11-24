import { SeasonConfigSchema } from "./index";
import { splitPoolFilters } from "../pool/primary";
import type { BoardTheme } from "../types/board";

/** The season's mandatory categories also describe an exclusive fantasy pool. */
export function resolveBoardTheme(config: unknown): BoardTheme {
  const parsed = SeasonConfigSchema.safeParse(config);
  if (!parsed.success) return "expedition";
  const { board, gamePool } = parsed.data;
  if (board.visualTheme !== "auto") return board.visualTheme;
  const { primary, hardGenres, hardTags } = splitPoolFilters(gamePool.filters);
  // A stop can replace the global genre list when per-cell genres are enabled.
  const mandatoryGroups = board.perCellGenre ? [primary, hardTags] : [primary, hardGenres, hardTags];
  const fantasyOnly = mandatoryGroups.some(
    (group) => group.length > 0 && group.every((value) => value === "fantasy"),
  );
  return fantasyOnly ? "fantasy" : "expedition";
}
