import type { ComponentProps } from "react";

import type { SeasonPlayer } from "@/db/schema";
import type { SeasonConfig } from "@/lib/engine";
import { pickOffers } from "@/lib/modules/catalog/repository";
import { freeObjectCells } from "@/lib/modules/game/service/objects";
import { listPendingDecisions } from "@/lib/modules/iee/decisions";
import { canInspectPeer } from "@/lib/modules/iee/peer-access";
import type { SeasonRegistry } from "@/lib/modules/iee/registry";
import { listActiveEffects, listHeldItems, listTargetOptions, standingBySeason } from "@/lib/modules/iee/repository";
import { entryChoiceOptions } from "@/lib/modules/iee/use";
import type { LeaderboardRow } from "@/lib/modules/season/repository/players";
import type { InventoryPanel, PickOffer } from "./InventoryPanel";

type Holder = Pick<SeasonPlayer, "id" | "position" | "status">;

export function inspectablePlayers(players: LeaderboardRow[], holder?: Holder) {
  return new Set(players
    .filter((p) => !p.isBlocked && p.id !== holder?.id && canInspectPeer(holder?.status, p.status))
    .map((p) => p.id));
}

/** Both HQ and the map open the signed-in participant's bag with the same use rules. */
export async function composeInventory({
  seasonId, holder, players, inspectable, iee, registry, hasOpenRoll,
}: {
  seasonId: string;
  holder: Holder;
  players: LeaderboardRow[];
  inspectable: ReadonlySet<string>;
  iee: SeasonConfig["iee"];
  registry: SeasonRegistry;
  hasOpenRoll: boolean;
}) {
  const [held, effects, targets, standing, pendingDecisions] = await Promise.all([
    listHeldItems(holder.id, registry),
    listActiveEffects(holder.id, registry),
    iee.allowTargetingOthers
      ? listTargetOptions(seasonId, holder.id, iee.pvpProtectionMoves)
      : players.filter((p) => p.status === "active" && p.id !== holder.id).map((p) => ({
          seasonPlayerId: p.id, username: p.username, displayName: p.displayName,
          avatarUrl: p.avatarUrl, position: p.position, targetable: false,
        })),
    standingBySeason(seasonId, registry),
    listPendingDecisions(holder.id),
  ]);
  // Only query the pool and free cells if a held item can actually pick them.
  const picks = new Set(held.map((item) => registry.item(item.revisionId)?.usage.pick));
  const [offers, cells] = await Promise.all([
    picks.has("genre") || picks.has("years") ? pickOffers(holder.id) : null,
    picks.has("cell") ? freeObjectCells(seasonId) : [],
  ]);
  function pickOf(kind: PickOffer["kind"] | null | undefined): PickOffer | undefined {
    if (kind === "genre") return { kind, options: offers?.genres ?? [] };
    if (kind === "years") return { kind, options: offers?.decades ?? [] };
    if (kind === "game") return { kind };
    if (kind === "cell") return { kind, options: cells };
  }

  const panel: ComponentProps<typeof InventoryPanel> = {
    selfId: holder.id,
    selfPosition: holder.position,
    inactive: holder.status !== "active",
    forbidden: standing.get(holder.id)?.forbidItems ?? false,
    deciding: pendingDecisions.length > 0,
    hasOpenRoll,
    allowTargeting: iee.allowTargetingOthers,
    targets: targets.map(({ seasonPlayerId, username, displayName, avatarUrl, position, targetable }) => ({
      seasonPlayerId, username, displayName, avatarUrl, position, targetable,
      canInspectInventory: inspectable.has(seasonPlayerId),
      untargetable: standing.get(seasonPlayerId)?.untargetable ?? false,
    })),
    // Each instance uses its own revision even if the season has since pinned another.
    items: held.flatMap(({ id, revisionId, chargesLeft, source }) => {
      const view = registry.instanceView(revisionId);
      if (!view) return [];
      const item = registry.item(revisionId);
      const entryOptions = item?.usage.entryChoice
        ? entryChoiceOptions(item.usage.entryChoice, registry, item).map((e) => registry.view(e))
        : undefined;
      return [{ id, chargesLeft, source, view, entryOptions, pick: pickOf(item?.usage.pick) }];
    }),
    statuses: effects.flatMap(({ id, revisionId, remaining, castByUsername }) => {
      const view = registry.instanceView(revisionId);
      return view ? [{ id, remaining, castByUsername, view }] : [];
    }),
  };
  return { panel, pendingDecisions };
}
