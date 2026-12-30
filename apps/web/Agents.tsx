import { Bot, Download, Plus, Settings2, Sparkles } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import {
  type Agent,
  personas,
  type Run,
} from "../../packages/contracts/agents.ts";
import { agentResponse } from "../../packages/contracts/api.ts";
import type { Snapshot, Task } from "../../packages/contracts/tasks.ts";
import { api, errorMessage } from "./api.ts";
import "./agents.css";

type Props = {
  data: Snapshot;
  lead: boolean;
  viewer: boolean;
  reviewReady: boolean;
  path: string;
  refresh: () => Promise<void>;
};
const active = (r: Run) => r.state === "queued" || r.state === "working";
function useActions({ path, refresh }: Props) {
  const [busy, wait] = useState(false),
    [error, warn] = useState(""),
    [notice, note] = useState("");
  async function act(payload: object, message = "") {
    wait(true);
    warn("");
    note("");
    try {
      const response = await api(`${path}/agents`, payload);
      await refresh();
      note(message);
      return agentResponse.parse(response);
    } catch (e) {
      warn(errorMessage(e));
    } finally {
      wait(false);
    }
  }
  return {
    act,
    busy,
    feedback: error ? (
      <p role="alert">{error}</p>
    ) : notice ? (
      <p role="status">{notice}</p>
    ) : null,
  };
}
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
function RunCard({ r, ...props }: Props & { r: Run }) {
  const { data, viewer, lead } = props;
  const { act, busy, feedback } = useActions(props);
  const t = data.tasks.find((v) => v.num === r.num);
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
      selected?.some(
        (i) => data.tasks.find((v) => v.num === i.num)?.version !== i.version,
      );
  const action = (action: string) =>
    act({
      action,
      run: r.id,
      version:
        t && (action === "approve" || action === "complete")
          ? r.version
          : undefined,
      createChildren: createChildren && !needsValues,
      selection: action === "approve" ? selected?.map((i) => i.num) : undefined,
    });
  return (
    <div className="run">
      <div className="line">
        <b>✦ {agent?.name}</b>
        <span className="runState">{r.state}</span>
        <small>{t ? `${data.code}-${t.num}` : sprint?.name}</small>
      </div>
      <small>
        {new Date(r.created).toLocaleString()} · {r.attempts} model attempts{" "}
        {r.tokens != null ? ` · ${r.tokens} tokens` : ""}
      </small>
      <div>
        <small>
          Requested by {r.requested_by}
          {r.reviewed_by && ` · Reviewed by ${r.reviewed_by}`}
        </small>
      </div>
      {r.error && <p role="alert">{r.error}</p>}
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
                <Download /> Export Gherkin
              </a>
            </>
          )}
          {output.description && (
            <>
              <b>Proposed description</b>
              <div className="copyText">{output.description}</div>
            </>
          )}
          {!!output.subtasks?.length && (
            <>
              <b>Proposed subtasks</b>
              {r.state === "review" &&
                can &&
                (needsValues ? (
                  <div>
                    Required fields must be filled manually. Accepting keeps
                    these suggestions without creating tasks.
                  </div>
                ) : (
                  <label>
                    <input
                      type="checkbox"
                      checked={createChildren}
                      onChange={(e) => chooseChildren(e.target.checked)}
                    />
                    Create backlog subtasks on acceptance
                  </label>
                ))}
              {output.skippedChildren && <small> · Suggestions only</small>}
              <ul>
                {output.subtasks.map((v, i) => (
                  <li key={i}>{v}</li>
                ))}
              </ul>
            </>
          )}
          {output.items && (
            <ul>
              {output.items.map((i) => {
                const task = data.tasks.find((t) => t.num === i.num);
                return (
                  <li key={i.num}>
                    {can && r.state === "review" && (
                      <input
                        aria-label={`Approve task ${i.num}`}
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
                        ? "Approved · "
                        : "Skipped · ")}
                    {data.code}-{i.num} · {task?.title} · {task?.points ?? "—"}{" "}
                    pts
                  </li>
                );
              })}
            </ul>
          )}
        </>
      )}
      {can && active(r) && (
        <button type="button" disabled={busy} onClick={() => action("cancel")}>
          Cancel run
        </button>
      )}
      {can && r.state === "review" && (
        <>
          {stale && (
            <small>
              Work changed since this proposal. Reject and run again.
            </small>
          )}
          <div className="line">
            <button
              type="button"
              className="primary"
              disabled={busy || incomplete || stale || selected?.length === 0}
              onClick={() => action("approve")}
            >
              {sprint ? "Approve sprint changes" : "Accept work"}
            </button>
            {t && t.status === "Review" && t.assignee === r.agent && (
              <button
                type="button"
                disabled={busy || incomplete || stale}
                onClick={() => action("complete")}
              >
                Accept and complete
              </button>
            )}
            <button
              type="button"
              disabled={busy}
              onClick={() => action("reject")}
            >
              Reject
            </button>
          </div>
        </>
      )}
      {feedback}
    </div>
  );
}
export function AgentWork({ task, ...props }: Props & { task?: Task }) {
  const { data, viewer, lead } = props;
  const { act, busy, feedback } = useActions(props);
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
  if (!runs.length && (!data.provider || !agents.length)) return null;
  return (
    <div className="aiBlock">
      <h3>
        <Sparkles />
        {task ? "Agent work" : "Sprint suggestions"}
      </h3>
      {can && !!agents.length && data.provider && (
        <form
          className="line"
          onSubmit={(e) => {
            e.preventDefault();
            const values = new FormData(e.currentTarget);
            const agent = values.get("agent");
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
          <select aria-label="Agent" name="agent">
            {agents.map((a) => (
              <option key={a.id} value={a.id}>
                {a.name} · {a.mode}
              </option>
            ))}
          </select>
          {!task && (
            <select aria-label="Target sprint" name="sprint">
              {data.sprints
                .filter((s) => s.state !== "closed")
                .map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.name}
                  </option>
                ))}
            </select>
          )}
          {task &&
            !task.assignee &&
            task.status === "Ready" &&
            task.labels
              .split(",")
              .some((l) => l.trim().toLowerCase() === "agent-ready") && (
              <label>
                <input type="checkbox" name="claim" />
                Claim task
              </label>
            )}
          <button
            type="submit"
            disabled={busy || data.paused || (!!task && runs.some(active))}
          >
            {data.paused ? "Paused" : task ? "Run agent" : "Suggest scope"}
          </button>
        </form>
      )}
      {feedback}
      {runs.map((r) => (
        <RunCard key={r.id} r={r} {...props} />
      ))}
    </div>
  );
}
export function Team(props: Props) {
  const { data, lead } = props;
  const { act, busy, feedback } = useActions(props);
  const [draft, set] = useState<Partial<Agent>>();
  const [token, show] = useState("");
  const [history, filter] = useState("");
  const dialog = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    if (draft) dialog.current?.showModal();
  }, [draft]);
  const provider = data.provider;
  const presets = [
    ...personas,
    ...data.installed.flatMap((pack) =>
      pack.agents.map((a) => ({
        name: a.name,
        specialty: a.role,
        mode:
          a.trigger === "Sprint planning"
            ? "Planning"
            : a.instructions.includes("Given")
              ? "BDD"
              : "Refinement",
        trigger_mode: a.trigger === "Assignment" ? "Assignment" : "Manual",
        instructions: a.instructions,
        source: pack.name,
      })),
    ),
  ];
  return (
    <div className="team">
      <div className="toolbar">
        <h1>Agents</h1>
        <small>
          {data.paused
            ? "Paused"
            : provider
              ? `● ${provider.model}`
              : "No model connected"}
        </small>
        {data.admin && (
          <button
            type="button"
            disabled={busy}
            onClick={() => act({ action: "pause", paused: !data.paused })}
          >
            {data.paused
              ? "Resume all agents"
              : "Pause all agents and cancel runs"}
          </button>
        )}
        {lead && (
          <button type="button" className="primary" onClick={() => set({})}>
            <Plus />
            New agent
          </button>
        )}
      </div>
      {data.paused && <div>Agent execution is paused across all projects.</div>}
      {data.admin && (
        <details className="box">
          <summary>
            <Settings2 /> Model provider
          </summary>
          <form
            onSubmit={(e) => {
              e.preventDefault();
              const form = e.currentTarget;
              const v = Object.fromEntries(new FormData(form));
              void act(
                {
                  action: "configure",
                  settings: {
                    ...v,
                    removeKey: !!v.removeKey,
                    workers: Number(v.workers),
                    timeout: Number(v.timeout),
                    retries: Number(v.retries),
                  },
                },
                "Provider saved.",
              ).then((ok) => {
                if (ok)
                  (form.elements.namedItem("key") as HTMLInputElement).value =
                    "";
              });
            }}
          >
            <div className="pair">
              <label>
                OpenAI-compatible base URL
                <input
                  type="url"
                  required
                  name="endpoint"
                  placeholder="http://host.docker.internal:11434/v1"
                  defaultValue={provider?.endpoint}
                />
              </label>
              <label>
                Model
                <input name="model" required defaultValue={provider?.model} />
              </label>
            </div>
            <label>
              API key{" "}
              {provider?.has_key
                ? "· Leave blank to keep the saved key."
                : "· Optional"}
              <input name="key" type="password" autoComplete="new-password" />
            </label>
            {provider?.has_key && (
              <label>
                <input type="checkbox" name="removeKey" />
                Remove saved key
              </label>
            )}
            <div className="line">
              {(["workers", "timeout", "retries"] as const).map((k, i) => (
                <label key={k}>
                  {["Concurrent runs", "Timeout (seconds)", "Retries"][i]}
                  <input
                    name={k}
                    type="number"
                    min={[1, 3, 0][i]}
                    max={[8, 180, 3][i]}
                    defaultValue={provider?.[k] ?? [2, 60, 1][i]}
                    required
                  />
                </label>
              ))}
            </div>
            <small>
              Task runs send the card text and four latest comments. Planning
              sends sprint details and task summaries to this endpoint. Use
              HTTPS for hosted models.
            </small>
            <div className="line">
              <button type="submit" disabled={busy}>
                Save provider
              </button>
              {provider && (
                <button
                  type="button"
                  disabled={busy}
                  onClick={() =>
                    act({ action: "test" }, "Connection successful.")
                  }
                >
                  Test saved connection
                </button>
              )}
            </div>
          </form>
        </details>
      )}
      {!draft && feedback}
      {token && (
        <div className="box">
          <label>
            Copy this token now. It is shown once.
            <input readOnly value={token} onFocus={(e) => e.target.select()} />
          </label>
          <button type="button" onClick={() => show("")}>
            Dismiss
          </button>
        </div>
      )}
      {lead && (
        <>
          <h3>Start from a preset</h3>
          <div className="roster">
            {presets.map((a, i) => (
              <button
                type="button"
                key={i}
                onClick={() => set(a as Partial<Agent>)}
              >
                <Bot />
                <b>{a.name}</b>
                {a.specialty}
                <small>{"source" in a ? String(a.source) : "Filo"}</small>
              </button>
            ))}
          </div>
        </>
      )}
      <h3>Project teammates</h3>
      {!data.agents.length && (
        <div className="box">
          No agents yet. Choose a preset or create an agent to start.
        </div>
      )}
      <div className="roster">
        {data.agents.map((a) => (
          <div key={a.id} className="box">
            <h3>
              <Bot /> {a.name}
            </h3>
            <span>{a.specialty}</span>
            <div>
              <small>
                {!a.enabled
                  ? "Disabled"
                  : data.runs.some((r) => r.agent === a.id && active(r))
                    ? "Working"
                    : a.mode === "External"
                      ? "External"
                      : a.mode === "Planning"
                        ? "Planning"
                        : a.trigger_mode}
              </small>
            </div>
            {data.tokenUsage
              ?.filter((v) => v.id === a.id)
              .map((v) => (
                <small key={v.id}>
                  Last used{" "}
                  {v.token_last_used
                    ? new Date(v.token_last_used).toLocaleString()
                    : "never"}{" "}
                  ·{" "}
                  {v.token_expires
                    ? `Expires ${new Date(v.token_expires).toLocaleString()}`
                    : "No expiration"}
                </small>
              ))}
            {lead && (
              <div className="line">
                <button type="button" onClick={() => set(a)}>
                  Edit
                </button>
                <button
                  type="button"
                  onClick={() =>
                    set({ ...a, id: undefined, name: `${a.name} copy` })
                  }
                >
                  Duplicate
                </button>
                {a.mode === "External" &&
                  a.enabled &&
                  [false, true].map((revoke) => (
                    <button
                      type="button"
                      key={String(revoke)}
                      disabled={busy}
                      onClick={async () => {
                        const r = await act(
                          { action: "token", agent: a.id, revoke },
                          revoke ? "Token revoked." : "",
                        );
                        show(r && "token" in r ? (r.token ?? "") : "");
                      }}
                    >
                      {revoke ? "Revoke token" : "Issue new token"}
                    </button>
                  ))}
              </div>
            )}
          </div>
        ))}
      </div>
      <div className="toolbar">
        <h3>Execution history</h3>
        <select
          className="scope"
          value={history}
          aria-label="Filter runs"
          onChange={(e) => filter(e.target.value)}
        >
          <option value="">All agents</option>
          {data.agents.map((a) => (
            <option key={a.id} value={a.id}>
              {a.name}
            </option>
          ))}
        </select>
      </div>
      {data.runs
        .filter((r) => !history || r.agent === history)
        .map((r) => (
          <RunCard key={r.id} r={r} {...props} />
        ))}
      {draft && (
        <dialog
          aria-label="Agents details"
          ref={dialog}
          onCancel={() => set(undefined)}
        >
          <div className="toolbar">
            <h2>{draft.id ? "Edit agent" : "Create agent"}</h2>
            <button
              type="button"
              aria-label="Close"
              onClick={() => set(undefined)}
            >
              ×
            </button>
          </div>
          <form
            onSubmit={async (e) => {
              e.preventDefault();
              const values = Object.fromEntries(new FormData(e.currentTarget));
              if (
                await act(
                  {
                    action: "save",
                    profile: {
                      ...values,
                      id: draft.id,
                      mode: draft.id ? draft.mode : values.mode,
                      enabled: !!values.enabled,
                    },
                  },
                  "Agent saved.",
                )
              )
                set(undefined);
            }}
          >
            <label>
              Name
              <input
                name="name"
                required
                maxLength={48}
                defaultValue={draft.name}
              />
            </label>
            <label>
              Role
              <input name="specialty" required defaultValue={draft.specialty} />
            </label>
            <label>
              Capability
              <select
                name="mode"
                defaultValue={draft.mode}
                disabled={!!draft.id}
              >
                {["BDD", "Refinement", "Planning", "External"].map((v) => (
                  <option key={v}>{v}</option>
                ))}
              </select>
            </label>
            <label>
              Instructions
              <textarea
                name="instructions"
                required
                rows={6}
                defaultValue={draft.instructions}
              />
            </label>
            <label>
              Task trigger
              <select name="trigger_mode" defaultValue={draft.trigger_mode}>
                {["Manual", "Assignment", "Ready queue"].map((v) => (
                  <option key={v}>{v}</option>
                ))}
              </select>
            </label>
            <small>
              Task triggers apply to BDD and refinement. Ready queue claims only
              unassigned Ready cards labeled agent-ready. Planning and external
              agents run on request.
            </small>
            <label>
              <input
                name="enabled"
                type="checkbox"
                defaultChecked={draft.enabled ?? true}
              />{" "}
              Enabled
            </label>
            {feedback}
            <button type="submit" disabled={busy}>
              Save agent
            </button>
          </form>
        </dialog>
      )}
    </div>
  );
}
