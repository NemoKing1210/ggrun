import { useSyncExternalStore } from "react";

const subscribe = () => () => {};
const serverZone = () => "UTC";
const playerZone = () => Intl.DateTimeFormat().resolvedOptions().timeZone || "UTC";

/** Match server markup on hydration, then use the viewer's device time. */
export function usePlayerTimeZone(): string {
  return useSyncExternalStore(subscribe, playerZone, serverZone);
}
