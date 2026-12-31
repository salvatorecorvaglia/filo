import { Bot, Plus, Settings2 } from "lucide-react";
import { useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import { type Agent, personas } from "../../packages/contracts/agents.ts";
import {
  localeFor,
  modeLabel,
  specialtyLabel,
  triggerLabel,
} from "./labels.ts";
import type { HistoryPage } from "./useProjectSnapshot.ts";
import "./agents.css";

import { RunCard } from "./AgentWork.tsx";
import { Dialog } from "./Dialog.tsx";
import { type Props, useAgentActions } from "./useAgentActions.tsx";
export function Team(
  props: Props & {
    history: HistoryPage;
    pending: boolean;
    change: (page: HistoryPage) => void;
  },
) {
  const { t, i18n } = useTranslation();
  const locale = localeFor(i18n.resolvedLanguage ?? "it");
  const { data, lead } = props;
  const { act, busy, feedback } = useAgentActions(props);
  const [draft, set] = useState<Partial<Agent>>();
  const [token, show] = useState("");
  const {
    history: { agent, cursors },
    pending,
    change,
  } = props;

  const [dirty, markDirty] = useState(false);
  useEffect(() => markDirty(false), [draft]);
  const provider = data.provider;
  const [editingProvider, setEditingProvider] = useState<number>();
  const revision = provider?.revision ?? 0;
  const stale = editingProvider !== undefined && editingProvider !== revision;
  return (
    <div className="team">
      <div className="toolbar">
        <h1>{t("agents.title")}</h1>
        <small>
          {data.paused
            ? t("agents.paused")
            : provider
              ? `● ${provider.model}`
              : t("agents.noModel")}
        </small>
        {data.admin && (
          <button
            type="button"
            disabled={busy}
            onClick={() => act({ action: "pause", paused: !data.paused })}
          >
            {data.paused ? t("agents.resumeAll") : t("agents.pauseAll")}
          </button>
        )}
        {lead && (
          <button type="button" className="primary" onClick={() => set({})}>
            <Plus />
            {t("agents.newAgent")}
          </button>
        )}
      </div>
      {data.paused && <div>{t("agents.pausedNotice")}</div>}
      {data.admin && (
        <details className="box">
          <summary>
            <Settings2 /> {t("agents.modelProvider")}
          </summary>
          <form
            key={editingProvider ?? revision}
            onChange={() =>
              setEditingProvider((previous) => previous ?? revision)
            }
            onSubmit={(e) => {
              e.preventDefault();
              if (stale || busy) return;
              const form = e.currentTarget;
              const v = Object.fromEntries(new FormData(form));
              void act(
                {
                  action: "configure",
                  settings: {
                    ...v,
                    revision,
                    removeKey: !!v.removeKey,
                    workers: Number(v.workers),
                    timeout: Number(v.timeout),
                    retries: Number(v.retries),
                  },
                },
                t("agents.providerSaved"),
              ).then((ok) => {
                if (ok) {
                  setEditingProvider(undefined);
                  (form.elements.namedItem("key") as HTMLInputElement).value =
                    "";
                }
              });
            }}
          >
            {stale && (
              <p role="alert">
                {t("errors.server.providerChanged")}{" "}
                <button
                  type="button"
                  onClick={() => setEditingProvider(undefined)}
                >
                  {t("customize.resetDraft")}
                </button>
              </p>
            )}
            <fieldset disabled={busy || stale}>
              <div className="pair">
                <label>
                  {t("agents.baseUrl")}
                  <input
                    type="url"
                    required
                    name="endpoint"
                    placeholder="http://host.docker.internal:11434/v1"
                    defaultValue={provider?.endpoint}
                  />
                </label>
                <label>
                  {t("agents.model")}
                  <input name="model" required defaultValue={provider?.model} />
                </label>
              </div>
              <label>
                {t("agents.apiKey")}{" "}
                {provider?.has_key ? t("agents.keepKey") : t("agents.optional")}
                <input name="key" type="password" autoComplete="new-password" />
              </label>
              {provider?.has_key && (
                <label>
                  <input type="checkbox" name="removeKey" />
                  {t("agents.removeKey")}
                </label>
              )}
              <div className="line">
                {(["workers", "timeout", "retries"] as const).map((k, i) => (
                  <label key={k}>
                    {
                      [
                        t("agents.concurrentRuns"),
                        t("agents.timeout"),
                        t("agents.retries"),
                      ][i]
                    }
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
              <small>{t("agents.providerHint")}</small>
              <div className="line">
                <button type="submit" disabled={busy}>
                  {t("agents.saveProvider")}
                </button>
                {provider && (
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() =>
                      act({ action: "test" }, t("agents.connectionOk"))
                    }
                  >
                    {t("agents.testConnection")}
                  </button>
                )}
              </div>
            </fieldset>
          </form>
        </details>
      )}
      {!draft && feedback}
      {token && (
        <div className="box">
          <label>
            {t("agents.tokenCopy")}
            <input readOnly value={token} onFocus={(e) => e.target.select()} />
          </label>
          <button type="button" onClick={() => show("")}>
            {t("agents.dismiss")}
          </button>
        </div>
      )}
      {lead && (
        <>
          <h3>{t("agents.presetTitle")}</h3>
          <div className="roster">
            {personas.map((a) => (
              <button type="button" key={a.name} onClick={() => set(a)}>
                <Bot />
                <b>{a.name}</b>
                {specialtyLabel(a.specialty, t)}
              </button>
            ))}
          </div>
        </>
      )}
      <h3>{t("agents.teammates")}</h3>
      {!data.agents.length && <div className="box">{t("agents.noAgents")}</div>}
      <div className="roster">
        {data.agents.map((a) => (
          <div key={a.id} className="box">
            <h3>
              <Bot /> {a.name}
            </h3>
            <span>{specialtyLabel(a.specialty, t)}</span>
            <div>
              <small>
                {!a.enabled
                  ? t("agents.disabled")
                  : data.activeAgents?.includes(a.id)
                    ? t("agents.working")
                    : a.mode === "External"
                      ? modeLabel(a.mode, t)
                      : a.mode === "Planning"
                        ? modeLabel(a.mode, t)
                        : triggerLabel(a.trigger_mode, t)}
              </small>
            </div>
            {data.tokenUsage
              ?.filter((v) => v.id === a.id)
              .map((v) => (
                <small key={v.id}>
                  {t("agents.lastUsed", {
                    date: v.token_last_used
                      ? new Date(v.token_last_used).toLocaleString(locale)
                      : t("agents.never"),
                  })}{" "}
                  ·{" "}
                  {v.token_expires
                    ? t("agents.expires", {
                        date: new Date(v.token_expires).toLocaleString(locale),
                      })
                    : t("agents.noExpiration")}
                </small>
              ))}
            {lead && (
              <div className="line">
                <button type="button" onClick={() => set(a)}>
                  {t("agents.edit")}
                </button>
                <button
                  type="button"
                  onClick={() =>
                    set({
                      ...a,
                      id: undefined,
                      name: t("agents.copyName", { name: a.name }),
                    })
                  }
                >
                  {t("agents.duplicate")}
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
                          revoke ? t("agents.tokenRevoked") : "",
                        );
                        show(r && "token" in r ? (r.token ?? "") : "");
                      }}
                    >
                      {revoke
                        ? t("agents.revokeToken")
                        : t("agents.issueToken")}
                    </button>
                  ))}
              </div>
            )}
          </div>
        ))}
      </div>
      <div className="toolbar">
        <h3>{t("agents.history")}</h3>
        <select
          className="scope"
          value={agent}
          disabled={pending}
          aria-label={t("agents.filterRuns")}
          onChange={(e) => change({ agent: e.target.value, cursors: [] })}
        >
          <option value="">{t("agents.allAgents")}</option>
          {data.agents.map((a) => (
            <option key={a.id} value={a.id}>
              {a.name}
            </option>
          ))}
        </select>
      </div>
      <div className="line">
        {!!cursors.length && (
          <button
            type="button"
            disabled={pending}
            onClick={() => change({ agent, cursors: cursors.slice(0, -1) })}
          >
            {t("agents.newerRuns")}
          </button>
        )}
        <span role="status">
          {pending
            ? t("agents.loadingRuns")
            : data.runs.length
              ? t("agents.page", { page: cursors.length + 1 })
              : t("agents.noRuns")}
        </span>
        {data.nextRun && (
          <button
            type="button"
            disabled={pending}
            onClick={() => {
              if (data.nextRun)
                change({ agent, cursors: [...cursors, data.nextRun] });
            }}
          >
            {t("agents.olderRuns")}
          </button>
        )}
      </div>
      {data.runs.map((r) => (
        <RunCard key={r.id} r={r} {...props} />
      ))}
      {draft && (
        <Dialog
          label={t("agents.detailsLabel")}
          title={
            <h2>
              {draft.id ? t("agents.editAgent") : t("agents.createAgent")}
            </h2>
          }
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
                      revision: draft.id ? draft.revision : undefined,
                      mode: draft.id ? draft.mode : values.mode,
                      enabled: !!values.enabled,
                    },
                  },
                  t("agents.agentSaved"),
                )
              )
                set(undefined);
            }}
          >
            <label>
              {t("agents.name")}
              <input
                name="name"
                required
                maxLength={48}
                defaultValue={draft.name}
              />
            </label>
            <label>
              {t("agents.role")}
              <input name="specialty" required defaultValue={draft.specialty} />
            </label>
            <label>
              {t("agents.capability")}
              <select
                name="mode"
                defaultValue={draft.mode}
                disabled={!!draft.id}
              >
                {["BDD", "Refinement", "Planning", "External"].map((v) => (
                  <option key={v} value={v}>
                    {modeLabel(v, t)}
                  </option>
                ))}
              </select>
            </label>
            <label>
              {t("agents.instructions")}
              <textarea
                name="instructions"
                required
                rows={6}
                defaultValue={draft.instructions}
              />
            </label>
            <label>
              {t("agents.taskTrigger")}
              <select name="trigger_mode" defaultValue={draft.trigger_mode}>
                {["Manual", "Assignment", "Ready queue"].map((v) => (
                  <option key={v} value={v}>
                    {triggerLabel(v, t)}
                  </option>
                ))}
              </select>
            </label>
            <small>{t("agents.triggerHint")}</small>
            <label>
              <input
                name="enabled"
                type="checkbox"
                defaultChecked={draft.enabled ?? true}
              />{" "}
              {t("agents.enabled")}
            </label>
            {feedback}
            <button type="submit" disabled={busy}>
              {t("agents.saveAgent")}
            </button>
          </form>
        </Dialog>
      )}
    </div>
  );
}
