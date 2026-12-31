import { ArrowDown, ArrowUp } from "lucide-react";
import { memo, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { assignmentLimit } from "../../packages/contracts/api.ts";
import { allowed } from "../../packages/contracts/config.ts";
import type { Snapshot, Task } from "../../packages/contracts/tasks.ts";
import { localeFor, priorityLabel, stageLabel } from "./labels.ts";
import type { PlanningProps as Props } from "./planningTypes.ts";

type ListActions = {
  open: (task: Task) => void;
  move: (task: Task, before: number | null, status?: Task["status"]) => void;
  backlog: boolean;
  locked: boolean;
};
function listIndex(
  data: Snapshot,
  backlog: boolean,
  tr: ReturnType<typeof useTranslation>["t"],
) {
  const ordered = backlog
    ? data.tasks.filter((t) => !t.archived && t.status === "Backlog")
    : [];
  const positions = new Map(ordered.map((t, i) => [t.num, i]));
  const stages = new Map(
    data.settings.columns.map((c) => [c.id, stageLabel(c, tr)]),
  );
  const sprints = new Map(data.sprints.map((s) => [s.id, s.name]));
  const people = new Map(data.people.map((p) => [p.id, p.name]));

  const options = new Map(
    data.settings.columns.map((source) => [
      source.id,
      data.settings.columns.map((stage) => (
        <option
          key={stage.id}
          value={stage.id}
          disabled={!allowed(data.settings, source.id, stage.id)}
        >
          {stages.get(stage.id)}
        </option>
      )),
    ]),
  );
  return { ordered, positions, stages, sprints, people, options };
}
export function TaskList({
  data,
  lead,
  busy,
  send,
  tasks,
  open,
  move,
  backlog,
  locked,
  emptyMessage,
}: Props & ListActions & { tasks: Task[]; emptyMessage?: string }) {
  const { t: tr } = useTranslation();
  const list = useRef<HTMLDivElement>(null);
  const [selected, select] = useState<Task[]>([]);
  const versions = useMemo(
    () => new Map(tasks.map((t) => [t.num, t.version])),
    [tasks],
  );
  // Hidden or changed tasks must not rejoin a later bulk action.
  useEffect(() => {
    select((previous) => {
      const visible = previous.filter((t) => versions.get(t.num) === t.version);
      return visible.length === previous.length ? previous : visible;
    });
  }, [versions]);
  const items = selected.filter((t) => versions.get(t.num) === t.version);
  const checked = new Set(items.map((t) => t.num));
  const index = useMemo(
    () => listIndex(data, backlog, tr),
    [data, backlog, tr],
  );
  const toggle = useCallback(
    (task: Task, on: boolean) => {
      select((previous) => {
        const current = previous.filter(
          (t) => versions.get(t.num) === t.version && t.num !== task.num,
        );
        return on && current.length < assignmentLimit
          ? [...current, task]
          : current;
      });
    },
    [versions],
  );
  return (
    <div className="tasklist" ref={list}>
      {lead && !locked && items.length > 0 && (
        <form
          className="line"
          onSubmit={async (e) => {
            e.preventDefault();
            if (
              await send({
                type: "assign",
                items: items.map(({ num, version }) => ({ num, version })),
                to: Number(new FormData(e.currentTarget).get("to")) || null,
              })
            )
              select([]);
          }}
        >
          <b aria-live="polite">
            {tr("list.selected", { count: items.length })}
            {items.length === assignmentLimit ? tr("list.limitReached") : ""}
          </b>

          <button
            type="button"
            disabled={busy}
            onClick={() => {
              select([]);
              list.current
                ?.querySelector<HTMLInputElement>(
                  'input[type="checkbox"]:checked',
                )
                ?.focus();
            }}
          >
            {tr("list.clearSelection")}
          </button>
          <select
            name="to"
            aria-label={tr("list.destination")}
            required
            defaultValue=""
          >
            <option value="" disabled>
              {tr("list.chooseDestination")}
            </option>
            <option value="0">{index.stages.get("Backlog")}</option>
            {data.sprints
              .filter((s) => s.state !== "closed")
              .map((s) => (
                <option key={s.id} value={s.id}>
                  {s.name}
                </option>
              ))}
          </select>
          <button type="submit" disabled={busy}>
            {tr("list.moveSelected")}
          </button>
        </form>
      )}
      {!tasks.length && emptyMessage && (
        <div role="status" className="summary result-notice">
          {emptyMessage}
        </div>
      )}
      {tasks.map((t) => (
        <TaskRow
          key={t.num}
          t={t}
          code={data.code}
          index={index}
          lead={lead}
          locked={locked}
          backlog={backlog}
          busy={busy}
          open={open}
          move={move}
          checked={checked.has(t.num)}
          atLimit={items.length >= assignmentLimit}
          toggle={toggle}
        />
      ))}
    </div>
  );
}

const TaskRow = memo(function TaskRow({
  t,
  code,
  index,
  lead,
  locked,
  backlog,
  busy,
  open,
  move,
  checked,
  atLimit,
  toggle,
}: ListActions & {
  t: Task;
  code: string;
  index: ReturnType<typeof listIndex>;
  lead: boolean;
  busy: boolean;
  checked: boolean;
  atLimit: boolean;
  toggle: (task: Task, on: boolean) => void;
}) {
  const { t: tr, i18n } = useTranslation();
  const { positions, ordered, people, sprints, stages, options } = index;
  const i = positions.get(t.num) ?? -1;
  return (
    <div className="taskrow">
      {lead && !locked && (
        <input
          type="checkbox"
          aria-label={tr("list.select", { title: t.title })}
          disabled={busy || t.complete || (!checked && atLimit)}
          checked={checked}
          onChange={(e) => toggle(t, e.target.checked)}
        />
      )}
      <button type="button" onClick={() => open(t)}>
        <small>
          {code}-{t.num}
        </small>
        {t.title}
      </button>
      <small>
        {locked || backlog ? (
          stages.get(t.status)
        ) : (
          <select
            aria-label={tr("list.statusOf", { title: t.title })}
            disabled={busy}
            value={t.status}
            onChange={(e) => move(t, null, e.target.value as Task["status"])}
          >
            {options.get(t.status)}
          </select>
        )}{" "}
        · {tr("common.points", { value: t.points ?? "—" })}
      </small>
      <span>
        {(t.sprint ? sprints.get(t.sprint) : undefined) ??
          tr("list.unscheduled")}
      </span>
      <small>
        {(t.assignee ? people.get(t.assignee) : undefined) ??
          tr("list.unassigned")}
      </small>
      {backlog ? (
        <small>{i >= 0 ? `#${i + 1}` : null}</small>
      ) : (
        <small>
          {priorityLabel(t.priority, tr)}{" "}
          {t.due && (
            <time dateTime={t.due}>
              {" "}
              ·{" "}
              {new Date(t.due).toLocaleDateString(
                localeFor(i18n.resolvedLanguage ?? "it"),
                { timeZone: "UTC" },
              )}
            </time>
          )}
        </small>
      )}
      {backlog && !locked && (
        <div className="line">
          <button
            type="button"
            aria-label={tr("list.moveUp")}
            disabled={busy || i === 0}
            onClick={() => move(t, ordered[i - 1].num)}
          >
            <ArrowUp />
          </button>
          <button
            type="button"
            aria-label={tr("list.moveDown")}
            disabled={busy || i === ordered.length - 1}
            onClick={() => move(t, ordered[i + 2]?.num ?? null)}
          >
            <ArrowDown />
          </button>
        </div>
      )}
    </div>
  );
});
