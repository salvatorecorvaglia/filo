import { ArrowDown, ArrowUp } from "lucide-react";
import { useState } from "react";
import { allowed } from "../../packages/contracts/config.ts";
import type { Snapshot, Task } from "../../packages/contracts/tasks.ts";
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
        <em>{s.state}</em>
        <small>
          {s.starts} – {s.ends}
        </small>
      </div>
      <div>{s.goal}</div>
      {s.state === "closed" ? (
        <div>
          {s.delivered} points delivered · {s.committed} committed
        </div>
      ) : (
        <>
          <div className="line">
            <span className={estimate > s.capacity ? "excess" : ""}>
              {estimate} / {s.capacity} pts{" "}
              {estimate > s.capacity ? " · Over capacity" : ""}
            </span>
            <small>
              {complete.length} of {scope.length} done · {missing} unestimated
            </small>
          </div>
          <progress max={Math.max(s.capacity, estimate)} value={estimate} />
          {s.state === "active" && (
            <div>
              {points(complete)} points delivered ·{" "}
              {estimate - points(complete)} remaining
            </div>
          )}
          {lead && s.state === "planned" && (
            <button
              type="button"
              disabled={busy || data.sprints.some((v) => v.state === "active")}
              onClick={() => send({ type: "start", sprint: s.id })}
            >
              Start sprint
            </button>
          )}
          {lead &&
            s.state === "active" &&
            (!closing ? (
              <button type="button" onClick={() => close(true)}>
                Complete sprint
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
                  Move unfinished work to
                  <select name="to">
                    <option value="">
                      {
                        data.settings.columns.find((c) => c.id === "Backlog")
                          ?.name
                      }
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
                    Confirm completion
                  </button>
                  <button type="button" onClick={() => close(false)}>
                    Cancel
                  </button>
                </div>
              </form>
            ))}
        </>
      )}
      {!!burn.length && (
        <details>
          <summary>Burndown · {burn.length} updates</summary>
          <svg
            className="chart"
            viewBox="0 0 300 65"
            preserveAspectRatio="none"
            aria-label="Remaining points by change"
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
                {new Date(b.recorded).toLocaleString()} · {b.remaining} pts
                remaining
              </small>
            </div>
          ))}
        </details>
      )}
    </div>
  );
}
export function Planning(props: Props) {
  const { data, lead, busy, send } = props;
  const closed = data.sprints.filter((s) => s.state === "closed");
  const velocity = closed.reduce((v, s) => v + (s.delivered ?? 0), 0);
  return (
    <div className="planner">
      <div className="metrics">
        {[
          ["Throughput · 30 days", `${data.flow.throughput} tasks`],
          [
            "Avg. cycle · 30 days",
            data.flow.hours == null ? "—" : `${data.flow.hours.toFixed(1)} h`,
          ],
          [
            "Avg. velocity",
            closed.length
              ? `${(velocity / closed.length).toFixed(1)} pts`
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
            <summary>+ Plan sprint</summary>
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
                  Sprint name
                  <input name="name" required maxLength={80} />
                </label>
                <label>
                  Capacity in points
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
                Goal
                <input name="goal" required maxLength={400} />
              </label>
              <div className="pair">
                <label>
                  Start date
                  <input type="date" name="starts" required />
                </label>
                <label>
                  End date
                  <input type="date" name="ends" required />
                </label>
              </div>
              <button type="submit" disabled={busy}>
                Create sprint
              </button>
            </form>
          </details>
          <details>
            <summary>WIP limits</summary>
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
              <small>Across the project. Set zero for unlimited work.</small>
              <div className="pair">
                {(["doing", "review"] as const).map((k) => (
                  <label key={k}>
                    {
                      data.settings.columns.find(
                        (c) =>
                          c.id === (k === "doing" ? "In progress" : "Review"),
                      )?.name
                    }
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
                Save limits
              </button>
            </form>
          </details>
        </div>
      )}
      {!data.sprints.length && (
        <div className="summary">
          No sprints yet. Keep using the continuous board or plan a timeboxed
          sprint.
        </div>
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
}: Props & {
  tasks: Task[];
  open: (t: Task) => void;
  move: (t: Task, before: number | null, status?: Task["status"]) => void;
  backlog: boolean;
  locked: boolean;
}) {
  const [selected, select] = useState<Task[]>([]);
  const items = selected.filter((t) =>
    tasks.some((v) => v.num === t.num && v.version === t.version),
  );
  const ordered = data.tasks.filter(
    (t) => !t.archived && t.status === "Backlog",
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
          <b>{items.length} selected</b>
          <select name="to" aria-label="Destination" required defaultValue="">
            <option value="" disabled>
              Choose destination
            </option>
            <option value="0">
              {data.settings.columns.find((c) => c.id === "Backlog")?.name}
            </option>
            {data.sprints
              .filter((s) => s.state !== "closed")
              .map((s) => (
                <option key={s.id} value={s.id}>
                  {s.name}
                </option>
              ))}
          </select>
          <button type="submit" disabled={busy || !items.length}>
            Move selected
          </button>
        </form>
      )}
      {!tasks.length && <div className="summary">No matching tasks.</div>}
      {tasks.map((t) => {
        const i = ordered.indexOf(t);
        return (
          <div key={t.num} className="taskrow">
            {lead && !locked && (
              <input
                type="checkbox"
                aria-label={`Select ${t.title}`}
                disabled={t.complete}
                checked={items.some((x) => x.num === t.num)}
                onChange={(e) =>
                  select(
                    e.target.checked
                      ? [...items, t]
                      : items.filter((x) => x.num !== t.num),
                  )
                }
              />
            )}
            <button type="button" onClick={() => open(t)}>
              <small>
                {data.code}-{t.num}
              </small>
              {t.title}
            </button>
            <small>
              {locked || backlog ? (
                data.settings.columns.find((c) => c.id === t.status)?.name
              ) : (
                <select
                  aria-label={`Status of ${t.title}`}
                  disabled={busy}
                  value={t.status}
                  onChange={(e) =>
                    move(t, null, e.target.value as Task["status"])
                  }
                >
                  {data.settings.columns.map((stage) => (
                    <option
                      key={stage.id}
                      value={stage.id}
                      disabled={!allowed(data.settings, t.status, stage.id)}
                    >
                      {stage.name}
                    </option>
                  ))}
                </select>
              )}{" "}
              · {t.points ?? "—"} pts
            </small>
            <span>
              {data.sprints.find((s) => s.id === t.sprint)?.name ??
                "Unscheduled"}
            </span>
            <small>
              {data.people.find((p) => p.id === t.assignee)?.name ??
                "Unassigned"}
            </small>
            {backlog && !locked && (
              <div className="line">
                <button
                  type="button"
                  aria-label="Move up"
                  disabled={busy || i === 0}
                  onClick={() => move(t, ordered[i - 1].num)}
                >
                  <ArrowUp />
                </button>
                <button
                  type="button"
                  aria-label="Move down"
                  disabled={busy || i === ordered.length - 1}
                  onClick={() => move(t, ordered[i + 2]?.num ?? null)}
                >
                  <ArrowDown />
                </button>
              </div>
            )}
          </div>
        );
      })}
    </div>
  );
}
