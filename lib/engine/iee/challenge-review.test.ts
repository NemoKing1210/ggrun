import { describe, expect, it } from "vitest";
import { challengeStatus, revisionDeadline } from "./challenge-review";

const now = new Date("2026-12-17T23:30:00Z");
const earlier = new Date("2026-12-17T22:30:00Z");
const later = new Date("2026-12-20T14:00:00Z");

describe("challenge review", () => {
  it("preserves unlimited and longer deadlines and gives a full day after a late review", () => {
    expect(revisionDeadline(null, now)).toBeNull();
    expect(revisionDeadline(later, now)).toEqual(later);
    expect(revisionDeadline(earlier, now)).toEqual(new Date("2026-12-18T23:30:00Z"));
  });

  it("only expires answers still with the runner, including corrections", () => {
    const row = { status: "assigned" as const, dueAt: earlier, submittedAt: earlier };
    expect(challengeStatus(row, now)).toBe("expired");
    expect(challengeStatus({ ...row, dueAt: null }, now)).toBe("revision");
    expect(challengeStatus({ ...row, dueAt: later, submittedAt: null }, now)).toBe("assigned");
    expect(challengeStatus({ ...row, status: "submitted" }, now)).toBe("submitted");
    expect(challengeStatus({ ...row, status: "approved" }, now)).toBe("approved");
  });
});
