import { useTranslation } from "react-i18next";
import { RunCard } from "./AgentWork.tsx";
import { HistoryButtons } from "./HistoryButtons.tsx";
import type { Props } from "./useAgentActions.tsx";
export function RunHistory(props: Props) {
  const { t } = useTranslation();
  const { data } = props;
  const {
    history: { agent, cursors },
    pending,
    change,
  } = props;
  return (
    <>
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
      <HistoryButtons {...props} kind="runs">
        <span role="status">
          {pending
            ? t("agents.loadingRuns")
            : data.runs.length
              ? t("agents.page", { page: cursors.length + 1 })
              : t("agents.noRuns")}
        </span>
      </HistoryButtons>
      {data.runs.map((r) => (
        <RunCard key={r.id} r={r} {...props} />
      ))}
    </>
  );
}
