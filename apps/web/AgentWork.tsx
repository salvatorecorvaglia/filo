import { Download, Sparkles } from "lucide-react";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import type { Run } from "../../packages/contracts/agents.ts";
import type { Task } from "../../packages/contracts/tasks.ts";
import { agentReady } from "../../packages/contracts/tasks.ts";
import { translateServerError } from "./api.ts";
import { HistoryButtons } from "./HistoryButtons.tsx";
import { localeFor, modeLabel, runStateLabel } from "./labels.ts";
import { active, type Props, useAgentActions } from "./useAgentActions.tsx";

function gherkin(r: Run, title: string) {
  return (
    "Feature: " +
    title +
    "\n\n" +
    (r.output?.scenarios
      ?.map(
        (s) =>
          "Scenario: " +
          s.title +
          "\n  Given " +
          s.given +
          "\n  When " +
          s.when +
          "\n  Then " +
          s.then,
      )
      .join("\n\n") ?? "")
  );
}
export function RunCard({ r, ...props }: Props & { r: Run }) {
  const { t: tr, i18n } = useTranslation();
  const locale = localeFor(i18n.resolvedLanguage ?? "it");
  const { data, viewer, lead } = props;
  const { act, busy, feedback } = useAgentActions(props);
  const t = r.num ? props.taskIndex.get(r.num) : undefined;
  const agent = data.agents.find((a) => a.id === r.agent);
  const sprint = data.sprints.find((s) => s.id === r.sprint);
  const output = r.output;
  const needsValues = data.settings.fields.some(
    (f) => !f.archived && f.required,
  );
  const [createChildren, chooseChildren] = useState(!needsValues);
  const incomplete =
    !props.reviewReady ||
    !output?.summary ||
    (!!sprint && !output.items?.length);
  const can = !viewer && (!sprint || lead);
  const [excluded, exclude] = useState<number[]>([]);
  const selected = output?.items?.filter((i) => !excluded.includes(i.num));
  const stale = t
    ? t.version !== r.version
    : sprint?.state === "closed" ||
      selected?.some((i) => props.taskIndex.get(i.num)?.version !== i.version);
  const action = (action: "approve" | "complete" | "cancel" | "reject") =>
    act({
      action,
      run: r.id,
      version:
        t && (action === "approve" || action === "complete")
          ? (r.version ?? undefined)
          : undefined,
      createChildren: createChildren && !needsValues,
      selection: action === "approve" ? selected?.map((i) => i.num) : undefined,
    });
  return (
    <div className="run">
      <div className="line">
        <b>✦ {agent?.name}</b>
        <span className="runState">{runStateLabel(r.state, tr)}</span>
        <small>{t ? `${data.code}-${t.num}` : sprint?.name}</small>
      </div>
      <small>
        {new Date(r.created).toLocaleString(locale)} ·{" "}
        {tr("agentWork.attempts", { count: r.attempts })}
        {r.tokens != null ? tr("agentWork.tokens", { count: r.tokens }) : ""}
      </small>
      <div>
        <small>
          {tr("agentWork.requestedBy", { name: r.requested_by })}
          {r.reviewed_by && tr("agentWork.reviewedBy", { name: r.reviewed_by })}
        </small>
      </div>
      {r.error && <p role="alert">{translateServerError(r.error)}</p>}
      {output && (
        <>
          <div className="copyText">{output.summary}</div>
          {!!output.scenarios?.length && t && (
            <>
              <pre>{gherkin(r, t.title)}</pre>
              <a
                download={`${data.code}-${t.num}.feature`}
                href={
                  "data:text/plain;charset=utf-8," +
                  encodeURIComponent(gherkin(r, t.title))
                }
              >
                <Download /> {tr("agentWork.exportGherkin")}
              </a>
            </>
          )}
          {output.description && (
            <>
              <b>{tr("agentWork.proposedDescription")}</b>
              <div className="copyText">{output.description}</div>
            </>
          )}
          {!!output.subtasks?.length && (
            <>
              <b>{tr("agentWork.proposedSubtasks")}</b>
              {r.state === "review" &&
                can &&
                (needsValues ? (
                  <div>{tr("agentWork.requiredManual")}</div>
                ) : (
                  <label>
                    <input
                      type="checkbox"
                      checked={createChildren}
                      onChange={(e) => chooseChildren(e.target.checked)}
                    />
                    {tr("agentWork.createSubtasks")}
                  </label>
                ))}
              {output.skippedChildren && (
                <small>{tr("agentWork.suggestionsOnly")}</small>
              )}
              <ul>
                {output.subtasks.map((v, i) => (
                  // biome-ignore lint/suspicious/noArrayIndexKey: Proposal titles may repeat and their order is immutable.
                  <li key={i}>{v}</li>
                ))}
              </ul>
            </>
          )}
          {output.items && (
            <ul>
              {output.items.map((i) => {
                const task = props.taskIndex.get(i.num);
                return (
                  <li key={i.num}>
                    {can && r.state === "review" && (
                      <input
                        aria-label={tr("agentWork.approveTask", { num: i.num })}
                        type="checkbox"
                        checked={!excluded.includes(i.num)}
                        onChange={(e) =>
                          exclude(
                            e.target.checked
                              ? excluded.filter((n) => n !== i.num)
                              : [...excluded, i.num],
                          )
                        }
                      />
                    )}
                    {output.accepted &&
                      (output.accepted.includes(i.num)
                        ? tr("agentWork.approved")
                        : tr("agentWork.skipped"))}
                    {data.code}-{i.num} · {task?.title} ·{" "}
                    {tr("common.points", { value: task?.points ?? "—" })}
                  </li>
                );
              })}
            </ul>
          )}
        </>
      )}
      {can && active(r) && (
        <button type="button" disabled={busy} onClick={() => action("cancel")}>
          {tr("agentWork.cancelRun")}
        </button>
      )}
      {can && r.state === "review" && (
        <>
          {stale && <small>{tr("agentWork.stale")}</small>}
          <div className="line">
            <button
              type="button"
              className="primary"
              disabled={busy || incomplete || stale || selected?.length === 0}
              onClick={() => action("approve")}
            >
              {sprint
                ? tr("agentWork.approveSprint")
                : tr("agentWork.acceptWork")}
            </button>
            {t && t.status === "Review" && t.assignee === r.agent && (
              <button
                type="button"
                disabled={busy || incomplete || stale}
                onClick={() => action("complete")}
              >
                {tr("agentWork.acceptComplete")}
              </button>
            )}
            <button
              type="button"
              disabled={busy}
              onClick={() => action("reject")}
            >
              {tr("agentWork.reject")}
            </button>
          </div>
        </>
      )}
      {feedback}
    </div>
  );
}
export function AgentWork({ task, ...props }: Props & { task?: Task }) {
  const { t } = useTranslation();
  const { data, viewer, lead } = props;
  const { act, busy, feedback } = useAgentActions(props);
  const agents = data.agents.filter(
    (a) =>
      a.enabled && a.mode !== "External" && (a.mode === "Planning") === !task,
  );
  const runs = data.runs.filter((r) =>
    task ? r.num === task.num : !!r.sprint,
  );
  const can = task
    ? !viewer && !task.complete && !task.archived
    : lead && data.sprints.some((s) => s.state !== "closed");
  if (
    !runs.length &&
    !props.history.cursors.length &&
    (!data.provider || !agents.length)
  )
    return null;
  return (
    <div className="aiBlock">
      <h3>
        <Sparkles />
        {task ? t("agentWork.titleTask") : t("agentWork.titleSprint")}
      </h3>
      {can && !!agents.length && data.provider && (
        <form
          className="line"
          onSubmit={(e) => {
            e.preventDefault();
            const values = new FormData(e.currentTarget);
            const agent = String(values.get("agent"));
            void act(
              task
                ? {
                    action: "run",
                    agent,
                    num: task.num,
                    version: task.version,
                    claim: values.has("claim"),
                  }
                : {
                    action: "plan",
                    agent,
                    sprint: Number(values.get("sprint")),
                  },
            );
          }}
        >
          <select aria-label={t("agentWork.agent")} name="agent">
            {agents.map((a) => (
              <option key={a.id} value={a.id}>
                {a.name} · {modeLabel(a.mode, t)}
              </option>
            ))}
          </select>
          {!task && (
            <select aria-label={t("agentWork.targetSprint")} name="sprint">
              {data.sprints
                .filter((s) => s.state !== "closed")
                .map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.name}
                  </option>
                ))}
            </select>
          )}
          {task && agentReady(task) && (
            <label>
              <input type="checkbox" name="claim" />
              {t("agentWork.claimTask")}
            </label>
          )}
          <button
            type="submit"
            disabled={busy || data.paused || (!!task && runs.some(active))}
          >
            {data.paused
              ? t("agentWork.paused")
              : task
                ? t("agentWork.runAgent")
                : t("agentWork.suggestScope")}
          </button>
        </form>
      )}
      {feedback}
      <HistoryButtons {...props} kind="runs" />
      {runs.map((r) => (
        <RunCard key={r.id} r={r} {...props} />
      ))}
    </div>
  );
}
