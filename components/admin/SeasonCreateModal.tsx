"use client";

import { startTransition, useActionState, useCallback, useEffect, useState } from "react";
import { PlusIcon, RocketLaunchIcon, XMarkIcon } from "@heroicons/react/24/outline";

import { createSeasonAction } from "@/lib/modules/season/actions/seasons";
import { LONG_RUN_PRESET } from "@/lib/modules/season/long-run";
import { SHORT_RUN_PRESET } from "@/lib/modules/season/short-run";
import { useI18n } from "@/lib/i18n/client";
import { Modal } from "@/components/ui/Modal";
import { Field } from "@/components/ui/Field";
import { Select } from "@/components/ui/Select";
import { Switch } from "@/components/ui/Switch";
import { DebugError } from "@/components/ui/DebugError";
import { useActionToast } from "@/components/ui/toast";
import { SeasonSlugFields } from "@/components/admin/SeasonSlugFields";
import { BoardRouteEditor } from "./BoardRouteEditor";
import { routeFromTemplate } from "@/lib/engine/board/route";
import type { BoardRoute, BoardVisualTheme } from "@/lib/engine/types/board";
import { DEFAULT_SEASON_CONFIG } from "@/lib/engine/config/defaults";
import { resolveBoardTheme } from "@/lib/engine/config/board-theme";

type SeasonOption = { id: string; title: string; slug: string; cells?: number; route?: BoardRoute; visualTheme?: BoardVisualTheme };
type RunPreset = "long" | "standard" | "short";

/**
 * "New season" flow in a HUD modal: title + auto-transliterated slug live,
 * optional board cloning, server-side validation with inline errors.
 * Closes automatically on success (the list below revalidates).
 */
export function SeasonCreateModal({ seasons }: { seasons: SeasonOption[] }) {
  const { t } = useI18n();
  const [open, setOpen] = useState(false);
  const close = useCallback(() => setOpen(false), []);

  return (
    <>
      <button
        type="button"
        onClick={() => setOpen(true)}
        className="hud-btn hud-btn-primary inline-flex items-center gap-2 !py-2"
      >
        <PlusIcon className="size-4" aria-hidden />
        {t.admin.overview.newSeason}
      </button>

      <Modal open={open} onClose={close} panelClassName="max-w-3xl" labelledBy={t.admin.overview.newSeason}>
        <CreateSeasonForm seasons={seasons} close={close} />
      </Modal>
    </>
  );
}

function CreateSeasonForm({ seasons, close }: { seasons: SeasonOption[]; close: () => void }) {
  const { t } = useI18n();
  const [state, formAction, pending] = useActionState(createSeasonAction, {});
  const [cloneId, setCloneId] = useState("");
  const [preset, setPreset] = useState<RunPreset>("long");
  const [shortRunBypasses, setShortRunBypasses] = useState(false);
  const [routeEdit, setRouteEdit] = useState<BoardRoute>();
  const [themeEdit, setThemeEdit] = useState<BoardVisualTheme>();
  const source = seasons.find((season) => season.id === cloneId);
  const copy = t.admin.createSeason;
  const longRun = !source && preset === "long";
  const shortRun = !source && preset === "short";
  const route = routeEdit ?? (source ? source.route : routeFromTemplate("trail"));
  const visualTheme = themeEdit ?? source?.visualTheme ?? (longRun ? LONG_RUN_PRESET.board.visualTheme : "auto");
  const boardSize = source?.cells ?? (longRun ? LONG_RUN_PRESET.board.size :
    shortRun ? SHORT_RUN_PRESET.board.size : DEFAULT_SEASON_CONFIG.board.size);
  useActionToast(state);
  useEffect(() => {
    if (!state.ok) return;
    const timer = window.setTimeout(close, 900);
    return () => window.clearTimeout(timer);
  }, [state, close]);
  return (
    <>
      <div className="flex items-start justify-between gap-4">
        <div className="flex min-w-0 gap-3">
          <span className="inline-flex size-10 shrink-0 items-center justify-center border border-amber/40 bg-amber/10 text-amber shadow-[0_0_14px_rgba(251,191,36,0.18)] [clip-path:polygon(4px_0,100%_0,100%_calc(100%-4px),calc(100%-4px)_100%,0_100%,0_4px)]">
            <RocketLaunchIcon className="size-5" aria-hidden />
          </span>
          <div className="min-w-0">
            <h2 className="font-display text-xl uppercase tracking-wider leading-none text-zinc-100">
              {t.admin.overview.newSeason}
            </h2>
          </div>
        </div>
        <button
          type="button"
          onClick={close}
          className="hud-btn !p-2 !text-dim hover:!text-amber"
          aria-label={t.core.common.cancel}
        >
          <XMarkIcon className="size-4" />
        </button>
      </div>

      <div className="hazard-tape my-4 opacity-70" aria-hidden />

      <form onSubmit={(event) => {
        event.preventDefault();
        const data = new FormData(event.currentTarget);
        startTransition(() => formAction(data));
      }} className="flex flex-col gap-4">
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <SeasonSlugFields />
          <Field label={t.admin.createSeason.cloneLabel} className="sm:col-span-2">
            <Select name="cloneFrom" value={cloneId} onChange={(event) => {
              setCloneId(event.target.value);
              setPreset("long");
              setShortRunBypasses(false);
              setRouteEdit(undefined);
              setThemeEdit(undefined);
            }}>
              <option value="">{t.admin.createSeason.noCloneOption}</option>
              {seasons.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.title} — {s.slug}
                </option>
              ))}
            </Select>
          </Field>
        </div>
        {!cloneId && (
          <div className="space-y-2">
            <Field label={copy.preset}>
              <Select value={preset} aria-label={copy.preset} onChange={(event) => {
                setPreset(event.target.value as RunPreset);
                setShortRunBypasses(false);
              }}>
                <option value="long">{copy.longRun}</option>
                <option value="standard">{copy.standardRun}</option>
                <option value="short">{copy.shortRun}</option>
              </Select>
            </Field>
            <p className="text-sm leading-snug text-zinc-300" aria-live="polite">
              {longRun ? copy.longRunHint : shortRun ? copy.shortRunHint : copy.standardRunHint}
            </p>
            {longRun && <input type="hidden" name="longRun" value="1" />}
          </div>
        )}
        {!cloneId && shortRun && (
          <div className="border-l-2 border-amber/50 pl-4">
            <input type="hidden" name="shortRun" value="1" />
            <Switch
              checked={shortRunBypasses}
              onChange={setShortRunBypasses}
              label={t.admin.createSeason.shortRunBypasses}
              description={t.admin.createSeason.shortRunBypassesHint}
            />
            {shortRunBypasses && <input type="hidden" name="shortRunBypasses" value="1" />}
          </div>
        )}
        <BoardRouteEditor route={route} visualTheme={visualTheme} automaticTheme={resolveBoardTheme(DEFAULT_SEASON_CONFIG)}
          boardSize={boardSize}
          onRouteChange={setRouteEdit} onThemeChange={setThemeEdit} />
        {(!source || routeEdit) && route && <input type="hidden" name="board_route" value={JSON.stringify(route)} />}
        {(!source || themeEdit) && <input type="hidden" name="board_visualTheme" value={visualTheme} />}

        {state?.error && (
          <div className="border border-danger/30 bg-danger/10 p-3 [clip-path:polygon(4px_0,100%_0,100%_calc(100%-4px),calc(100%-4px)_100%,0_100%,0_4px)]">
            <p className="text-sm text-red-300" role="alert">
              {state.error}
            </p>
            <DebugError debug={state.debug} title="new season" />
          </div>
        )}
        {state?.ok && (
          <div className="border border-emerald-800 bg-emerald-950/30 p-3 [clip-path:polygon(4px_0,100%_0,100%_calc(100%-4px),calc(100%-4px)_100%,0_100%,0_4px)]">
            <p className="text-sm text-emerald-300">{state.ok}</p>
          </div>
        )}

        <div className="flex justify-end gap-2 pt-2">
          <button type="button" onClick={close} className="hud-btn">
            {t.core.common.cancel}
          </button>
          <button type="submit" disabled={pending} className="hud-btn hud-btn-primary inline-flex min-w-28 items-center justify-center gap-2">
            {pending ? (
              "…"
            ) : (
              <>
                <PlusIcon className="size-4" aria-hidden />
                {t.core.common.create}
              </>
            )}
          </button>
        </div>
      </form>
    </>
  );
}
