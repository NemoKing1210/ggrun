// @vitest-environment jsdom
import { EventEmitter } from "node:events";
import { cleanup, render } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

import { buildNotification } from "@/lib/engine/notifications";
import type { JoinAck } from "./realtime-provider";
import { RealtimeProvider } from "./realtime-provider";
import { DecisionsLiveRefresh } from "./decisions-live";

const io = vi.hoisted(() => vi.fn());
const refresh = vi.hoisted(() => vi.fn());
vi.mock("socket.io-client", () => ({ io }));
vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh }) }));

function mount() {
  const socket = Object.assign(new EventEmitter(), { disconnect: vi.fn() });
  const rooms: string[] = [];
  socket.on("join", (room: string, ack: (result: JoinAck) => void) => {
    rooms.push(room);
    ack({ ok: true });
  });
  io.mockReturnValue(socket);
  const view = (seasonId: string) => (
    <RealtimeProvider>
      <DecisionsLiveRefresh userId="u1" seasonId={seasonId} />
    </RealtimeProvider>
  );
  const { rerender, unmount } = render(view("s1"));
  return { socket, rooms, unmount, changeSeason: (id: string) => rerender(view(id)) };
}

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
});

describe("DecisionsLiveRefresh", () => {
  it("only refreshes HQ for a revision addressed to this player in the current season", () => {
    const { socket, rooms, changeSeason, unmount } = mount();
    expect(rooms).toEqual(["user:u1"]);
    const revision = { ...buildNotification("challenge_revision", { seasonId: "s1" }), userId: "u1" };
    socket.emit("notifications:created", { ...revision, userId: "u2" });
    socket.emit("notifications:created", { ...revision, kind: "decision_opened" });
    socket.emit("notifications:created", { ...revision, data: {} });
    expect(refresh).not.toHaveBeenCalled();

    socket.emit("notifications:created", revision);
    expect(refresh).toHaveBeenCalledOnce();
    changeSeason("s2");
    socket.emit("notifications:created", revision);
    expect(refresh).toHaveBeenCalledOnce();
    socket.emit("notifications:created", { ...revision, data: { seasonId: "s2" } });
    expect(refresh).toHaveBeenCalledTimes(2);
    unmount();
    expect(socket.listenerCount("notifications:created")).toBe(0);
  });

  it("keeps decision updates scoped to the current season", () => {
    const { socket } = mount();
    socket.emit("decisions:update", { seasonId: "s2" });
    expect(refresh).not.toHaveBeenCalled();
    socket.emit("decisions:update", { seasonId: "s1" });
    expect(refresh).toHaveBeenCalledOnce();
  });
});
