import { Bot, Plus, Settings2 } from "lucide-react";
import { useEffect, useState } from "react";
import { type Agent, personas } from "../../packages/contracts/agents.ts";
import "./agents.css";

import { RunCard } from "./AgentWork.tsx";
import { Dialog } from "./Dialog.tsx";
import { active, type Props, useAgentActions } from "./useAgentActions.tsx";
export function Team(props: Props) {
  const { data, lead } = props;
  const { act, busy, feedback } = useAgentActions(props);
  const [draft, set] = useState<Partial<Agent>>();
  const [token, show] = useState("");
  const [history, filter] = useState("");

  const [dirty, markDirty] = useState(false);
  useEffect(() => markDirty(false), [draft]);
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
        <Dialog
          label="Agents details"
          title={<h2>{draft.id ? "Edit agent" : "Create agent"}</h2>}
          busy={busy}
          dirty={dirty}
          onDismiss={() => set(undefined)}
        >
          <form
            onChange={() => markDirty(true)}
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
        </Dialog>
      )}
    </div>
  );
}
