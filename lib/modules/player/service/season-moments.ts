import { getSeasonResults } from "../repository/season-results";

type Game = { title: string | null; coverUrl: string | null };
type Advance = { from: number; to: number };
export type SeasonMoments = {
  count: number;
  afterDrop: boolean;
  highlights: Array<Game & { first: boolean; comeback: boolean; advance?: Advance }>;
};

/** One highlight per pass, even when the first finish is also the best move and a comeback. */
export async function getPersonalSeasonRecord(seasonPlayerId: string, loop: boolean) {
  const results = await getSeasonResults(seasonPlayerId);
  const games: Game[] = [];
  let afterDrop = false;
  let comeback: number | undefined;
  let best: (Advance & { index: number }) | undefined;
  for (const { status, title, coverUrl, from, to } of results) {
    if (status === "dropped") {
      afterDrop = true;
      continue;
    }
    if (status !== "passed") continue;
    const index = games.length;
    games.push({ title, coverUrl });
    if (afterDrop) comeback ??= index;
    afterDrop = false;

    // Endpoints include the landing effect. On a loop they cannot distinguish laps from retreats.
    if (!loop && from !== null && to !== null && to > from && (!best || to - from > best.to - best.from)) {
      best = { index, from, to };
    }
  }
  const moments: SeasonMoments = {
    count: games.length,
    afterDrop,
    highlights: games.flatMap((game, index) => {
      if (index !== 0 && index !== comeback && index !== best?.index) return [];
      return [{
        ...game, first: index === 0, comeback: index === comeback,
        advance: index === best?.index ? { from: best.from, to: best.to } : undefined,
      }];
    }),
  };
  return { games, moments };
}
