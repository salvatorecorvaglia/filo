import { ArrowDown, ArrowUp } from "lucide-react";
import { memo, useCallback, useMemo, useState } from "react";
import { useTranslation } from "react-i18next";
import { assignmentLimit } from "../../packages/contracts/api.ts";
import { allowed } from "../../packages/contracts/config.ts";
import type { Snapshot, Task } from "../../packages/contracts/tasks.ts";
import { localeFor, sprintStateLabel, stageLabel } from "./labels.ts";
import "./planning.css";

type Sprint = Snapshot["sprints"][number];
type Props = {
  data: Snapshot;
  lead: boolean;
  busy: boolean;
  send: (command: object) => Promise<boolean>;
};
function points(tasks: Task[]) {
  return tasks.reduce((sum, t) => sum + (t.points ?? 0), 0);
}
function Summary({ s, data, lead, busy, send }: Props & { s: Sprint }) {
  const { t, i18n } = useTranslation();
  const locale = localeFor(i18n.resolvedLanguage ?? "it");
  const scope = data.tasks.filter((t) => !t.archived && t.sprint === s.id);
  const complete = scope.filter((t) => t.complete);
  const estimate = points(scope);
  const missing = scope.filter((t) => t.points == null).length;
  const burn = data.burn.filter((b) => b.sprint === s.id);
  const max = burn.reduce((m, b) => Math.max(m, b.remaining), 1);
  const [closing, close] = useState(false);
  return (
    <div className="summary">
      <div className="line">
        <b>{s.name}</b>
        <em>{sprintStateLabel(s.state, t)}</em>
        <small>
          {s.starts} – {s.ends}
        </small>
      </div>
      <div>{s.goal}</div>
      {s.state === "closed" ? (
        <div>
          {t("planning.pointsDelivered", {
            points: s.delivered,
            committed: s.committed,
          })}
        </div>
      ) : (
        <>
          <div className="line">
            <span className={estimate > s.capacity ? "excess" : ""}>
              {t("planning.capacity", {
                estimate,
                capacity: s.capacity,
              })}
              {estimate > s.capacity ? t("planning.overCapacity") : ""}
            </span>
            <small>
              {t("planning.done", {
                complete: complete.length,
                total: scope.length,
                missing,
              })}
            </small>
          </div>
          <progress max={Math.max(s.capacity, estimate)} value={estimate} />
          {s.state === "active" && (
            <div>
              {t("planning.activeProgress", {
                delivered: points(complete),
                remaining: estimate - points(complete),
              })}
            </div>
          )}
          {lead && s.state === "planned" && (
            <button
              type="button"
              disabled={busy || data.sprints.some((v) => v.state === "active")}
              onClick={() => send({ type: "start", sprint: s.id })}
            >
              {t("planning.startSprint")}
            </button>
          )}
          {lead &&
            s.state === "active" &&
            (!closing ? (
              <button type="button" onClick={() => close(true)}>
                {t("planning.completeSprint")}
              </button>
            ) : (
              <form
                onSubmit={async (e) => {
                  e.preventDefault();
                  await send({
                    type: "close",
                    sprint: s.id,
                    to: Number(new FormData(e.currentTarget).get("to")) || null,
                  });
                }}
              >
                <label>
                  {t("planning.moveUnfinished")}
                  <select name="to">
                    <option value="">
                      {(() => {
                        const backlog = data.settings.columns.find(
                          (c) => c.id === "Backlog",
                        );
                        return backlog ? stageLabel(backlog, t) : undefined;
                      })()}
                    </option>
                    {data.sprints
                      .filter((v) => v.state === "planned")
                      .map((v) => (
                        <option key={v.id} value={v.id}>
                          {v.name}
                        </option>
                      ))}
                  </select>
                </label>
                <div className="line">
                  <button type="submit" disabled={busy}>
                    {t("planning.confirmCompletion")}
                  </button>
                  <button type="button" onClick={() => close(false)}>
                    {t("planning.cancel")}
                  </button>
                </div>
              </form>
            ))}
        </>
      )}
      {!!burn.length && (
        <details>
          <summary>{t("planning.burndown", { count: burn.length })}</summary>
          <svg
            className="chart"
            viewBox="0 0 300 65"
            preserveAspectRatio="none"
            aria-label={t("planning.remainingChart")}
          >
            <polyline
              fill="none"
              stroke="currentColor"
              strokeWidth="2"
              points={burn
                .map((b, i) =>
                  [
                    (i * 300) / Math.max(1, burn.length - 1),
                    61 - (56 * b.remaining) / max,
                  ].join(","),
                )
                .join(" ")}
            />
          </svg>
          {burn.map((b, i) => (
            <div key={i}>
              <small>
                {t("planning.burnEntry", {
                  date: new Date(b.recorded).toLocaleString(locale),
                  remaining: b.remaining,
                })}
              </small>
            </div>
          ))}
        </details>
      )}
    </div>
  );
}
export function Planning(props: Props) {
  const { t } = useTranslation();
  const { data, lead, busy, send } = props;
  const closed = data.sprints.filter((s) => s.state === "closed");
  const velocity = closed.reduce((v, s) => v + (s.delivered ?? 0), 0);
  return (
    <div className="planner">
      <div className="metrics">
        {[
          [
            t("planning.throughput"),
            t("planning.tasks", { count: data.flow.throughput }),
          ],
          [
            t("planning.avgCycle"),
            data.flow.hours == null
              ? "—"
              : t("planning.hours", { value: data.flow.hours.toFixed(1) }),
          ],
          [
            t("planning.avgVelocity"),
            closed.length
              ? t("planning.velocityValue", {
                  value: (velocity / closed.length).toFixed(1),
                })
              : "—",
          ],
        ].map(([label, value]) => (
          <div key={label}>
            <small>{label}</small>
            <b>{value}</b>
          </div>
        ))}
      </div>
      {lead && (
        <div className="settings">
          <details>
            <summary>{t("planning.planSprint")}</summary>
            <form
              onSubmit={async (e) => {
                e.preventDefault();
                const form = e.currentTarget;
                const values = Object.fromEntries(new FormData(form));
                if (
                  await send({
                    ...values,
                    type: "plan",
                    capacity: Number(values.capacity),
                  })
                ) {
                  form.reset();
                  const details = form.closest("details");
                  if (details) details.open = false;
                }
              }}
            >
              <div className="pair">
                <label>
                  {t("planning.sprintName")}
                  <input name="name" required maxLength={80} />
                </label>
                <label>
                  {t("planning.capacityPoints")}
                  <input
                    name="capacity"
                    type="number"
                    min="1"
                    max="99999"
                    required
                  />
                </label>
              </div>
              <label>
                {t("planning.goal")}
                <input name="goal" required maxLength={400} />
              </label>
              <div className="pair">
                <label>
                  {t("planning.startDate")}
                  <input type="date" name="starts" required />
                </label>
                <label>
                  {t("planning.endDate")}
                  <input type="date" name="ends" required />
                </label>
              </div>
              <button type="submit" disabled={busy}>
                {t("planning.createSprint")}
              </button>
            </form>
          </details>
          <details>
            <summary>{t("planning.wipLimits")}</summary>
            <form
              key={`${data.doing}-${data.review}`}
              onSubmit={async (e) => {
                e.preventDefault();
                const f = new FormData(e.currentTarget);
                await send({
                  type: "limits",
                  doing: Number(f.get("doing")),
                  review: Number(f.get("review")),
                });
              }}
            >
              <small>{t("planning.wipHint")}</small>
              <div className="pair">
                {(["doing", "review"] as const).map((k) => (
                  <label key={k}>
                    {(() => {
                      const column = data.settings.columns.find(
                        (c) =>
                          c.id === (k === "doing" ? "In progress" : "Review"),
                      );
                      return column ? stageLabel(column, t) : undefined;
                    })()}
                    <input
                      type="number"
                      name={k}
                      defaultValue={data[k]}
                      min="0"
                      max="999"
                      required
                    />
                  </label>
                ))}
              </div>
              <button type="submit" disabled={busy}>
                {t("planning.saveLimits")}
              </button>
            </form>
          </details>
        </div>
      )}
      {!data.sprints.length && (
        <div className="summary">{t("planning.noSprints")}</div>
      )}
      <div className="summaries">
        {["active", "planned", "closed"].map((state) =>
          data.sprints
            .filter((s) => s.state === state)
            .map((s) => <Summary key={s.id} s={s} {...props} />),
        )}
      </div>
    </div>
  );
}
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
}: Props & ListActions & { tasks: Task[] }) {
  const { t: tr } = useTranslation();
  const [selected, select] = useState<Task[]>([]);
  const versions = useMemo(
    () => new Map(tasks.map((t) => [t.num, t.version])),
    [tasks],
  );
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
    <div className="tasklist">
      {lead && !locked && (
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
          <b>
            {tr("list.selected", { count: items.length })}
            {items.length === assignmentLimit ? tr("list.limitReached") : ""}
          </b>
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
          <button type="submit" disabled={busy || !items.length}>
            {tr("list.moveSelected")}
          </button>
        </form>
      )}
      {!tasks.length && (
        <div role="status" className="summary">
          {tr("list.noMatching")}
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
  const { t: tr } = useTranslation();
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
