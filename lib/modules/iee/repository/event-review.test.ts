import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { db } from "@/lib/infrastructure/db";
import { resolveEvent, returnEventForRevision, submitEventProof } from "./events";

const execute = vi.hoisted(() => vi.fn());
vi.mock("@/lib/infrastructure/db", async () => {
  const { drizzle } = await import("drizzle-orm/pg-proxy");
  return { db: drizzle(execute) };
});

const now = new Date("2026-03-07T10:00:00.000Z");

// Inspect the values bound to each clause independently of column order and parameter numbering.
function update() {
  expect(execute).toHaveBeenCalledOnce();
  const [sql, params] = execute.mock.calls[0]! as [string, unknown[]];
  const [set, where] = sql.split(" returning ")[0]!
    .replaceAll('"player_events".', "")
    .replace(/\$(\d+)/g, (_, n: string) => JSON.stringify(params[Number(n) - 1]))
    .split(" where ");
  return { set, where };
}

function expectPendingSubmission(where: string) {
  expect(where).toContain('"id" = "event-1"');
  expect(where).toContain('"status" = "submitted"');
  expect(where).toContain('"submitted_at" = "2026-03-07T10:00:00.000Z"');
  expect(where).not.toContain(" or ");
}

describe("challenge review writes", () => {
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(now);
    execute.mockReset().mockResolvedValue({ rows: [] });
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  it("only accepts a first submission for an unsubmitted assignment still within its deadline", async () => {
    await submitEventProof("event-1", "First proof", null);
    const { where } = update();
    expect(where).toContain('"status" = "assigned"');
    expect(where).toContain('"submitted_at" is null');
    expect(where).toContain('"due_at" is null or "due_at" >= "2026-03-07T10:00:00.000Z"');
  });

  it("checks the old version and advances it even when the correction arrives in the same millisecond", async () => {
    await submitEventProof("event-1", "Corrected proof", now);
    const { set, where } = update();
    expect(where).toContain('"status" = "assigned"');
    expect(where).toContain('"submitted_at" = "2026-03-07T10:00:00.000Z"');
    expect(set).toContain('"status" = "submitted"');
    expect(set).toContain('"proof" = "Corrected proof"');
    expect(set).toContain('"submitted_at" = "2026-03-07T10:00:00.001Z"');
    expect(set).not.toContain('"due_at"');
  });

  it("reopens the reviewed version with the supplied deadline and leaves the original proof and timestamp intact", async () => {
    await returnEventForRevision("event-1", now, "Show the time", new Date("2026-03-10T12:00:00Z"), db);
    const { set, where } = update();
    expectPendingSubmission(where);
    expect(set).toContain('"status" = "assigned"');
    expect(set).toContain('"admin_note" = "Show the time"');
    expect(set).toContain('"due_at" = "2026-03-10T12:00:00.000Z"');
    expect(set).not.toMatch(/"(proof|submitted_at|resolved_at|resolved_by)"/);
  });

  it("returns no grantable row when a competing verdict already claimed the submission", async () => {
    await expect(resolveEvent("event-1", "approved", "judge", null, now)).resolves.toBeNull();
    const { set, where } = update();
    expectPendingSubmission(where);
    expect(set).toContain('"status" = "approved"');
    expect(set).not.toMatch(/"(proof|due_at|submitted_at)"/);
  });
});
