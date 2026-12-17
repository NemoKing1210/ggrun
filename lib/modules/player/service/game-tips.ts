import { z } from "zod";

import { getCurrentUser } from "@/lib/infrastructure/auth/session";
import { GameLoopError } from "@/lib/modules/game/service/errors";
import { isBotUsername } from "@/lib/shared/utils/bots";
import { GAME_TIP_LIMIT } from "@/lib/shared/constants/game-tips";
import { writeGameTip } from "../repository/game-tips";

export async function setGameTip(rollId: string, body: string | null) {
  const user = await getCurrentUser();
  if (!user) throw new GameLoopError("gameLoginRequired");
  if (!z.uuid().safeParse(rollId).success || isBotUsername(user.username)) throw new GameLoopError("gameTipUnavailable");
  const tip = body === null ? null : body.trim();
  if (tip !== null && (!tip || tip.length > GAME_TIP_LIMIT || tip.includes("\0"))) throw new GameLoopError("gameTipInvalid");
  if (!await writeGameTip(user.id, rollId, tip)) throw new GameLoopError("gameTipUnavailable");
  return user.username;
}
