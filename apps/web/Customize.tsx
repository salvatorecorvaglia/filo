import { ArrowDown, ArrowUp, Plus } from "lucide-react";
import { useEffect, useState } from "react";
import {
  type Config,
  core,
  type Field,
  kinds,
  options,
} from "../../packages/contracts/config.ts";
import {
  priorities,
  type Snapshot,
  type Task,
} from "../../packages/contracts/tasks.ts";
import { api, errorMessage } from "./api.ts";
import { canDiscard, useUnsavedChanges } from "./Dialog.tsx";
import "./customize.css";

const tabs = {
  columns: "Workflow",
  fields: "Fields",
  layouts: "Board layouts",
  templates: "Templates",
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
  function add() {
    const id = crypto.randomUUID();
    update((next) => {
      switch (tab) {
        case "columns":
          next.columns.push({
            id,
            name: "New stage",
            color: "#7569dc",
            complete: false,
            blocked: [],
            limit: 0,
          });
          break;
        case "fields":
          next.fields.push({
            id,
            name: "New field",
            kind: "Text",
            options: "",
            required: false,
            archived: false,
          });
          break;
        case "layouts":
          next.layouts.push({
            id,
            name: "New layout",
            group: "None",
            visible: columns.map((c) => c.id),
            priority: "All",
            show: [],
            compact: false,
            mine: false,
          });
          break;
        case "templates":
          next.templates.push({
            id,
            name: "New template",
            status: "Ready",
            priority: "Medium",
            title: "",
            description: "",
            labels: "",
          });
      }
    });
  }
  function remove(id: string) {
    update((next) => {
      next[tab].splice(
        next[tab].findIndex((x) => x.id === id),
        1,
      );
      if (tab === "columns") {
        for (const c of next.columns)
          c.blocked = c.blocked.filter((v) => v !== id);
        for (const l of next.layouts)
          l.visible = l.visible.filter((v) => v !== id);
        for (const t of next.templates) if (t.status === id) t.status = "Ready";
      }
      if (tab === "fields")
        for (const l of next.layouts) l.show = l.show.filter((v) => v !== id);
    });
  }
  async function save() {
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
      note("Settings saved.");
    } catch (e) {
      note(errorMessage(e));
    } finally {
      wait(false);
    }
  }
  return (
    <div className="custom">
      <div className="top">
        <h1>Customize project</h1>
        <button type="button" onClick={reload}>
          Reset draft
        </button>
        <button
          type="button"
          className="primary"
          disabled={busy || stale || saved}
          onClick={save}
        >
          Save changes
        </button>
      </div>
      {stale && (
        <p role="alert">
          Settings changed elsewhere. Reset draft to load the latest version.
        </p>
      )}
      {message && (
        <p role={message === "Settings saved." ? "status" : "alert"}>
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
            {tabs[k]}
          </button>
        ))}
      </nav>
      <div className="line">
        <small>
          {
            {
              columns:
                "Drag rules apply to ordinary task moves. Sprint planning can still return work to Backlog or Ready.",
              fields:
                "Archive fields to preserve their values. Field types are fixed after saving.",
              layouts:
                "Layouts are shared across this project. Each teammate chooses their own view.",
              templates:
                "Start a task from a preset, then edit its details before creating it.",
            }[tab]
          }
        </small>
        <button type="button" onClick={add}>
          <Plus />
          Add{" "}
          {
            {
              columns: "stage",
              fields: "field",
              layouts: "layout",
              templates: "template",
            }[tab]
          }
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
              Move tasks from {c.name} to
              <select
                value={migrate[c.id] ?? ""}
                onChange={(e) => map({ ...migrate, [c.id]: e.target.value })}
              >
                <option value="">Choose replacement</option>
                {columns
                  .filter((v) => v.complete === c.complete)
                  .map((v) => (
                    <option key={v.id} value={v.id}>
                      {v.name}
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
                    aria-label="Color"
                    type="color"
                    value={c.color}
                    onChange={(e) =>
                      update((n) => (n.columns[i].color = e.target.value))
                    }
                  />
                )}
                <input
                  aria-label="Name"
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
                        aria-label={d < 0 ? "Move up" : "Move down"}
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
                        ? c.id
                        : c.complete
                          ? "Complete"
                          : "Working"}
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
                    {f.archived ? "Restore" : "Archive"}
                  </button>
                ) : (
                  !core.includes(item.id) && (
                    <button type="button" onClick={() => remove(item.id)}>
                      Remove
                    </button>
                  )
                )}
              </div>
              {tab === "columns" && (
                <details>
                  <summary>Transitions and limits</summary>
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
                      Counts as completed
                    </label>
                  )}
                  {!["Ready", "Backlog", "Done"].includes(c.id) && (
                    <label>
                      WIP limit · 0 for unlimited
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
                  <small>Allow moves to</small>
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
                          {v.name}
                        </label>
                      ))}
                  </div>
                </details>
              )}
              {tab === "fields" && (
                <div className="line">
                  <select
                    aria-label="Field type"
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
                      <option key={k}>{k}</option>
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
                    Required
                  </label>
                  {f.kind.includes("elect") && (
                    <input
                      aria-label="Options"
                      placeholder="Comma-separated choices"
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
                      Group cards by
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
                          <option key={v}>{v}</option>
                        ))}
                      </select>
                    </label>
                    <label>
                      Priority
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
                          <option key={v}>{v}</option>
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
                      Assigned to me
                    </label>
                    <label>
                      <input
                        type="checkbox"
                        checked={l.compact}
                        onChange={() =>
                          update((n) => (n.layouts[i].compact = !l.compact))
                        }
                      />
                      Compact cards
                    </label>
                  </div>
                  <small>Visible columns</small>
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
                        {v.name}
                      </label>
                    ))}
                  </div>
                  {fields.some((v) => !v.archived) && (
                    <>
                      <small>Show on cards</small>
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
                    Task title
                    <input
                      value={t.title}
                      onChange={(e) =>
                        update((n) => (n.templates[i].title = e.target.value))
                      }
                    />
                  </label>
                  <label>
                    Description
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
                      Initial status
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
                            {v.name}
                          </option>
                        ))}
                      </select>
                    </label>
                    <label>
                      Priority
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
                          <option key={v}>{v}</option>
                        ))}
                      </select>
                    </label>
                  </div>
                  <label>
                    Labels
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
export function ExtraFields({ data, task }: { data: Snapshot; task: Task }) {
  return data.settings.fields
    .filter((f) => !f.archived)
    .map((f) => {
      const value = task.extras[f.id];
      const props = { id: f.id, name: f.id, required: f.required };
      return (
        <label key={f.id} htmlFor={f.id}>
          {f.name}
          {f.required ? " *" : ""}
          {f.kind === "Checkbox" ? (
            <input
              {...props}
              type="checkbox"
              value="true"
              defaultChecked={value === "true"}
            />
          ) : f.kind === "Member" || f.kind.includes("elect") ? (
            <select
              {...props}
              multiple={f.kind === "Multi-select"}
              defaultValue={value ?? (f.kind === "Multi-select" ? [] : "")}
            >
              {f.kind !== "Multi-select" && <option value="">Choose…</option>}
              {f.kind === "Member"
                ? data.people.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.name}
                    </option>
                  ))
                : options(f).map((o) => <option key={o}>{o}</option>)}
            </select>
          ) : (
            <input
              {...props}
              type={f.kind.toLowerCase()}
              step="any"
              defaultValue={value ?? ""}
            />
          )}
        </label>
      );
    });
}
