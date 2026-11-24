import type { ActiveRollRow } from "@/lib/modules/season/repository/players";
import type { AdventurePlayer } from "./layout";

type PublicRoll = Pick<ActiveRollRow, "username" | "gameTitle" | "genres" | "platform" | "description">;

/** Active rolls are ordered oldest first, including when a legacy roster has two open rolls. */
export function withCurrentGames<T extends AdventurePlayer>(players: readonly T[], rolls: readonly PublicRoll[]) {
  const byUsername = new Map(rolls.map((roll) => [roll.username, roll]));
  return players.map((player) => {
    const roll = byUsername.get(player.username);
    return {
      ...player,
      currentGame: roll ? {
        title: roll.gameTitle, platform: roll.platform, genres: roll.genres ?? [], description: roll.description,
      } : null,
    };
  });
}
