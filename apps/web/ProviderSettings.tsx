import { Settings2 } from "lucide-react";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import type { Props, useAgentActions } from "./useAgentActions.tsx";
export function ProviderSettings({
  provider,
  act,
  busy,
}: { provider: Props["data"]["provider"] } & Pick<
  ReturnType<typeof useAgentActions>,
  "act" | "busy"
>) {
  const { t } = useTranslation();
  const [editingProvider, setEditingProvider] = useState<number>();
  const revision = provider?.revision ?? 0;
  const stale = editingProvider !== undefined && editingProvider !== revision;
  return (
    <details className="box" open={!provider || stale}>
      <summary>
        <Settings2 />{" "}
        {t(provider ? "agents.modelProvider" : "agents.connectProvider")}
      </summary>
      {!provider && <p>{t("agents.setupHelp")}</p>}
      <form
        key={editingProvider ?? revision}
        onChange={() => setEditingProvider((previous) => previous ?? revision)}
        onSubmit={(e) => {
          e.preventDefault();
          if (stale || busy) return;
          const form = e.currentTarget;
          const v = Object.fromEntries(new FormData(form));
          void act(
            {
              action: "configure",
              settings: {
                endpoint: String(v.endpoint),
                model: String(v.model),
                key: String(v.key ?? ""),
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
              (form.elements.namedItem("key") as HTMLInputElement).value = "";
            }
          });
        }}
      >
        {stale && (
          <p role="alert">
            {t("errors.server.providerChanged")}{" "}
            <button type="button" onClick={() => setEditingProvider(undefined)}>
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
          <details className="provider-options">
            <summary>{t("agents.advanced")}</summary>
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
          </details>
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
  );
}
