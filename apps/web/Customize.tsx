import { ArrowDown, ArrowUp, Plus } from "lucide-react";
import { useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import {
  type Config,
  core,
  type Field,
  kinds,
} from "../../packages/contracts/config.ts";
import { priorities, type Snapshot } from "../../packages/contracts/tasks.ts";
import { api, errorMessage } from "./api.ts";
import { addItem, removeItem } from "./configEdits.ts";
import { canDiscard, useUnsavedChanges } from "./Dialog.tsx";
import { stageLabel } from "./labels.ts";
import "./customize.css";

const tabs = {
  columns: "customize.tabs.columns",
  fields: "customize.tabs.fields",
  layouts: "customize.tabs.layouts",
  templates: "customize.tabs.templates",
};
function toggle(ids: string[], id: string) {
  return ids.includes(id) ? ids.filter((i) => i !== id) : [...ids, id];
}
export function Customize({
  onDirtyChange,
  data,
  path,
  refresh,
}: {
  onDirtyChange: (value: boolean) => void;
  data: Snapshot;
  path: string;
  refresh: () => Promise<void>;
}) {
  const { t: tr } = useTranslation();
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
    if (saved && base.revision !== data.revision) {
      reset(data);
      set(data.settings);
      map({});
      mark(false);
    }
  }, [saved, data, base]);
  const stale = base.revision !== data.revision && !saved;
  function reload() {
    if (!canDiscard(dirty)) return;
    reset(data);
    set(data.settings);
    map({});
    mark(false);
    note("");
  }
  const { columns, fields, layouts, templates } = draft;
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
      await api(`${path}/settings`, {
        revision: base.revision,
        settings: draft,
        migrate,
      });
      await refresh();
      mark(true);
      note(tr("customize.saved"));
    } catch (e) {
      note(errorMessage(e));
    } finally {
      wait(false);
    }
  }
  return (
    <div className="custom">
      <div className="top">
        <h1>{tr("customize.title")}</h1>
        <button type="button" disabled={busy} onClick={reload}>
          {tr("customize.resetDraft")}
        </button>
        <button
          type="button"
          className="primary"
          disabled={busy || stale || saved}
          onClick={save}
        >
          {tr("customize.saveChanges")}
        </button>
      </div>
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
            f = fields[i],
            l = layouts[i],
            t = templates[i];
          return (
            <div className="entry" key={item.id}>
              <div className="line">
                {tab === "columns" && (
                  <input
                    aria-label={tr("customize.color")}
                    type="color"
                    value={c.color}
                    onChange={(e) =>
                      update((n) => (n.columns[i].color = e.target.value))
                    }
                  />
                )}
                <input
                  aria-label={tr("customize.name")}
                  value={item.name}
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
                <details>
                  <summary>{tr("customize.transitions")}</summary>
                  {!core.includes(c.id) && (
                    <label>
                      <input
                        type="checkbox"
                        checked={c.complete}
                        disabled={base.settings.columns.some(
                          (x) => x.id === c.id,
                        )}
                        onChange={() =>
                          update((n) => (n.columns[i].complete = !c.complete))
                        }
                      />
                      {tr("customize.countsComplete")}
                    </label>
                  )}
                  {!["Ready", "Backlog", "Done"].includes(c.id) && (
                    <label>
                      {tr("customize.wipLimit")}
                      <input
                        type="number"
                        min={0}
                        max={999}
                        value={c.limit}
                        onChange={(e) =>
                          update(
                            (n) =>
                              (n.columns[i].limit = Number(e.target.value)),
                          )
                        }
                      />
                    </label>
                  )}
                  <small>{tr("customize.allowMoves")}</small>
                  <div className="line">
                    {columns
                      .filter((v) => v !== c)
                      .map((v) => (
                        <label key={v.id}>
                          <input
                            type="checkbox"
                            checked={!c.blocked.includes(v.id)}
                            onChange={() =>
                              update(
                                (n) =>
                                  (n.columns[i].blocked = toggle(
                                    c.blocked,
                                    v.id,
                                  )),
                              )
                            }
                          />
                          {stageLabel(v, tr)}
                        </label>
                      ))}
                  </div>
                </details>
              )}
              {tab === "fields" && (
                <div className="line">
                  <select
                    aria-label={tr("customize.fieldType")}
                    disabled={previous(f.id)}
                    value={f.kind}
                    onChange={(e) =>
                      update(
                        (n) =>
                          (n.fields[i].kind = e.target.value as Field["kind"]),
                      )
                    }
                  >
                    {kinds.map((k) => (
                      <option key={k} value={k}>
                        {tr(`enums.kind.${k}`, { defaultValue: k })}
                      </option>
                    ))}
                  </select>
                  <label>
                    <input
                      type="checkbox"
                      checked={f.required}
                      onChange={() =>
                        update((n) => (n.fields[i].required = !f.required))
                      }
                    />
                    {tr("customize.required")}
                  </label>
                  {f.kind.includes("elect") && (
                    <input
                      aria-label={tr("customize.optionsAria")}
                      placeholder={tr("customize.optionsPlaceholder")}
                      value={f.options}
                      onChange={(e) =>
                        update((n) => (n.fields[i].options = e.target.value))
                      }
                    />
                  )}
                </div>
              )}
              {tab === "layouts" && (
                <>
                  <div className="pair">
                    <label>
                      {tr("customize.groupCards")}
                      <select
                        value={l.group}
                        onChange={(e) =>
                          update(
                            (n) =>
                              (n.layouts[i].group = e.target
                                .value as typeof l.group),
                          )
                        }
                      >
                        {["None", "Priority", "Assignee"].map((v) => (
                          <option key={v} value={v}>
                            {tr(`enums.group.${v}`, { defaultValue: v })}
                          </option>
                        ))}
                      </select>
                    </label>
                    <label>
                      {tr("customize.priority")}
                      <select
                        value={l.priority}
                        onChange={(e) =>
                          update(
                            (n) =>
                              (n.layouts[i].priority = e.target
                                .value as typeof l.priority),
                          )
                        }
                      >
                        {["All", ...priorities].map((v) => (
                          <option key={v} value={v}>
                            {v === "All"
                              ? tr("enums.priority.all")
                              : tr(`enums.priority.${v.toLowerCase()}`, {
                                  defaultValue: v,
                                })}
                          </option>
                        ))}
                      </select>
                    </label>
                  </div>
                  <div className="line">
                    <label>
                      <input
                        type="checkbox"
                        checked={l.mine}
                        onChange={() =>
                          update((n) => (n.layouts[i].mine = !l.mine))
                        }
                      />
                      {tr("customize.assignedToMe")}
                    </label>
                    <label>
                      <input
                        type="checkbox"
                        checked={l.compact}
                        onChange={() =>
                          update((n) => (n.layouts[i].compact = !l.compact))
                        }
                      />
                      {tr("customize.compactCards")}
                    </label>
                  </div>
                  <small>{tr("customize.visibleColumns")}</small>
                  <div className="line">
                    {columns.map((v) => (
                      <label key={v.id}>
                        <input
                          type="checkbox"
                          checked={l.visible.includes(v.id)}
                          onChange={() =>
                            update(
                              (n) =>
                                (n.layouts[i].visible = toggle(
                                  l.visible,
                                  v.id,
                                )),
                            )
                          }
                        />
                        {stageLabel(v, tr)}
                      </label>
                    ))}
                  </div>
                  {fields.some((v) => !v.archived) && (
                    <>
                      <small>{tr("customize.showOnCards")}</small>
                      <div className="line">
                        {fields
                          .filter((v) => !v.archived)
                          .map((v) => (
                            <label key={v.id}>
                              <input
                                type="checkbox"
                                checked={l.show.includes(v.id)}
                                onChange={() =>
                                  update(
                                    (n) =>
                                      (n.layouts[i].show = toggle(
                                        l.show,
                                        v.id,
                                      )),
                                  )
                                }
                              />
                              {v.name}
                            </label>
                          ))}
                      </div>
                    </>
                  )}
                </>
              )}
              {tab === "templates" && (
                <>
                  <label>
                    {tr("customize.taskTitle")}
                    <input
                      value={t.title}
                      onChange={(e) =>
                        update((n) => (n.templates[i].title = e.target.value))
                      }
                    />
                  </label>
                  <label>
                    {tr("customize.description")}
                    <textarea
                      value={t.description}
                      onChange={(e) =>
                        update(
                          (n) => (n.templates[i].description = e.target.value),
                        )
                      }
                    />
                  </label>
                  <div className="pair">
                    <label>
                      {tr("customize.initialStatus")}
                      <select
                        value={t.status}
                        onChange={(e) =>
                          update(
                            (n) => (n.templates[i].status = e.target.value),
                          )
                        }
                      >
                        {columns.map((v) => (
                          <option key={v.id} value={v.id}>
                            {stageLabel(v, tr)}
                          </option>
                        ))}
                      </select>
                    </label>
                    <label>
                      {tr("customize.priority")}
                      <select
                        value={t.priority}
                        onChange={(e) =>
                          update(
                            (n) =>
                              (n.templates[i].priority = e.target
                                .value as typeof t.priority),
                          )
                        }
                      >
                        {priorities.map((v) => (
                          <option key={v} value={v}>
                            {tr(`enums.priority.${v.toLowerCase()}`, {
                              defaultValue: v,
                            })}
                          </option>
                        ))}
                      </select>
                    </label>
                  </div>
                  <label>
                    {tr("customize.labels")}
                    <input
                      value={t.labels}
                      onChange={(e) =>
                        update((n) => (n.templates[i].labels = e.target.value))
                      }
                    />
                  </label>
                </>
              )}
            </div>
          );
        })}
      </fieldset>
    </div>
  );
}
