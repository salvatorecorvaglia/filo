import { useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import { burnPage } from "../../packages/contracts/api.ts";
import type { Snapshot, Task } from "../../packages/contracts/tasks.ts";
import { api, errorMessage } from "./api.ts";
import { localeFor, sprintStateLabel, stageLabel } from "./labels.ts";

type Sprint = Snapshot["sprints"][number];

import type { PlanningProps as Props } from "./planningTypes.ts";

function points(tasks: Task[]) {
  return tasks.reduce((sum, t) => sum + (t.points ?? 0), 0);
}
export function SprintSummary({
  s,
  path,
  scope,
  burn,
  data,
  lead,
  busy,
  send,
}: Props & { path: string; s: Sprint; scope: Task[]; burn: Snapshot["burn"] }) {
  const { t } = useTranslation();
  const complete = scope.filter((t) => t.complete);
  const estimate = points(scope);
  const missing = scope.filter((t) => t.points == null).length;
  const [expanded, expand] = useState(false);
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
          <progress
            aria-label={t("planning.capacity", {
              estimate,
              capacity: s.capacity,
            })}
            max={Math.max(s.capacity, estimate)}
            value={estimate}
          />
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
      {s.latestBurn || burn.length ? (
        <details onToggle={(e) => expand(e.currentTarget.open)}>
          <summary>
            {s.latestBurn
              ? t("planning.history")
              : t("planning.burndown", { count: burn.length })}
          </summary>
          {expanded &&
            (s.latestBurn ? (
              <BurnHistory
                key={s.latestBurn}
                url={`${path}/burn?sprint=${s.id}`}
              />
            ) : (
              <Chart burn={burn} />
            ))}
        </details>
      ) : null}
    </div>
  );
}

function BurnHistory({ url }: { url: string }) {
  const { t } = useTranslation();
  const [pages, setPages] = useState<number[]>([]);
  const [data, setData] = useState<ReturnType<typeof burnPage.parse>>();
  const [error, setError] = useState("");
  const before = pages.at(-1);
  useEffect(() => {
    const controller = new AbortController();
    setData(undefined);
    setError("");
    api(before ? `${url}&before=${before}` : url, undefined, controller.signal)
      .then((result) => {
        if (!controller.signal.aborted) setData(burnPage.parse(result));
      })
      .catch((e) => {
        if (!controller.signal.aborted) setError(errorMessage(e));
      });
    return () => controller.abort();
  }, [before, url]);
  if (error) return <p role="alert">{error}</p>;
  if (!data) return <p role="status">{t("auth.opening")}</p>;
  const older = data.before;
  return (
    <>
      {older && (
        <button type="button" onClick={() => setPages([...pages, older])}>
          {t("planning.earlier")}
        </button>
      )}
      {before && (
        <button type="button" onClick={() => setPages(pages.slice(0, -1))}>
          {t("planning.later")}
        </button>
      )}
      <Chart burn={data.entries} />
    </>
  );
}
function Chart({
  burn,
}: {
  burn: Pick<Snapshot["burn"][number], "remaining" | "recorded">[];
}) {
  const { t, i18n } = useTranslation();
  const locale = localeFor(i18n.resolvedLanguage ?? "it");
  const max = burn.reduce((m, b) => Math.max(m, b.remaining), 1);
  return (
    <>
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
    </>
  );
}
