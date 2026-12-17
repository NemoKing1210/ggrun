import type { ChallengeTrack, IeeConfig } from "../types/iee";

type Tracks = IeeConfig["challengeTracks"];

export function challengeTrack(tracks: Tracks, key: string): ChallengeTrack | undefined {
  return tracks && Object.hasOwn(tracks, key) ? tracks[key] : undefined;
}

/** The pool is already in host order and excludes unavailable and previously assigned templates. */
export function milestonePair<T extends { key: string }>(
  pool: readonly T[], tracks?: Tracks, preferred?: ChallengeTrack,
): T[] {
  if (pool.length < 2 || !tracks) return pool.slice(0, 2);
  const local = preferred && pool.find(({ key }) => challengeTrack(tracks, key) === preferred);
  const first = local || pool[0];
  const category = challengeTrack(tracks, first.key);
  if (!category) return pool.slice(0, 2);
  const different = pool.find(({ key }) => {
    const track = challengeTrack(tracks, key);
    return track && track !== category;
  });
  return [first, different ?? (first === pool[0] ? pool[1] : pool[0])];
}
