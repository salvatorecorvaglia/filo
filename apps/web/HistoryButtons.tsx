import type { ReactNode } from "react";
import { useTranslation } from "react-i18next";
import type { Props } from "./useAgentActions.tsx";

export function HistoryButtons({
  kind,
  children,
  data,
  history,
  change,
  pending,
}: Pick<Props, "data" | "history" | "change" | "pending"> & {
  children?: ReactNode;
  kind: "activity" | "runs";
}) {
  const { t } = useTranslation();
  const activity = kind === "activity";
  const events = history.activity ?? [];
  const back = activity ? events.length : history.cursors.length;
  const next = activity ? data.nextActivity : data.nextRun;
  if (!back && !next && !children) return null;
  return (
    <div className="line">
      {!!back && (
        <button
          type="button"
          disabled={pending}
          onClick={() =>
            change(
              activity
                ? { ...history, activity: events.slice(0, -1) }
                : { ...history, cursors: history.cursors.slice(0, -1) },
            )
          }
        >
          {t(activity ? "drawer.newerActivity" : "agents.newerRuns")}
        </button>
      )}
      {children}
      {next && (
        <button
          type="button"
          disabled={pending}
          onClick={() =>
            change(
              activity
                ? { ...history, activity: [...events, Number(next)] }
                : { ...history, cursors: [...history.cursors, String(next)] },
            )
          }
        >
          {t(activity ? "drawer.olderActivity" : "agents.olderRuns")}
        </button>
      )}
    </div>
  );
}
