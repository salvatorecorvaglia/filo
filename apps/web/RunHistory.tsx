import { useTranslation } from "react-i18next";
import { RunCard } from "./AgentWork.tsx";
import type { Props } from "./useAgentActions.tsx";
import type { HistoryPage } from "./useProjectSnapshot.ts";
export function RunHistory(
  props: Props & {
    history: HistoryPage;
    pending: boolean;
    change: (page: HistoryPage) => void;
  },
) {
  const { t } = useTranslation();
  const { data } = props;
  const {
    history: { agent, cursors },
    pending,
    change,
  } = props;
  return (
    <>
      {" "}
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
    </>
  );
}
