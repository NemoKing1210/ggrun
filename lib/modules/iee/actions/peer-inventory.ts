"use server";

import { getPeerInventory, type PeerInventory } from "../service/peer-inventory";

export async function getPeerInventoryAction(targetSeasonPlayerId: string): Promise<PeerInventory | null> {
  return getPeerInventory(targetSeasonPlayerId);
}
