"use client";

import { useActionState, useState } from "react";
import { ArrowUturnLeftIcon, CheckCircleIcon, XCircleIcon } from "@heroicons/react/24/outline";

import { ConfirmButton } from "@/components/admin/ConfirmButton";
import { challengeReward } from "@/components/dashboard/challenge-reward";
import { Badge } from "@/components/ui/Badge";
import { DebugError } from "@/components/ui/DebugError";
import { Field } from "@/components/ui/Field";
import { Textarea } from "@/components/ui/Textarea";
import { REVISION_NOTE_MAX, REVISION_NOTE_MIN } from "@/lib/engine/iee/challenge-review";
import { useI18n } from "@/lib/i18n/client";
import { format } from "@/lib/i18n/format";
import { approveEventAction, rejectEventAction, requestEventRevisionAction } from "@/lib/modules/iee/actions";
import type { ActionState } from "@/lib/shared/types";

export type EventSubmission = {
  id: string;
  title: string;
  descriptionMd: string;
  proof: string | null;
  adminNote: string | null;
  requiresProof: boolean;
  submittedAt: string | null;
  username: string;
  earnsStop: boolean;
  canRevise: boolean;
  reward: { points?: number; itemKey?: string; effectKey?: string };
};

const verdicts = [
  { key: "approve", action: approveEventAction, Icon: CheckCircleIcon, tone: "hud-btn-primary" },
  { key: "requestRevision", action: requestEventRevisionAction, Icon: ArrowUturnLeftIcon, tone: "text-amber" },
  { key: "reject", action: rejectEventAction, Icon: XCircleIcon, tone: "hud-btn-danger" },
] as const;

/** One note and one pending/error state per submission, shared by its three verdicts. */
function VerdictForms({ row }: { row: EventSubmission }) {
  const { t } = useI18n();
  const m = t.iee.events.moderation;
  const [note, setNote] = useState("");
  const [state, send, busy] = useActionState(
    (prev: ActionState, { action, data }: { action: typeof approveEventAction; data: FormData }) => action(prev, data),
    {},
  );
  const length = note.trim().length;
  const canRequest = length >= REVISION_NOTE_MIN && length <= REVISION_NOTE_MAX;
  const hintId = `revision-hint-${row.id}`;

  return (
    <div className="mt-3 flex flex-col gap-2">
      <Field label={m.noteLabel}>
        <Textarea
          value={note}
          onChange={(e) => setNote(e.target.value)}
          rows={2}
          maxLength={REVISION_NOTE_MAX}
          aria-describedby={hintId}
          disabled={busy}
        />
      </Field>
      <p className="text-sm text-dim" id={hintId}>{row.canRevise ? m.revisionHint : t.core.errors.ieeRevisionUnavailable}</p>
      <div className="flex flex-wrap gap-2">
        {verdicts.map(({ key, action, Icon, tone }) => {
          const label = <><Icon className="size-4" aria-hidden />{m[key]}</>;
          const className = `hud-btn inline-flex items-center gap-1.5 !px-3 !py-1.5 text-xs ${tone}`;
          const revise = key === "requestRevision";
          if (revise && !row.canRevise) return null;
          return (
            <form key={key} id={`${key}-${row.id}`} action={(data) => send({ action, data })}>
              <input type="hidden" name="playerEventId" value={row.id} />
              <input type="hidden" name="submittedAt" value={row.submittedAt ?? ""} />
              <input type="hidden" name="adminNote" value={note} />
              {key === "reject" ? (
                <ConfirmButton
                  message={format(m.rejectConfirm, { player: row.username })}
                  className={className}
                  disabled={busy}
                >
                  {label}
                </ConfirmButton>
              ) : (
                <button
                  type="submit"
                  className={className}
                  disabled={busy || (revise && !canRequest)}
                  aria-describedby={revise ? hintId : undefined}
                >
                  {label}
                </button>
              )}
            </form>
          );
        })}
      </div>
      {state.error && (
        <div className="border border-danger/30 bg-danger/10 p-3">
          <p className="text-sm text-danger" role="alert">{state.error}</p>
          <DebugError debug={state.debug} title="event" />
        </div>
      )}
    </div>
  );
}

/** Judge queue for challenge submissions. */
export function EventModerationList({
  submissions,
  itemNames,
  effectNames,
}: {
  submissions: EventSubmission[];
  itemNames: Record<string, string>;
  effectNames: Record<string, string>;
}) {
  const { t, locale } = useI18n();
  const m = t.iee.events.moderation;
  const dateFmt = new Intl.DateTimeFormat(locale, { dateStyle: "short", timeStyle: "short" });

  if (submissions.length === 0) {
    return (
      <div className="hud-card p-8 text-center text-dim">
        <p className="font-mono text-sm uppercase tracking-widest">{m.empty}</p>
      </div>
    );
  }

  return (
    <div className="flex flex-col gap-3">
      {submissions.map((row) => (
        <article key={`${row.id}@${row.submittedAt ?? ""}`} className="hud-card p-4">
          <div className="flex flex-wrap items-center gap-2">
            <span className="font-display text-sm uppercase tracking-wider text-amber">
              {row.title}
            </span>
            <Badge variant="neutral">{row.username}</Badge>
            {row.submittedAt && (
              <span className="ammo-counter ml-auto text-[11px] text-dim">
                {format(m.submittedAt, { date: dateFmt.format(new Date(row.submittedAt)) })}
              </span>
            )}
          </div>

          <p className="mt-2 whitespace-pre-wrap text-sm text-dim">{row.descriptionMd}</p>

          {row.adminNote && (
            <aside className="mt-3 border-l-2 border-amber/40 bg-amber/5 px-3 py-2">
              <p className="font-display text-[11px] uppercase tracking-widest text-amber">{m.previousRequest}</p>
              <p className="mt-1 whitespace-pre-wrap break-words text-sm">{row.adminNote}</p>
            </aside>
          )}

          <div className="mt-3 border border-[#3d3d34] bg-[#1a1a1a] p-3 [clip-path:polygon(4px_0,100%_0,100%_calc(100%-4px),calc(100%-4px)_100%,0_100%,0_4px)]">
            <p className="font-display text-[11px] uppercase tracking-widest text-zinc-400">
              {m.proof}
            </p>
            <p className="mt-1 whitespace-pre-wrap break-words text-sm text-zinc-100">
              {row.proof ?? <span className="text-dim">{m.noProof}</span>}
            </p>
          </div>

          <p className="mt-2 text-sm text-emerald-300">
            {m.willGrant} {challengeReward(row.reward, t.iee.events, itemNames, effectNames, row.earnsStop)}
          </p>

          <VerdictForms row={row} />
        </article>
      ))}
    </div>
  );
}
