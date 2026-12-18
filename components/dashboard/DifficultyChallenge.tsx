"use client";

import { FireIcon } from "@heroicons/react/24/outline";
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";

import { Modal } from "@/components/ui/Modal";
import { DIFFICULTY_STEPS } from "@/lib/engine/board/difficulty-challenge";
import { useI18n } from "@/lib/i18n/client";
import { format } from "@/lib/i18n/format";
import { acceptDifficultyChallengeAction } from "@/lib/modules/game/actions/difficulty-challenge";

function Stakes() {
  const { t } = useI18n();
  const c = t.core.dashboard.difficultyChallenge;
  return (
    <div className="flex flex-wrap gap-x-4 gap-y-1 text-base font-semibold leading-tight">
      <span className="text-emerald-300">{format(c.pass, { steps: DIFFICULTY_STEPS })}</span>
      <span className="text-red-300">{format(c.drop, { steps: DIFFICULTY_STEPS })}</span>
    </div>
  );
}

/** Leave both consequences visible even in the final report. */
export function AcceptedDifficulty() {
  const { t } = useI18n();
  const c = t.core.dashboard.difficultyChallenge;
  return (
    <section aria-label={c.accepted} className="mt-3 space-y-1.5 border-l-2 border-amber bg-background/45 px-3 py-2">
      <p className="flex items-center gap-1.5 font-display text-xs uppercase tracking-wider text-amber">
        <FireIcon className="size-4 shrink-0" aria-hidden />{c.accepted}
      </p>
      <p className="text-base leading-snug">{c.rule}</p>
      <Stakes />
    </section>
  );
}

export function DifficultyOffer({ rollId, game, technical, disabled, onAccept }: {
  rollId: string;
  game: string;
  technical: boolean;
  disabled: boolean;
  onAccept: (rollId: string) => void;
}) {
  const { t } = useI18n();
  const c = t.core.dashboard.difficultyChallenge;
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [error, setError] = useState<string>();
  const [pending, start] = useTransition();

  function accept() {
    setError(undefined);
    start(async () => {
      try {
        const result = await acceptDifficultyChallengeAction(rollId);
        if ("error" in result) return setError(result.error);
        onAccept(rollId);
        router.refresh();
      } catch {
        setError(c.error);
      }
    });
  }

  return (
    <section aria-label={c.offer}
      className="mt-4 flex flex-wrap items-center justify-between gap-3 border-l-2 border-amber bg-background/45 p-3">
      <div className="min-w-0 space-y-1">
        <p className="flex items-center gap-1.5 font-display text-xs uppercase tracking-wider text-amber">
          <FireIcon className="size-4 shrink-0" aria-hidden />{c.offer}
        </p>
        <h3 className="text-lg font-semibold leading-tight">{c.title}</h3>
        <Stakes />
      </div>
      <button type="button" className="hud-btn min-h-11 text-sm" disabled={disabled || pending}
        aria-haspopup="dialog" onClick={() => { setError(undefined); setOpen(true); }}>
        {c.review}
      </button>
      <Modal open={open} onClose={() => { if (!pending) setOpen(false); }} labelledBy={c.title}>
        <h3 className="font-display text-lg uppercase tracking-wider text-amber">{c.title}</h3>
        <p className="mt-1 break-words text-base text-zinc-300">{game}</p>
        <div className="mt-3 space-y-3 text-base leading-snug">
          <p>{c.rule}</p>
          <p className="text-zinc-300">{c.timing}</p>
          <div className="space-y-1 border-y border-[#55554a] py-3">
            <Stakes />
            <p className="text-zinc-300">{c.extra}</p>
          </div>
          <p className="border-l-2 border-amber pl-3">{c.lock}{technical && <> {c.technical}</>}</p>
          {error && <p role="alert" className="text-red-300">{error}</p>}
          <div className="flex flex-wrap gap-2">
            <button type="button" className="hud-btn hud-btn-primary min-h-11" disabled={disabled || pending} onClick={accept}>
              {pending ? t.core.common.working : c.accept}
            </button>
            <button type="button" className="hud-btn min-h-11" disabled={pending} onClick={() => setOpen(false)}>
              {t.core.dashboard.cancel}
            </button>
          </div>
        </div>
      </Modal>
    </section>
  );
}
