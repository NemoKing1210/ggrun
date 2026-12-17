/** A timed challenge gives the runner at least one full day after a judge's request. */
export function revisionDeadline(dueAt: Date | null, now: Date): Date | null {
  if (!dueAt) return null;
  return new Date(Math.max(dueAt.getTime(), now.getTime() + 24 * 60 * 60 * 1000));
}

export const REVISION_NOTE_MIN = 5;
export const REVISION_NOTE_MAX = 1000;

/** Reopening an assignment retains its last submission until the runner replaces it. */
export function challengeStatus(
  row: {
    status: "assigned" | "submitted" | "approved" | "rejected" | "expired";
    submittedAt: Date | null;
    dueAt: Date | null;
  },
  now: Date,
) {
  if (row.status !== "assigned") return row.status;
  if (row.dueAt && row.dueAt < now) return "expired";
  return row.submittedAt ? "revision" : "assigned";
}
