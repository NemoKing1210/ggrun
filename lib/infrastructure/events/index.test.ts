import { beforeEach, describe, expect, it, vi } from "vitest";

import { adminAuditLog, eventLog } from "@/db/schema";
import { AUDIT_ROOM, seasonRoom } from "@/lib/realtime/protocol";
import { AUDIT_PERIOD_HOURS, logAdminAction, logEvent } from "./index";

const { db, publish } = vi.hoisted(() => ({
  db: { insert: vi.fn(), select: vi.fn() },
  publish: vi.fn(),
}));
vi.mock("@/lib/infrastructure/db", () => ({ db }));
vi.mock("@/lib/realtime/bus", () => ({ publish }));
vi.mock("@/lib/infrastructure/logger", () => ({ log: { debug: vi.fn(), warn: vi.fn() } }));

describe("AUDIT_PERIOD_HOURS", () => {
  it("maps each preset to its hour span", () => {
    expect(AUDIT_PERIOD_HOURS["24h"]).toBe(24);
    expect(AUDIT_PERIOD_HOURS["7d"]).toBe(24 * 7);
    expect(AUDIT_PERIOD_HOURS["30d"]).toBe(24 * 30);
  });

  it("exposes exactly the non-'all' presets that carry a time filter", () => {
    expect(Object.keys(AUDIT_PERIOD_HOURS).sort()).toEqual(["24h", "30d", "7d"]);
  });
});

describe("event delivery", () => {
  const audit = { actorId: "admin", actionType: "season_status_active", targetType: "season", targetId: "season" };
  const start = { seasonId: "season", eventType: "season_started" } as const;
  const insert = () => ({
    values: (row: object) => ({ returning: async () => [{ ...row, id: "audit-id", createdAt: new Date(0) }] }),
  });

  beforeEach(() => {
    publish.mockReset();
    db.insert.mockReset().mockImplementation(insert);
    db.select.mockReset().mockReturnValue({
      from: () => ({ where: () => ({ limit: async () => [{ username: "host" }] }) }),
    });
  });

  it("writes audit and feed rows in the supplied transaction, deferring both live updates", async () => {
    const tx = { insert: vi.fn().mockImplementation(insert) };
    const afterCommit: Array<() => Promise<void>> = [];
    await logAdminAction(audit, { tx, afterCommit });
    await logEvent(start, { tx, afterCommit });

    expect(tx.insert).toHaveBeenCalledWith(adminAuditLog);
    expect(tx.insert).toHaveBeenCalledWith(eventLog);
    expect(db.insert).not.toHaveBeenCalled();
    expect(publish).not.toHaveBeenCalled();

    for (const announce of afterCommit) await announce();
    expect(publish).toHaveBeenCalledWith(AUDIT_ROOM, "audit:created", expect.objectContaining({
      username: "host", entry: expect.objectContaining({ ...audit, id: "audit-id" }),
    }));
    expect(publish).toHaveBeenCalledWith(seasonRoom(start.seasonId), "board:event", expect.objectContaining(start));
  });

  it("continues broadcasting standalone writes immediately", async () => {
    await logAdminAction(audit);
    await logEvent(start);
    expect(db.insert).toHaveBeenCalledWith(adminAuditLog);
    expect(db.insert).toHaveBeenCalledWith(eventLog);
    expect(publish).toHaveBeenCalledTimes(2);
  });
});
