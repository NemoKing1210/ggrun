import { beforeEach, describe, expect, it, vi } from "vitest";

import { completionRequests, tacticalStops } from "@/db/schema";
import { createCompletionRequest, getRejectedCompletionForRoll } from "./requests";

const db = vi.hoisted(() => ({ insert: vi.fn(), select: vi.fn() }));
vi.mock("@/lib/infrastructure/db", () => ({ db }));

describe("getRejectedCompletionForRoll", () => {
  const report = {
    id: "request-7", gameRollId: "roll-1", outcome: "passed", reason: "Final credits", rating: 9,
    adminNote: "Please add the recording",
  };
  function latest(row?: Record<string, unknown>) {
    db.select.mockReturnValueOnce({
      from: vi.fn().mockReturnThis(), where: vi.fn().mockReturnThis(), orderBy: vi.fn().mockReturnThis(),
      limit: async () => row ? [row] : [],
    });
  }

  it("returns the judge's feedback and editable fields for a rejected report", async () => {
    latest({ ...report, status: "rejected" });
    await expect(getRejectedCompletionForRoll("roll-1")).resolves.toEqual(report);
  });

  it.each(["pending", "approved", undefined])("does not revive an old refusal if the latest report is %s", async (status) => {
    latest(status ? { ...report, status } : undefined);
    await expect(getRejectedCompletionForRoll("roll-1")).resolves.toBeNull();
  });
});

describe("createCompletionRequest", () => {
  const request = {
    seasonPlayerId: "sp-1", gameRollId: "roll-1", outcome: "passed", reason: "Great", rating: 9, status: "pending",
  };
  const created = { ...request, id: "request-7" };
  const plan = { playerEventId: "grant-4", target: 5 };
  const writeRequest = vi.fn(() => ({ returning: async () => [created] }));
  const writeStop = vi.fn(async () => {});
  const tx = { insert: vi.fn() };

  beforeEach(() => {
    vi.clearAllMocks();
    tx.insert.mockImplementation((table: unknown) => {
      if (table === completionRequests) return { values: writeRequest };
      if (table === tacticalStops) return { values: writeStop };
      throw new Error("Unexpected table");
    });
  });

  it("writes the private plan with the returned request ID in one transaction, without a move receipt", async () => {
    await expect(createCompletionRequest(tx, "sp-1", "roll-1", "passed", "Great", 9, plan)).resolves.toEqual(created);
    expect(db.insert).not.toHaveBeenCalled();
    expect(writeRequest).toHaveBeenCalledWith(request);
    expect(writeStop).toHaveBeenCalledWith({ ...plan, completionRequestId: "request-7" });
  });

  it("propagates a failed plan write to abort the request transaction", async () => {
    writeStop.mockRejectedValueOnce(new Error("plan not saved"));
    await expect(createCompletionRequest(tx, "sp-1", "roll-1", "passed", "Great", 9, plan))
      .rejects.toThrow("plan not saved");
    expect(db.insert).not.toHaveBeenCalled();
  });

  it("keeps a pass without a stop to one pending request", async () => {
    await expect(createCompletionRequest(tx, "sp-1", "roll-1", "passed", "Great", 9)).resolves.toEqual(created);
    expect(tx.insert).toHaveBeenCalledWith(completionRequests);
    expect(db.insert).not.toHaveBeenCalled();
    expect(writeRequest).toHaveBeenCalledWith(request);
    expect(writeStop).not.toHaveBeenCalled();
  });
});
