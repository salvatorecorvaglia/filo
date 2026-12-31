import { useMemo, useState } from "react";
import { useTranslation } from "react-i18next";
import { stageLabel } from "./labels.ts";

import type { PlanningProps as Props } from "./planningTypes.ts";
import { SprintSummary } from "./SprintSummary.tsx";

function groupBySprint<T>(rows: T[], key: (value: T) => number | null) {
  const groups = new Map<number, T[]>();
  for (const row of rows) {
    const id = key(row);
    if (id == null) continue;
    const group = groups.get(id);
    if (group) group.push(row);
    else groups.set(id, [row]);
  }
  return groups;
}
export function Planning(props: Props & { path: string }) {
  const { t } = useTranslation();
  const { data, lead, busy, send } = props;
  const [base, setBase] = useState<number>();
  const stale = base !== undefined && base !== data.revision;
  const scope = useMemo(
    () =>
      groupBySprint(
        data.tasks.filter((t) => !t.archived),
        (t) => t.sprint,
      ),
    [data.tasks],
  );
  const burn = useMemo(
    () => groupBySprint(data.burn, (b) => b.sprint),
    [data.burn],
  );
  const closed = data.sprints.filter((s) => s.state === "closed");
  const velocity = closed.reduce((v, s) => v + (s.delivered ?? 0), 0);
  return (
    <div className="planner">
      <h2>{t("planning.sprints")}</h2>
      {lead && (
        <div className="settings">
          <details className="plan-sprint">
            <summary>{t("planning.planSprint")}</summary>
            <form
              onSubmit={async (e) => {
                e.preventDefault();
                const form = e.currentTarget;
                const values = Object.fromEntries(new FormData(form));
                if (
                  await send({
                    name: String(values.name),
                    goal: String(values.goal),
                    starts: String(values.starts),
                    ends: String(values.ends),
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
              key={base ?? data.revision}
              onChange={() => setBase(base ?? data.revision)}
              onSubmit={async (e) => {
                e.preventDefault();
                const f = new FormData(e.currentTarget);
                if (stale || busy) return;
                if (
                  await send({
                    type: "limits",
                    revision: base ?? data.revision,
                    doing: Number(f.get("doing")),
                    review: Number(f.get("review")),
                  })
                )
                  setBase(undefined);
              }}
            >
              {stale && (
                <div role="alert">
                  {t("errors.server.settingsChangedReload")}{" "}
                  <button type="button" onClick={() => setBase(undefined)}>
                    {t("customize.resetDraft")}
                  </button>
                </div>
              )}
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
                      disabled={busy}
                      defaultValue={data[k]}
                      min="0"
                      max="999"
                      required
                    />
                  </label>
                ))}
              </div>
              <button type="submit" disabled={busy || stale}>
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
            .map((s) => (
              <SprintSummary
                scope={scope.get(s.id) ?? []}
                burn={burn.get(s.id) ?? []}
                key={s.id}
                s={s}
                {...props}
              />
            )),
        )}
      </div>
      <details className="project-metrics">
        <summary>{t("planning.metrics")}</summary>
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
      </details>
    </div>
  );
}
