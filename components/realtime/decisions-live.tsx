"use client";

import { useRouter } from "next/navigation";

import { useRealtimeEvent } from "@/components/realtime/realtime-provider";
import { userRoom } from "@/lib/realtime/protocol";

/**
 * Refresh HQ for a decision change or a returned challenge. Only the private
 * page supplies the player's proof and the judge's feedback.
 */
export function DecisionsLiveRefresh({ userId, seasonId }: { userId: string; seasonId: string }) {
  const router = useRouter();
  const room = userRoom(userId);
  useRealtimeEvent(room, "decisions:update", (payload) => {
    if (payload.seasonId === seasonId) router.refresh();
  });
  useRealtimeEvent(room, "notifications:created", (payload) => {
    if (payload.kind === "challenge_revision" && payload.userId === userId && payload.data.seasonId === seasonId) {
      router.refresh();
    }
  });
  return null;
}
