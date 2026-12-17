import { z } from "zod";
import { SeasonConfigSchema, type EntryView } from "@/lib/engine";
import { getCurrentUser } from "@/lib/infrastructure/auth/session";
import { getSeasonPlayerForUser } from "@/lib/modules/season/repository/players";
import { getActiveSeason } from "@/lib/modules/season/repository/seasons";
import { canInspectPeer } from "../peer-access";
import { getSeasonRegistry } from "../registry";
import { getInventoryPeer, listActiveInstances } from "../repository/instances";

export type PeerInventory = {
  items: { view: EntryView; chargesLeft: number | null }[];
  statuses: { view: EntryView; remaining: number | null }[];
  itemsHidden: boolean;
};

/** Inspecting a participant never confers targeting or item-use permissions. */
export async function getPeerInventory(targetSeasonPlayerId: string): Promise<PeerInventory | null> {
  if (!z.uuid().safeParse(targetSeasonPlayerId).success) return null;
  const user = await getCurrentUser();
  if (!user) return null;
  const season = await getActiveSeason();
  if (!season) return null;
  const config = SeasonConfigSchema.safeParse(season.config);
  if (!config.success || !config.data.iee.enabled) return null;

  const [viewer, target] = await Promise.all([
    getSeasonPlayerForUser(season.id, user.id),
    getInventoryPeer(targetSeasonPlayerId),
  ]);
  if (!viewer || !target || target.isBlocked || target.playerId === user.id || target.seasonId !== season.id
    || !canInspectPeer(viewer.status, target.status)) return null;

  // Effects already appear on the board. A private drop must stay out of the
  // response entirely, including the number of items and instance metadata.
  const itemsHidden = !config.data.iee.revealDropsInFeed;
  const result: PeerInventory = { items: [], statuses: [], itemsHidden };
  const instances = (await listActiveInstances(targetSeasonPlayerId)).filter((row) =>
    row.seasonId === season.id && (row.kind === "effect" || (!itemsHidden && row.kind === "item")));
  if (!instances.length) return result;
  const registry = await getSeasonRegistry(season.id);
  for (const row of instances) {
    const view = registry.instanceView(row.revisionId);
    if (!view || view.kind !== row.kind) continue;
    if (row.kind === "item") result.items.push({ view, chargesLeft: row.chargesLeft });
    else result.statuses.push({ view, remaining: row.remaining });
  }
  return result;
}
