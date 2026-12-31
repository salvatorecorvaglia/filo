import { useState } from "react";
import { useTranslation } from "react-i18next";
import type { Snapshot, Task } from "../../packages/contracts/tasks.ts";
import { localeFor, sprintStateLabel, stageLabel } from "./labels.ts";

type Sprint = Snapshot["sprints"][number];

import type { PlanningProps as Props } from "./planningTypes.ts";

function points(tasks: Task[]) {
  return tasks.reduce((sum, t) => sum + (t.points ?? 0), 0);
}
export function SprintSummary({
  s,
  data,
  lead,
  busy,
  send,
}: Props & { s: Sprint }) {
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
            // biome-ignore lint/suspicious/noArrayIndexKey: Burn history is append-only within a sprint.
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
