"use client";

import { useActionState, useState } from "react";
import { ChatBubbleLeftRightIcon, LightBulbIcon } from "@heroicons/react/24/outline";
import { ConfirmButton } from "@/components/admin/ConfirmButton";
import { openChatDraft } from "@/components/chat/draft";
import { Textarea } from "@/components/ui/Textarea";
import { useI18n } from "@/lib/i18n/client";
import { format } from "@/lib/i18n/format";
import { gameTipAction } from "@/lib/modules/player/actions/game-tips";
import { GAME_TIP_LIMIT } from "@/lib/shared/constants/game-tips";

export type TipEditor = { body: string | null; canShare: boolean };

function TipField({ initial, pending }: { initial: string; pending: boolean }) {
  const { t } = useI18n();
  const c = t.core.dashboard.company;
  const [body, setBody] = useState(initial);
  return (
    <>
      <label className="block text-base">
        {c.prompt}
        <Textarea className="mt-1 !text-base" name="tip" disabled={pending} rows={3}
          value={body} onChange={(e) => setBody(e.target.value)} required maxLength={GAME_TIP_LIMIT} />
      </label>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <span className="font-mono text-xs text-dim">{format(c.count, { used: body.length, limit: GAME_TIP_LIMIT })}</span>
        <button className="hud-btn hud-btn-primary min-h-11 text-sm" disabled={pending || !body.trim() || body.trim() === initial}>
          {initial ? c.save : c.share}
        </button>
      </div>
    </>
  );
}

/** Only owner history receives an editor. A general-chat draft never copies the tip or review. */
export function GameTipControls({ rollId, title, editor }: { rollId: string; title: string; editor: TipEditor }) {
  const { t } = useI18n();
  const c = t.core.dashboard.company;
  const [state, submit, pending] = useActionState(gameTipAction, {});
  const { body, canShare } = editor;
  if (!canShare && !body) return null;
  return (
    <div className="mt-3 min-w-0 border-t border-dim/20 pt-2 [overflow-wrap:anywhere]">
      <details>
        <summary className="cursor-pointer py-2 text-base text-amber">
          <LightBulbIcon className="mr-1 inline size-4" aria-hidden />{body ? c.edit : c.add}
        </summary>
        {canShare ? <form action={submit} className="space-y-2 border border-dim/20 bg-background/50 p-3">
          <input type="hidden" name="rollId" value={rollId} />
          <input type="hidden" name="intent" value="share" />
          <p className="text-base leading-snug text-zinc-300">{c.audience}</p>
          <TipField key={body} initial={body ?? ""} pending={pending} />
        </form> : <p dir="auto" className="whitespace-pre-wrap text-base">{body}</p>}
        {body && <form action={submit} className="mt-2">
          <input type="hidden" name="rollId" value={rollId} />
          <input type="hidden" name="intent" value="remove" />
          <ConfirmButton className="hud-btn min-h-11 text-sm text-red-300" message={c.confirm} disabled={pending}>
            {c.remove}
          </ConfirmButton>
        </form>}
        {state.error && <p role="alert" className="mt-2 text-red-300">{state.error}</p>}
        {state.ok && !pending && <p role="status" className="mt-2 text-emerald-300">{state.ok === "share" ? c.shared : c.removed}</p>}
      </details>
      {canShare && <button type="button" className="inline-flex min-h-11 items-center gap-2 text-left text-sm text-amber hover:underline"
        onClick={() => openChatDraft(format(c.highlightDraft, { title }))}>
        <ChatBubbleLeftRightIcon className="size-4 shrink-0" aria-hidden />{c.highlight}
      </button>}
    </div>
  );
}
