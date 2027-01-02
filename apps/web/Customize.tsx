import { ArrowDown, ArrowUp, GripVertical, Plus } from "lucide-react";
import { type ReactNode, useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import {
  acknowledged,
  type SettingsCommand,
} from "../../packages/contracts/api.ts";
import { type Config, core } from "../../packages/contracts/config.ts";
import type { Snapshot } from "../../packages/contracts/tasks.ts";
import { api, errorMessage } from "./api.ts";
import { ColumnEditor } from "./ColumnEditor.tsx";
import { ColorPicker } from "./Controls.tsx";
import { addItem, removeItem } from "./configEdits.ts";
import { useConfirm, useUnsavedChanges } from "./Dialog.tsx";
import { FieldEditor } from "./FieldEditor.tsx";
import { LayoutEditor } from "./LayoutEditor.tsx";
import { stageLabel } from "./labels.ts";
import { PageHeader } from "./PageHeader.tsx";
import { TemplateEditor } from "./TemplateEditor.tsx";
import "./customize.css";

const tabs = {
  columns: "customize.tabs.columns",
  fields: "customize.tabs.fields",
  layouts: "customize.tabs.layouts",
  templates: "customize.tabs.templates",
};
export function Customize({
  indicator,
  onDirtyChange,
  data,
  path,
  refresh,
}: {
  indicator: ReactNode;
  onDirtyChange: (value: boolean) => void;
  data: Snapshot;
  path: string;
  refresh: () => Promise<boolean>;
}) {
  const { t: tr } = useTranslation();
  const { confirmDiscard, dialog: confirmDialog } = useConfirm();
  const [dragged, drag] = useState<number>();
  const [target, hover] = useState<number>();
  const [base, reset] = useState(data);
  const [draft, set] = useState(data.settings);
  const [tab, go] = useState<keyof Config>("columns");
  const [migrate, map] = useState<Record<string, string>>({});
  const [message, note] = useState("");
  const [busy, wait] = useState(false);
  const [saved, mark] = useState(false);
  const dirty =
    !saved && (base.settings !== draft || Object.keys(migrate).length > 0);
  useUnsavedChanges(dirty);
  useEffect(() => {
    onDirtyChange(dirty);
    return () => onDirtyChange(false);
  }, [dirty, onDirtyChange]);
  function update(change: (next: Config) => void) {
    const next = structuredClone(draft);
    change(next);
    set(next);
    note("");
    mark(false);
  }
  useEffect(() => {
    if (!dirty && base.revision !== data.revision) {
      reset(data);
      set(data.settings);
      map({});
      mark(false);
    }
  }, [dirty, data, base]);
  const stale = base.revision !== data.revision && dirty;
  async function reload() {
    if (!(await confirmDiscard(dirty))) return;
    reset(data);
    set(data.settings);
    map({});
    mark(false);
    note("");
  }
  const { columns, fields } = draft;
  const previous = (id: string) =>
    base.settings.fields.some((f) => f.id === id);
  const add = () =>
    update((next) =>
      addItem(next, tab, {
        columns: tr("customize.newStage"),
        fields: tr("customize.newField"),
        layouts: tr("customize.newLayout"),
        templates: tr("customize.newTemplate"),
      }),
    );
  const remove = (id: string) => update((next) => removeItem(next, tab, id));
  async function save() {
    if (busy || saved || stale) return;
    wait(true);
    note("");
    try {
      acknowledged.parse(
        await api(`${path}/settings`, {
          revision: base.revision,
          settings: draft,
          migrate,
        } satisfies SettingsCommand),
      );
      const refreshed = await refresh();
      mark(true);
      if (refreshed) note(tr("customize.saved"));
    } catch (e) {
      note(errorMessage(e));
    } finally {
      wait(false);
    }
  }
  return (
    <>
      <div className="custom">
        <PageHeader title={tr("customize.title")} indicator={indicator}>
          <button type="button" disabled={busy} onClick={() => void reload()}>
            {tr("customize.resetDraft")}
          </button>
          <button
            type="button"
            className="primary"
            disabled={busy || stale || saved || !dirty}
            onClick={save}
          >
            {tr("customize.saveChanges")}
          </button>
        </PageHeader>
        {stale && <p role="alert">{tr("customize.stale")}</p>}
        {message && (
          <p role={message === tr("customize.saved") ? "status" : "alert"}>
            {message}
          </p>
        )}
        <nav>
          {(Object.keys(tabs) as (keyof Config)[]).map((k) => (
            <button
              type="button"
              aria-pressed={tab === k}
              key={k}
              onClick={() => go(k)}
            >
              {tr(tabs[k])}
            </button>
          ))}
        </nav>
        <div className="line">
          <small>{tr(`customize.hints.${tab}`)}</small>
          <button type="button" disabled={busy || saved} onClick={add}>
            <Plus />
            {tr("customize.add", {
              kind: tr(`customize.addKinds.${tab}`),
            })}
          </button>
        </div>
        <fieldset disabled={busy || saved}>
          {base.settings.columns
            .filter(
              (c) =>
                !columns.some((v) => v.id === c.id) &&
                data.tasks.some((t) => t.status === c.id),
            )
            .map((c) => (
              <label key={c.id}>
                {tr("customize.moveTasksFrom", { name: stageLabel(c, tr) })}
                <select
                  value={migrate[c.id] ?? ""}
                  onChange={(e) => map({ ...migrate, [c.id]: e.target.value })}
                >
                  <option value="">{tr("customize.chooseReplacement")}</option>
                  {columns
                    .filter((v) => v.complete === c.complete)
                    .map((v) => (
                      <option key={v.id} value={v.id}>
                        {stageLabel(v, tr)}
                      </option>
                    ))}
                </select>
              </label>
            ))}
          {draft[tab].map((item, i) => {
            const c = columns[i],
              f = fields[i];
            return (
              <fieldset
                aria-label={item.name}
                className="entry"
                key={item.id}
                data-target={target === i}
                onDragOver={(e) => {
                  if (
                    tab === "columns" &&
                    dragged !== undefined &&
                    !busy &&
                    !saved
                  ) {
                    e.preventDefault();
                    hover(i);
                  }
                }}
                onDrop={(e) => {
                  e.preventDefault();
                  if (
                    !busy &&
                    !saved &&
                    tab === "columns" &&
                    dragged !== undefined &&
                    dragged !== i
                  )
                    update((n) => {
                      n.columns.splice(i, 0, ...n.columns.splice(dragged, 1));
                    });
                  drag(undefined);
                  hover(undefined);
                }}
              >
                <div className="line">
                  {tab === "columns" && (
                    <>
                      <button
                        type="button"
                        className="stage-grip"
                        draggable={!busy && !saved}
                        title={tr("ui.reorder", { name: stageLabel(c, tr) })}
                        aria-label={tr("ui.reorder", {
                          name: stageLabel(c, tr),
                        })}
                        onDragStart={(e) => {
                          e.dataTransfer.setData("text/plain", c.name);
                          drag(i);
                        }}
                        onDragEnd={() => {
                          drag(undefined);
                          hover(undefined);
                        }}
                        onClick={() =>
                          document.getElementById(`stage-${i}`)?.focus()
                        }
                      >
                        <GripVertical />
                      </button>
                      <ColorPicker
                        value={c.color}
                        change={(color) =>
                          update((n) => {
                            n.columns[i].color = color;
                          })
                        }
                      />
                    </>
                  )}
                  <input
                    id={`stage-${i}`}
                    aria-label={tr("customize.name")}
                    value={tab === "columns" ? stageLabel(c, tr) : item.name}
                    maxLength={64}
                    onChange={(e) =>
                      update((n) => (n[tab][i].name = e.target.value))
                    }
                  />
                  {tab === "columns" && (
                    <>
                      {[-1, 1].map((d) => (
                        <button
                          type="button"
                          key={d}
                          aria-label={
                            d < 0
                              ? tr("customize.moveUp")
                              : tr("customize.moveDown")
                          }
                          disabled={!columns[i + d]}
                          onClick={() =>
                            update((n) => {
                              const list = n.columns;
                              list.splice(i + d, 0, ...list.splice(i, 1));
                            })
                          }
                        >
                          {d < 0 ? <ArrowUp /> : <ArrowDown />}
                        </button>
                      ))}
                      <small>
                        {core.includes(c.id)
                          ? stageLabel(c, tr)
                          : c.complete
                            ? tr("customize.complete")
                            : tr("customize.working")}
                      </small>
                    </>
                  )}
                  {tab === "fields" && previous(f.id) ? (
                    <button
                      type="button"
                      onClick={() =>
                        update((n) => (n.fields[i].archived = !f.archived))
                      }
                    >
                      {f.archived
                        ? tr("customize.restore")
                        : tr("customize.archive")}
                    </button>
                  ) : (
                    !core.includes(item.id) && (
                      <button type="button" onClick={() => remove(item.id)}>
                        {tr("customize.remove")}
                      </button>
                    )
                  )}
                </div>
                {tab === "columns" && (
                  <ColumnEditor
                    draft={draft}
                    i={i}
                    update={update}
                    base={base}
                  />
                )}
                {tab === "fields" && (
                  <FieldEditor
                    draft={draft}
                    i={i}
                    update={update}
                    previous={previous}
                  />
                )}
                {tab === "layouts" && (
                  <LayoutEditor draft={draft} i={i} update={update} />
                )}
                {tab === "templates" && (
                  <TemplateEditor draft={draft} i={i} update={update} />
                )}{" "}
              </fieldset>
            );
          })}
        </fieldset>
      </div>
      {confirmDialog}
    </>
  );
}
