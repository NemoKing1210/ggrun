"use client";

import { useState, type ReactNode } from "react";
import { CheckCircleIcon, StarIcon, XCircleIcon } from "@heroicons/react/24/outline";

import { Switch } from "@/components/ui/Switch";
import { Textarea } from "@/components/ui/Textarea";
import { Input } from "@/components/ui/Input";
import type { SeasonConfig } from "@/lib/engine";
import { useI18n } from "@/lib/i18n/client";
import { format } from "@/lib/i18n/format";
import { AcceptedDifficulty } from "./DifficultyChallenge";
import { RollConditions, type RollConditionItem } from "./RollConditions";

export type ReportOutcome = "passed" | "dropped";

export interface RejectedCompletion {
  id: string;
  gameRollId: string;
  outcome: ReportOutcome;
  reason: string | null;
  rating: number | null;
  adminNote: string | null;
}

export interface ReportRules {
  dice: SeasonConfig["dice"];
  points: SeasonConfig["points"];
  needsApproval: boolean;
  streakDrop: number;
  balancePoints: number;
}

/** Describe the base move only. Effects, reactions and the landing are resolved on the server. */
function ReportConsequences({ rules, passed }: { rules: ReportRules; passed: boolean }) {
  const { t } = useI18n();
  const r = t.core.dashboard.report;
  const { dice, points, balancePoints, streakDrop, needsApproval } = rules;
  const count = passed ? dice.passDiceCount : dice.dropDiceCount;
  return (
    <div className={`space-y-1 border-l-2 bg-background/45 px-3 py-2 text-base leading-snug ${passed ? "border-military" : "border-danger"}`}>
      <p className={passed ? "text-emerald-300" : "text-red-300"}>
        {count ? format(passed ? r.passBase : r.dropBase, { count, sides: dice.sides }) : r.noDice}
      </p>
      {!passed && count > 0 && dice.dropStreakMultiplier && streakDrop > 0 && (
        <p>{format(r.streak, { n: streakDrop + 1 })}</p>
      )}
      {points.bonusAddsToRollOnPass && balancePoints > 0 && (
        <p>{format(points.resetBalanceAfterUse ? r.spent : r.kept, { n: balancePoints })}</p>
      )}
      <p className="text-zinc-300">{needsApproval ? r.moderated : r.instant}</p>
    </div>
  );
}

export function JudgeFeedback({ rejected }: { rejected: RejectedCompletion }) {
  const { t } = useI18n();
  const r = t.core.dashboard.report;
  return (
    <div className="min-w-0">
      <h4 className="font-display text-sm uppercase tracking-wide text-amber">
        {rejected.outcome === "passed" ? r.passRejected : r.dropRejected}
      </h4>
      {rejected.adminNote && <p className="mt-1 whitespace-pre-wrap text-base leading-snug [overflow-wrap:anywhere]">{rejected.adminNote}</p>}
    </div>
  );
}

/** A new dialog restores only the matching report's text and score. Route and attestations need fresh consent. */
export function RollReport({
  action, pending, error, seasonPlayerId, rollId, outcome, rejected, rules, conditions, accepted, onCancel, children,
}: {
  action: (form: FormData) => void;
  pending: boolean;
  error?: string;
  seasonPlayerId: string;
  rollId: string;
  outcome: ReportOutcome;
  rejected?: RejectedCompletion | null;
  rules?: ReportRules;
  conditions: readonly RollConditionItem[];
  accepted: boolean;
  onCancel: () => void;
  children?: ReactNode;
}) {
  const { t } = useI18n();
  const d = t.core.dashboard;
  const passed = outcome === "passed";
  const previous = rejected?.outcome === outcome && rejected.gameRollId === rollId ? rejected : null;
  // React resets uncontrolled form fields even when a server action returns a validation error.
  const [text, setText] = useState(previous?.reason ?? "");
  const [rating, setRating] = useState(String(previous?.rating ?? ""));
  const [confirmed, setConfirmed] = useState(false);
  const [submitted, setSubmitted] = useState(false);
  const needsConfirmation = passed && accepted && !confirmed;
  const disabled = pending || needsConfirmation || (!passed && text.trim().length < 5);
  const submit = rules?.needsApproval ? d.report.send : passed ? d.report.passNow : d.report.dropNow;
  const Icon = passed ? CheckCircleIcon : XCircleIcon;
  return (
    <form action={action} className="mt-4 flex flex-col gap-3" onSubmit={(event) => {
      if (disabled) event.preventDefault();
      else setSubmitted(true);
    }}>
      <input type="hidden" name="seasonPlayerId" value={seasonPlayerId} />
      <input type="hidden" name="rollId" value={rollId} />
      <input type="hidden" name="outcome" value={outcome} />
      {previous && <JudgeFeedback rejected={previous} />}
      {passed && <RollConditions conditions={conditions} />}
      {rules && <ReportConsequences rules={rules} passed={passed} />}
      {accepted && <AcceptedDifficulty />}
      {passed && accepted && (
        <div className="space-y-2">
          <Switch checked={confirmed} disabled={pending} label={d.difficultyChallenge.attest} onChange={setConfirmed} />
          {confirmed && <input type="hidden" name="difficultyConfirmed" value="1" />}
          <p className="text-base leading-snug text-zinc-300">{d.difficultyChallenge.evidence}</p>
        </div>
      )}
      {children}
      <label className="text-base">
        {passed ? d.passCommentLabel : d.dropReasonLabel}
        <Textarea name={passed ? "comment" : "reason"} value={text} onChange={(event) => setText(event.target.value)}
          required={!passed} minLength={passed ? undefined : 5} rows={3} disabled={pending} className="mt-1"
          placeholder={passed ? d.passCommentPlaceholder : d.dropReasonPlaceholder} />
      </label>
      <p className="text-base leading-snug text-zinc-300">{d.publicNote}</p>
      {passed && (
        <label className="text-base">
          <span className="flex items-center gap-1.5">
            <StarIcon className="size-4 text-amber" aria-hidden /> {d.ratingLabel}
          </span>
          <Input name="rating" type="number" min={1} max={10} step={1} placeholder={d.ratingPlaceholder}
            className="mt-1" value={rating} onChange={(event) => setRating(event.target.value)} disabled={pending} />
        </label>
      )}
      {submitted && !pending && error && <p role="alert" className="text-base text-red-300">{error}</p>}
      <div className="flex flex-wrap gap-2 pt-2">
        <button type="submit" className={`hud-btn inline-flex min-h-11 items-center gap-1.5 ${passed ? "hud-btn-primary" : "hud-btn-danger"}`} disabled={disabled}>
          <Icon className="size-4 shrink-0" aria-hidden />{pending ? t.core.common.working : submit}
        </button>
        <button type="button" className="hud-btn min-h-11" onClick={onCancel} disabled={pending}>{d.cancel}</button>
      </div>
    </form>
  );
}
