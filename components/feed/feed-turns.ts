import type { SerializedFeedRow } from "./feed-wire";

export function payloadOf(entry: SerializedFeedRow): Record<string, unknown> {
  if (entry.payload && typeof entry.payload === "object")
    return entry.payload as Record<string, unknown>;
  return {};
}

export function concernsPlayer(entry: SerializedFeedRow, playerId: string): boolean {
  if (entry.seasonPlayerId === playerId) return true;
  const payload = payloadOf(entry);
  return (entry.eventType === "item_used" && payload.targetSeasonPlayerId === playerId)
    || (entry.eventType === "item_moved" && payload.fromSeasonPlayerId === playerId);
}

interface FeedCard {
  entry: SerializedFeedRow;
  move?: SerializedFeedRow;
}

function isPair(result: SerializedFeedRow, move: SerializedFeedRow): boolean {
  const { dice } = payloadOf(result);
  const { dice: rolled, from, to } = payloadOf(move);
  return move.eventType === "moved"
    && (result.eventType === "game_passed" || result.eventType === "game_dropped")
    && result.username === move.username
    && Number.isInteger(from) && Number.isInteger(to)
    && Array.isArray(dice) && Array.isArray(rolled) && dice.length > 0 && dice.length === rolled.length
    && dice.every((face, i) => Number.isInteger(face) && face > 0 && face === rolled[i]);
}

/**
 * A resolved turn writes the result and move together, with Postgres's transaction timestamp.
 * Either row can come first. Never correlate by proximity, missing identities or an ambiguous batch.
 * Group only the visible rows so each category still works on its own.
 */
export function groupTurns(rows: readonly SerializedFeedRow[]): FeedCard[] {
  const batches = new Map<string, SerializedFeedRow[]>();
  for (const row of rows) {
    if (!row.seasonPlayerId || !row.seasonId || !Number.isFinite(Date.parse(row.createdAt))) continue;
    if (row.eventType !== "game_passed" && row.eventType !== "game_dropped" && row.eventType !== "moved") continue;
    const key = JSON.stringify([row.seasonId, row.seasonPlayerId, row.createdAt]);
    const batch = batches.get(key);
    if (batch) batch.push(row);
    else batches.set(key, [row]);
  }
  const pairs = new Map<SerializedFeedRow, FeedCard>();
  const paired = new Set<SerializedFeedRow>();
  for (const batch of batches.values()) {
    if (batch.length !== 2) continue;
    const [a, b] = batch;
    const [entry, move] = a.eventType === "moved" ? [b, a] : [a, b];
    if (!isPair(entry, move)) continue;
    pairs.set(a, { entry, move });
    paired.add(b);
  }
  return rows.filter((entry) => !paired.has(entry)).map((entry) => pairs.get(entry) ?? { entry });
}
