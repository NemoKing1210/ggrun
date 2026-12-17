"use client";

import { useEffect, useState } from "react";

/** A private marker shared by HQ and this season's public board on this device. */
export function useFieldGoal(seasonId: string, playerId?: string | null) {
  const key = `ggrun.goal.${seasonId}.${playerId ?? "spectator"}`;
  const [saved, setSaved] = useState<{ key: string; position: number | null }>();
  useEffect(() => {
    function restore() {
      try {
        const value = window.localStorage.getItem(key);
        setSaved({ key, position: value && /^\d+$/.test(value) ? Number(value) : null });
      } catch { /* A session-only marker works without storage. */ }
    }
    function sync(event: StorageEvent) {
      if (event.key === key || event.key === null) restore();
    }
    restore();
    window.addEventListener("storage", sync);
    return () => window.removeEventListener("storage", sync);
  }, [key]);
  function setGoal(position: number | null) {
    setSaved({ key, position });
    try {
      if (position === null) window.localStorage.removeItem(key);
      else window.localStorage.setItem(key, String(position));
    } catch { /* Storage is optional. */ }
  }
  return { goal: saved?.key === key ? saved.position : null, setGoal };
}
