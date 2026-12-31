import { Bot, Plus } from "lucide-react";
import { useState } from "react";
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

import { AgentEditor } from "./AgentEditor.tsx";
import { ProviderSettings } from "./ProviderSettings.tsx";
import { RunHistory } from "./RunHistory.tsx";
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
  const provider = data.provider;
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
        <ProviderSettings provider={provider} act={act} busy={busy} />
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
      <RunHistory {...props} />
      {draft && (
        <AgentEditor
          draft={draft}
          onClose={() => set(undefined)}
          act={act}
          busy={busy}
          feedback={feedback}
        />
      )}{" "}
    </div>
  );
}
