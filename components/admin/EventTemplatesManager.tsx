"use client";

import { startTransition, useActionState, useEffect, useMemo, useState } from "react";
import { PencilSquareIcon, PlusIcon, TrashIcon } from "@heroicons/react/24/outline";

import { Badge } from "@/components/ui/Badge";
import { Field } from "@/components/ui/Field";
import { Input } from "@/components/ui/Input";
import { Select } from "@/components/ui/Select";
import { Switch } from "@/components/ui/Switch";
import { Textarea } from "@/components/ui/Textarea";
import { ConfirmButton } from "@/components/admin/ConfirmButton";
import { EntryDescription } from "@/components/iee/EntryDescription";
import { DebugError } from "@/components/ui/DebugError";
import { useActionToast } from "@/components/ui/toast";
import { IeeFilterBar, type ChipGroup } from "@/components/admin/IeeFilterBar";
import { useI18n } from "@/lib/i18n/client";
import { format } from "@/lib/i18n/format";
import { availableIdeaKey, CHALLENGE_IDEAS } from "./challenge-ideas";
import {
  createEventTemplateAction,
  deleteEventTemplateAction,
  toggleEventTemplateAction,
  updateEventTemplateAction,
} from "@/lib/modules/iee/actions";

export type EventTemplateRow = {
  id: string;
  key: string;
  title: string;
  descriptionMd: string;
  reward: { points?: number; itemKey?: string; effectKey?: string };
  requiresProof: boolean;
  defaultDeadlineHours: number | null;
  isActive: boolean;
};

export type CatalogOption = { key: string; label: string };

type Draft = Pick<EventTemplateRow, "key" | "title" | "descriptionMd" | "reward">;
type Editor = { kind: "new"; draft?: Draft } | { kind: "edit"; template: EventTemplateRow };

/**
 * Event template CRUD.
 *
 * The reward is edited as three visual fields (points / item / effect), never
 * as a JSON textarea — `docs/DESIGN.md` §1.4. Item and effect come from the
 * library, so an unknown key cannot be typed in at all.
 */
export function EventTemplatesManager({
  templates,
  items,
  effects,
  usage,
}: {
  templates: EventTemplateRow[];
  items: CatalogOption[];
  effects: CatalogOption[];
  usage: Record<string, number>;
}) {
  const { t } = useI18n();
  const a = t.iee.admin;
  const e = a.events;
  const [editor, setEditor] = useState<Editor | null>(null);

  // Event templates are the one IEE list that is admin-authored and unbounded,
  // so this is where a filter earns its keep rather than merely being present.
  const [query, setQuery] = useState("");
  const [status, setStatus] = useState("all");

  const shown = useMemo(() => {
    const q = query.trim().toLowerCase();
    return templates.filter((tpl) => {
      if (status === "active" && !tpl.isActive) return false;
      if (status === "inactive" && tpl.isActive) return false;
      if (!q) return true;
      return (
        tpl.title.toLowerCase().includes(q) ||
        tpl.key.toLowerCase().includes(q) ||
        tpl.descriptionMd.toLowerCase().includes(q)
      );
    });
  }, [templates, query, status]);

  const groups: ChipGroup[] = [
    {
      id: "status",
      label: t.iee.admin.filters.status,
      value: status,
      onChange: setStatus,
      options: [
        { value: "active", label: e.active },
        { value: "inactive", label: e.inactive },
      ],
    },
  ];

  return (
    <div className="flex flex-col gap-6">
      <div className="hud-card p-4">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <h2 className="font-display text-lg uppercase tracking-widest text-amber">
              {e.heading}
            </h2>
            <p className="mt-1 max-w-2xl text-xs text-dim">{e.description}</p>
          </div>
          {!editor && (
            <button
              type="button"
              onClick={() => setEditor({ kind: "new" })}
              className="hud-btn hud-btn-primary inline-flex items-center gap-1.5 !px-3 !py-1.5 text-xs"
            >
              <PlusIcon className="size-3.5" aria-hidden />
              {e.create}
            </button>
          )}
        </div>
      </div>

      {editor ? (
        <div className="hud-card p-4">
          <h3 className="mb-3 font-display text-sm uppercase tracking-widest text-amber">
            {editor.kind === "edit" ? format(e.editing, { title: editor.template.title }) : e.create}
          </h3>
          <TemplateForm
            key={editor.kind === "edit" ? editor.template.id : "new"}
            editor={editor}
            items={items}
            effects={effects}
            onCreated={() => {
              setQuery("");
              setStatus("all");
              setEditor(null);
            }}
            onDone={() => setEditor(null)}
          />
        </div>
      ) : (
        <details className="hud-card p-4" open={templates.length === 0}>
          <summary className="cursor-pointer font-display text-sm uppercase tracking-wider text-amber">
            {e.ideas.heading}
          </summary>
          <p className="mt-2 max-w-2xl text-sm text-zinc-300">{e.ideas.help}</p>
          <div className="mt-3 grid gap-3 md:grid-cols-2 xl:grid-cols-3">
            {CHALLENGE_IDEAS.map(({ key, track, item }) => {
              const { title, descriptionMd } = e.ideas[key];
              const reward = items.some((option) => option.key === item) ? { itemKey: item } : { points: 1 };
              return (
                <article key={key} className="flex min-w-0 flex-col gap-2 border border-dim/25 bg-black/20 p-3 [overflow-wrap:anywhere]">
                  <div className="flex flex-wrap gap-2">
                    <Badge variant={track === "discovery" ? "sky" : track === "mastery" ? "amber" : "emerald"}>
                      {t.iee.challengeTracks[track]}
                    </Badge>
                    {key === "gg_first_move" && <Badge variant="military">{e.ideas.opening}</Badge>}
                  </div>
                  <h3 className="font-display uppercase tracking-wide text-zinc-100">{title}</h3>
                  <EntryDescription tone="dense">{descriptionMd}</EntryDescription>
                  <div className="mt-auto flex flex-wrap items-center gap-2 pt-2 text-sm text-zinc-300">
                    {a.columns.reward}
                    <RewardCells reward={reward} items={items} effects={effects} none={e.noReward} />
                  </div>
                  <button type="button" className="hud-btn min-h-11 text-sm"
                    aria-label={format(e.ideas.useTitle, { title })}
                    onClick={() => setEditor({
                      kind: "new", draft: { key: availableIdeaKey(key, templates), title, descriptionMd, reward },
                    })}>
                    {e.ideas.use}
                  </button>
                </article>
              );
            })}
          </div>
        </details>
      )}

      {templates.length > 1 && (
        <IeeFilterBar
          query={query}
          onQuery={setQuery}
          groups={groups}
          shown={shown.length}
          total={templates.length}
          onReset={() => {
            setQuery("");
            setStatus("all");
          }}
        />
      )}

      {templates.length === 0 || shown.length === 0 ? (
        <div className="hud-card p-8 text-center text-dim">
          <p className="font-mono text-sm uppercase tracking-widest">
            {templates.length === 0 ? e.empty : t.iee.admin.filters.empty}
          </p>
        </div>
      ) : (
        <div className="hud-card overflow-x-auto p-4">
          <table className="w-full min-w-[52rem] text-sm">
            <thead className="border-b border-[#3d3d34] text-left text-dim">
              <tr>
                <th className="p-2 font-display text-[11px] uppercase tracking-widest">
                  {a.columns.entry}
                </th>
                <th className="p-2 font-display text-[11px] uppercase tracking-widest">
                  {a.columns.key}
                </th>
                <th className="p-2 font-display text-[11px] uppercase tracking-widest">
                  {a.columns.reward}
                </th>
                <th className="p-2 font-display text-[11px] uppercase tracking-widest">
                  {a.columns.proof}
                </th>
                <th className="p-2 font-display text-[11px] uppercase tracking-widest">
                  {a.columns.deadline}
                </th>
                <th className="p-2 font-display text-[11px] uppercase tracking-widest">
                  {a.columns.seasons}
                </th>
                <th className="p-2 font-display text-[11px] uppercase tracking-widest">
                  {a.columns.status}
                </th>
                <th className="p-2 font-display text-[11px] uppercase tracking-widest">
                  {a.columns.actions}
                </th>
              </tr>
            </thead>
            <tbody>
              {shown.map((tpl) => (
                <tr key={tpl.id} className="border-b border-[#2a2a22] align-top">
                  <td className="p-2">
                    <div className="font-display uppercase tracking-wider text-zinc-200">
                      {tpl.title}
                    </div>
                    <EntryDescription tone="dense" className="line-clamp-2 max-w-md">
                      {tpl.descriptionMd}
                    </EntryDescription>
                  </td>
                  <td className="p-2 font-mono text-xs text-zinc-400">{tpl.key}</td>
                  <td className="p-2">
                    <RewardCells reward={tpl.reward} items={items} effects={effects} none={e.noReward} />
                  </td>
                  <td className="p-2 text-xs text-zinc-400">
                    {tpl.requiresProof ? e.proofRequired : e.proofNotRequired}
                  </td>
                  <td className="p-2 font-mono text-xs text-zinc-400">
                    {tpl.defaultDeadlineHours === null
                      ? e.noDeadline
                      : format(e.deadlineHours, { count: String(tpl.defaultDeadlineHours) })}
                  </td>
                  <td className="p-2">
                    {(usage[tpl.key] ?? 0) > 0 ? (
                      <span className="font-mono text-xs text-amber">
                        {format(a.usedInSeasons, { count: String(usage[tpl.key] ?? 0) })}
                      </span>
                    ) : (
                      <span className="font-mono text-xs text-dim">{a.usedInNone}</span>
                    )}
                  </td>
                  <td className="p-2">
                    <Badge variant={tpl.isActive ? "military" : "dim"}>
                      {tpl.isActive ? e.active : e.inactive}
                    </Badge>
                  </td>
                  <td className="p-2">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => setEditor({ kind: "edit", template: tpl })}
                        className="hud-btn inline-flex items-center gap-1 !px-2 !py-1 text-[11px]"
                        aria-label={e.edit}
                        title={e.edit}
                      >
                        <PencilSquareIcon className="size-3.5" aria-hidden />
                      </button>
                      <button
                        type="submit"
                        form={`toggle-${tpl.id}`}
                        className="hud-btn !px-2 !py-1 text-[11px]"
                      >
                        {tpl.isActive ? e.inactive : e.active}
                      </button>
                      <ConfirmButton
                        form={`delete-${tpl.id}`}
                        message={format(e.deleteConfirm, { title: tpl.title })}
                        className="hud-btn hud-btn-danger inline-flex items-center gap-1 !px-2 !py-1 text-[11px]"
                        aria-label={e.delete}
                        title={e.delete}
                      >
                        <TrashIcon className="size-3.5" aria-hidden />
                      </ConfirmButton>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>

          {/* A <form> cannot wrap <td> cells — one hidden form per row, wired
              by the `form=` attribute above (AGENTS.md §6).

              Keyed to every template rather than to the filtered set: a row
              hidden by a filter would otherwise leave its buttons pointing at
              a form id that no longer exists in the document. */}
          {templates.map((tpl) => (
            <div key={`forms-${tpl.id}`}>
              <form id={`toggle-${tpl.id}`} action={toggleEventTemplateAction}>
                <input type="hidden" name="id" value={tpl.id} />
                <input type="hidden" name="isActive" value={tpl.isActive ? "false" : "true"} />
              </form>
              <form id={`delete-${tpl.id}`} action={deleteEventTemplateAction}>
                <input type="hidden" name="id" value={tpl.id} />
              </form>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

function RewardCells({
  reward,
  items,
  effects,
  none,
}: {
  reward: EventTemplateRow["reward"];
  items: CatalogOption[];
  effects: CatalogOption[];
  none: string;
}) {
  const parts: React.ReactNode[] = [];
  if (reward.points) {
    parts.push(
      <Badge key="p" variant="amber">
        +{reward.points}
      </Badge>,
    );
  }
  if (reward.itemKey) {
    parts.push(
      <Badge key="i" variant="emerald">
        {items.find((o) => o.key === reward.itemKey)?.label ?? reward.itemKey}
      </Badge>,
    );
  }
  if (reward.effectKey) {
    parts.push(
      <Badge key="e" variant="violet">
        {effects.find((o) => o.key === reward.effectKey)?.label ?? reward.effectKey}
      </Badge>,
    );
  }
  if (parts.length === 0) return <span className="text-xs text-dim">{none}</span>;
  return <div className="flex flex-wrap gap-1">{parts}</div>;
}

function TemplateForm({
  editor,
  items,
  effects,
  onCreated,
  onDone,
}: {
  editor: Editor;
  items: CatalogOption[];
  effects: CatalogOption[];
  onCreated: () => void;
  onDone: () => void;
}) {
  const { t } = useI18n();
  const e = t.iee.admin.events;
  const f = e.fields;
  const template = editor.kind === "edit" ? editor.template : null;
  const initial = editor.kind === "edit" ? editor.template : editor.draft;
  const [requiresProof, setRequiresProof] = useState(template?.requiresProof ?? true);
  const [state, submit, pending] = useActionState(template ? updateEventTemplateAction : createEventTemplateAction, {});
  useActionToast(state);
  useEffect(() => {
    if (state.ok && !template) onCreated();
  }, [state.ok, template, onCreated]);

  return (
    <form className="flex flex-col gap-3" onSubmit={(event) => {
      // Keep the host's changes if validation fails, including any reward selects.
      event.preventDefault();
      const data = new FormData(event.currentTarget);
      startTransition(() => submit(data));
    }}>
      {template && <input type="hidden" name="id" value={template.id} />}
      <input type="hidden" name="requiresProof" value={requiresProof ? "true" : "false"} />

      <div className="grid gap-3 sm:grid-cols-2">
        {!template && (
          <Field label={f.key} hint={f.keyHint}>
            <Input name="key" defaultValue={initial?.key ?? ""} required pattern="[a-z0-9_]{3,64}" placeholder="screenshot_of_the_day" />
          </Field>
        )}
        <Field label={f.title}>
          <Input name="title" defaultValue={initial?.title ?? ""} autoFocus={editor.kind === "new" && !!editor.draft} required minLength={3} maxLength={120} />
        </Field>
      </div>

      <Field label={f.description} hint={f.descriptionHint}>
        <Textarea
          name="descriptionMd"
          defaultValue={initial?.descriptionMd ?? ""}
          required
          rows={4}
          minLength={10}
          maxLength={4000}
        />
      </Field>

      <div className="grid gap-3 sm:grid-cols-3">
        <Field label={f.rewardPoints}>
          <Input
            name="rewardPoints"
            defaultValue={initial?.reward.points ?? ""}
            type="number"
            min={0}
            max={1000}
          />
        </Field>
        <Field label={f.rewardItem}>
          <Select name="rewardItemKey" defaultValue={initial?.reward.itemKey ?? ""}>
            <option value="">{f.rewardNone}</option>
            {items.map((o) => (
              <option key={o.key} value={o.key}>
                {o.label}
              </option>
            ))}
          </Select>
        </Field>
        <Field label={f.rewardEffect}>
          <Select name="rewardEffectKey" defaultValue={initial?.reward.effectKey ?? ""}>
            <option value="">{f.rewardNone}</option>
            {effects.map((o) => (
              <option key={o.key} value={o.key}>
                {o.label}
              </option>
            ))}
          </Select>
        </Field>
      </div>

      <div className="grid items-end gap-3 sm:grid-cols-2">
        <Field label={f.deadline} hint={f.deadlineHint}>
          <Input
            name="defaultDeadlineHours"
            defaultValue={template?.defaultDeadlineHours ?? ""}
            type="number"
            min={1}
            max={8760}
          />
        </Field>
        <div className="pb-1">
          <Switch
            checked={requiresProof}
            onChange={setRequiresProof}
            label={f.requiresProof}
          />
        </div>
      </div>

      {state.error && (
        <div>
          <p role="alert" className="text-sm text-red-300">{state.error}</p>
          <DebugError debug={state.debug} title="event template" />
        </div>
      )}
      <div className="flex flex-wrap gap-2">
        <button type="submit" className="hud-btn hud-btn-primary" disabled={pending}>
          {pending ? "…" : e.save}
        </button>
        <button type="button" onClick={onDone} className="hud-btn" disabled={pending}>
          {e.cancel}
        </button>
      </div>
    </form>
  );
}
