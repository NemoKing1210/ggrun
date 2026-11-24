import type { BoardJourney } from "@/lib/engine/types";
import { publish } from "./bus";
import { seasonRoom } from "./protocol";

/** The public movement row records a direct transfer, including each side of a swap. */
export function announceRelocation(row: {
  id?: string;
  seasonId: string;
  seasonPlayerId?: string | null;
  eventType: string;
  payload?: Record<string, unknown>;
}): void {
  if (row.eventType !== "moved_out_of_turn" || !row.id || !row.seasonPlayerId) return;
  const { from, to } = row.payload ?? {};
  if (typeof from !== "number" || typeof to !== "number") return;
  const journey: BoardJourney = {
    id: row.id,
    seasonId: row.seasonId,
    seasonPlayerId: row.seasonPlayerId,
    outcome: "relocated",
    from,
    to,
    dice: [],
    segments: [{ kind: "relocate", from, to, steps: 0 }],
    cellType: null,
    landing: "none",
    cancelled: false,
  };
  publish(seasonRoom(row.seasonId), "board:journey", journey);
}
