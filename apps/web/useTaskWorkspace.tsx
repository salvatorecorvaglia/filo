import { useEffect, useMemo, useState } from "react";
import { useTranslation } from "react-i18next";
import type { Task } from "../../packages/contracts/tasks.ts";
import { TaskDrawer } from "./TaskDrawer.tsx";
import { useProjectSnapshot } from "./useProjectSnapshot.ts";

export function useTaskWorkspace(
  path: string,
  page: string,
  role: string,
  user: string,
  archives = false,
  descriptions = false,
) {
  const { t } = useTranslation();
  const [draft, setDraft] = useState<Task>();
  const [quick, setQuick] = useState(false);
  const viewer = role === "Viewer" || role === "Commenter";
  const canComment = role !== "Viewer";
  const snapshot = useProjectSnapshot(
    path,
    page,
    user,
    draft?.num,
    archives,
    descriptions,
    role,
  );
  const {
    data,
    loadedTask,
    syncError,
    saved,
    refresh,
    status,
    error,
    history,
    changeHistory,
    historyPending,
    send,
    warn,
    busy,
  } = snapshot;
  const taskIndex = useMemo(
    () => new Map(data?.tasks.map((task) => [task.num, task])),
    [data],
  );
  useEffect(() => {
    if (
      !draft?.num ||
      draft.description !== undefined ||
      loadedTask !== draft.num
    )
      return;
    const full = taskIndex.get(draft.num);
    if (full?.version === draft.version && full.description !== undefined)
      setDraft(full);
  }, [draft, loadedTask, taskIndex]);
  const [connectionNotice, setConnectionNotice] = useState<
    "interrupted" | "recovered"
  >();
  useEffect(() => {
    if (status === "disconnected" || syncError)
      setConnectionNotice("interrupted");
    else if (status === "live")
      setConnectionNotice((previous) =>
        previous === "interrupted" ? "recovered" : previous,
      );
  }, [status, syncError]);
  const syncAlert = syncError ? (
    <div role="alert">
      {saved ? `${t("board.savedOutdated")} ` : ""}
      <span>{syncError}</span>{" "}
      <button type="button" onClick={() => void refresh()}>
        {t("board.retryRefresh")}
      </button>
    </div>
  ) : status === "disconnected" ? (
    <p className="result-notice" role="status">
      {t("common.interrupted")}{" "}
      <button type="button" onClick={() => void refresh()}>
        {t("board.retryRefresh")}
      </button>
    </p>
  ) : null;

  const alert = (
    <>
      <span className="sr-only" role="status">
        {connectionNotice === "recovered" && t("common.recovered")}
      </span>
      {error && <p role="alert">{error}</p>}
    </>
  );
  const drawer = data && draft && (
    <TaskDrawer
      {...{
        draft,
        quick,
        data,
        viewer,
        canComment,
        taskIndex,
        history,
        change: changeHistory,
        pending: historyPending,
        send,
        alert,
        syncAlert,
        edit: (next) => {
          setQuick(false);
          setDraft(next);
        },
        warn,
        loadedTask,
        syncError,
        busy,
      }}
    />
  );
  return {
    ...snapshot,
    setQuick,
    draft,
    setDraft,
    viewer,
    alert,
    syncAlert,
    drawer,
  };
}
