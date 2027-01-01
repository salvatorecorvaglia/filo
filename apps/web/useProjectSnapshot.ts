import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
} from "react";
import {
  compactSnapshot,
  detailSnapshot,
  type Snapshot,
} from "../../packages/contracts/tasks.ts";
import { api, errorMessage, invalidate } from "./api.ts";
import i18n from "./i18n.ts";
import {
  type Connection,
  subscribeToProject,
} from "./sync/projectConnection.ts";
import {
  mergeDetail,
  reuseSnapshot,
  snapshotParams,
} from "./sync/snapshotData.ts";
import { useProjectMutations } from "./sync/useProjectMutations.ts";
export type HistoryPage = {
  activity?: number[];
};
type Flight = {
  url: string;
  controller: AbortController;
  queued?: Promise<boolean>;
  finish?: (value: boolean | Promise<boolean>) => void;
};
export function useProjectSnapshot(
  path: string,
  page: string,
  user: string,
  taskNum?: number,
  archives = false,
  descriptions = false,
  expectedRole?: string,
) {
  const view = page === "Planning" ? "planning" : "board";
  const history = useRef<HistoryPage>({});
  const [displayed, setDisplayed] = useState(history.current);
  const [historyPending, setPending] = useState(false);
  const lastPage = useRef(history.current);
  const [data, setData] = useState<Snapshot>();
  const [connection, setConnection] = useState<Connection>("connecting");
  const [updating, setUpdating] = useState(false);
  const [stale, setStale] = useState(false);
  const epoch = useRef(0);
  const selected = useRef<number>(0);

  const [loadedOptions, setLoadedOptions] = useState({
    archives: false,
    descriptions: false,
  });
  const options = useRef({ archives, descriptions });
  const request = useRef<Flight | null>(null);
  const mounted = useRef(true);
  const [syncError, setSyncError] = useState("");
  const [loadedTask, setLoadedTask] = useState(0);
  const saved = useRef(0);
  const revision = useRef<number>(-1);
  const refresh = useCallback(
    async function refresh(): Promise<boolean> {
      if (!mounted.current) return false;

      const task = selected.current;
      const pageRequest = history.current;
      const requestedOptions = options.current;
      const params = snapshotParams(
        view,
        task,
        requestedOptions,
        pageRequest.activity?.at(-1),
      );
      const url = `${path}?${params}`;
      const active = request.current;
      if (active?.url === url) {
        active.queued ??= new Promise<boolean>((resolve) => {
          active.finish = resolve;
        });
        return active.queued;
      }
      active?.controller.abort();
      const controller = new AbortController();
      const flight: Flight = { url, controller };
      request.current = flight;
      const generation = epoch.current;
      const saving = saved.current;
      setUpdating(true);
      try {
        const snapshot = await api(
          url,
          undefined,
          AbortSignal.any([controller.signal, AbortSignal.timeout(15000)]),
        );
        if (controller.signal.aborted) return false;
        function changed(role?: string) {
          if (!expectedRole || !role || role === expectedRole) return false;
          invalidate();
          return true;
        }
        if (task) {
          const detail = detailSnapshot.parse(snapshot);
          if (changed(detail.projectRole)) return false;
          if (
            !detail.tasks.some(
              (t) => t.num === task && t.description !== undefined,
            )
          )
            throw Error(i18n.t("errors.server.taskNotFound"));
          if (
            detail.revision !== undefined &&
            detail.revision !== revision.current
          ) {
            params.delete("detail");
            if (requestedOptions.archives) params.set("archives", "1");
            if (requestedOptions.descriptions) params.set("descriptions", "1");
            const full = compactSnapshot.parse(
              await api(`${path}?${params}`, undefined, controller.signal),
            );
            if (controller.signal.aborted) return false;
            if (changed(full.projectRole)) return false;
            revision.current = full.revision;
            setData((current) => reuseSnapshot(current, full));
            setLoadedOptions(requestedOptions);
          } else setData((current) => mergeDetail(current, detail));
        } else {
          const full = compactSnapshot.parse(snapshot);
          if (changed(full.projectRole)) return false;
          revision.current = full.revision;
          setData((current) => reuseSnapshot(current, full));
          setLoadedOptions(requestedOptions);
        }
        lastPage.current = pageRequest;
        setDisplayed(pageRequest);
        setPending(false);
        setLoadedTask(task);
        setSyncError("");
        if (epoch.current === generation) setStale(false);
        if (saved.current === saving) saved.current = 0;
        return true;
      } catch (e) {
        if (!controller.signal.aborted) {
          setSyncError(errorMessage(e));
          history.current = lastPage.current;
          setPending(false);
        }
        return false;
      } finally {
        if (request.current === flight) {
          request.current = null;
          if (flight.finish) flight.finish(refresh());
          else setUpdating(false);
        } else flight.finish?.(false);
      }
    },
    [path, view, expectedRole],
  );
  useLayoutEffect(() => {
    const previous = selected.current;
    selected.current = taskNum ?? 0;
    if (previous !== selected.current) {
      history.current = {};
      lastPage.current = history.current;
      setDisplayed(history.current);
      setPending(false);
    }
    setLoadedTask(0);
    if (taskNum || request.current || (previous && !saved.current))
      void refresh();
  }, [taskNum, refresh]);
  useLayoutEffect(() => {
    const old = options.current;
    options.current = { archives, descriptions };
    if (
      !selected.current &&
      (old.archives !== archives || old.descriptions !== descriptions)
    )
      void refresh();
  }, [archives, descriptions, refresh]);
  useEffect(() => {
    mounted.current = true;
    const unsubscribe = subscribeToProject(
      path,
      refresh,
      setConnection,
      (reconnected) => {
        epoch.current++;
        if (reconnected) setStale(true);
      },
    );
    return () => {
      mounted.current = false;
      request.current?.controller.abort();
      request.current = null;
      unsubscribe();
    };
  }, [path, refresh]);
  const afterSave = useCallback(async () => {
    if (history.current.activity?.length)
      history.current = { ...history.current, activity: [] };
    saved.current++;
    return refresh();
  }, [refresh]);
  const { busy, error, warn, send, sendPlanning } = useProjectMutations(
    path,
    user,
    afterSave,
    refresh,
  );
  return {
    missingResults:
      (archives && !loadedOptions.archives) ||
      (descriptions && !loadedOptions.descriptions),
    history: displayed,
    historyPending,
    changeHistory: (next: HistoryPage) => {
      history.current = next;
      setPending(true);
      warn("");
      void refresh();
    },
    data,
    error,
    warn,
    status:
      connection !== "live"
        ? connection
        : syncError || stale
          ? "stale"
          : updating
            ? "syncing"
            : "live",
    busy,
    syncError,
    loadedTask,
    saved: !!saved.current,
    refresh,
    afterSave,
    send,
    sendPlanning,
  };
}
