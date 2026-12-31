import type { ReactNode } from "react";
import { useTranslation } from "react-i18next";
import type { Snapshot } from "../../packages/contracts/tasks.ts";
import type { HistoryPage } from "./useProjectSnapshot.ts";

export function HistoryButtons({
  children,
  data,
  history,
  change,
  pending,
}: {
  children?: ReactNode;
  data: Snapshot;
  history: HistoryPage;
  change: (page: HistoryPage) => void;
  pending: boolean;
}) {
  const { t } = useTranslation();
  const events = history.activity ?? [];
  const next = data.nextActivity;
  if (!events.length && !next && !children) return null;
  return (
    <div className="line">
      {!!events.length && (
        <button
          type="button"
          disabled={pending}
          onClick={() => change({ ...history, activity: events.slice(0, -1) })}
        >
          {t("drawer.newerActivity")}
        </button>
      )}
      {children}
      {next && (
        <button
          type="button"
          disabled={pending}
          onClick={() =>
            change({ ...history, activity: [...events, Number(next)] })
          }
        >
          {t("drawer.olderActivity")}
        </button>
      )}
    </div>
  );
}
