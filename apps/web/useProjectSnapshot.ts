import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
} from "react";
import type { PlanningCommand } from "../../packages/contracts/api.ts";
import type { TaskCommand } from "../../packages/contracts/tasks.ts";
import {
  compactSnapshot,
  detailSnapshot,
  type Snapshot,
} from "../../packages/contracts/tasks.ts";
import { ApiError, api, errorMessage } from "./api.ts";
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
  const [data, set] = useState<Snapshot>();
  const [error, warn] = useState("");
  const [connection, connect] = useState<
    "connecting" | "disconnected" | "live"
  >("connecting");
  const [updating, update] = useState(false);
  const [stale, markStale] = useState(false);
  const epoch = useRef(0);
  const [busy, wait] = useState(false);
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
      const params = new URLSearchParams({ view, compact: "1" });
      if (view === "planning") params.set("history", "lazy");
      if (task) params.set("detail", "1");
      else {
        if (requestedOptions.archives) params.set("archives", "1");
        if (requestedOptions.descriptions) params.set("descriptions", "1");
      }
      const activity = pageRequest.activity?.at(-1);
      if (activity && task) params.set("beforeActivity", String(activity));
      if (task) params.set("task", String(task));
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
      update(true);
      try {
        const snapshot = await api(
          url,
          undefined,
          AbortSignal.any([controller.signal, AbortSignal.timeout(15000)]),
        );
        if (controller.signal.aborted) return false;
        if (
          expectedRole &&
          snapshot &&
          typeof snapshot === "object" &&
          "projectRole" in snapshot &&
          snapshot.projectRole !== expectedRole
        ) {
          location.reload();
          return false;
        }
        if (task) {
          const detail = detailSnapshot.parse(snapshot);
          if (
            !detail.tasks.some(
              (t) => t.num === task && t.description !== undefined,
            )
          )
            throw Error("Task not found");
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
            revision.current = full.revision;
            set(full);
            setLoadedOptions(requestedOptions);
          } else
            set((current) => {
              if (!current) return current;
              const incoming = new Map(detail.tasks.map((t) => [t.num, t]));
              const tasks = current.tasks.map((t) => {
                const fresh = incoming.get(t.num);
                incoming.delete(t.num);
                return fresh ? { ...t, ...fresh } : t;
              });
              return {
                ...current,
                activity: detail.activity,
                tasks: tasks.concat([...incoming.values()]),
                nextActivity: detail.nextActivity,
              };
            });
        } else {
          const full = compactSnapshot.parse(snapshot);
          revision.current = full.revision;
          set(full);
          setLoadedOptions(requestedOptions);
        }
        lastPage.current = pageRequest;
        setDisplayed(pageRequest);
        setPending(false);
        setLoadedTask(task);
        setSyncError("");
        if (epoch.current === generation) markStale(false);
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
          else update(false);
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
    let stopped = false;
    let failures = 0;
    let retry = 0,
      pending = 0,
      stable = 0,
      deadline = 0;
    let socket: WebSocket | undefined;
    function disconnect() {
      if (stopped || retry) return;
      epoch.current++;
      connect("disconnected");
      clearTimeout(stable);
      clearTimeout(deadline);
      clearTimeout(pending);
      pending = 0;
      const delay = Math.min(30000, 1000 * 2 ** Math.min(failures++, 5));
      retry = window.setTimeout(
        () => {
          retry = 0;
          if (!navigator.onLine) return;
          start();
        },
        delay * (0.5 + Math.random() * 0.5),
      );
    }
    function start() {
      if (stopped || socket) return;
      if (!navigator.onLine) {
        connect("disconnected");
        return;
      }
      const url = new URL(`/api/v1/${path}/live`, location.href);
      url.protocol = location.protocol === "https:" ? "wss:" : "ws:";
      const client = new WebSocket(url);
      socket = client;
      deadline = window.setTimeout(() => client.close(), 15000);
      client.onopen = () => {
        clearTimeout(deadline);
        if (failures) {
          epoch.current++;
          markStale(true);
        }
        connect("live");
        stable = window.setTimeout(() => {
          failures = 0;
        }, 10000);
      };
      // The server sends a refresh on every connection, including reconnects.
      client.onmessage = () => {
        if (initial) {
          clearTimeout(initial);
          initial = 0;
          void refresh();
          return;
        }
        if (!pending)
          pending = window.setTimeout(() => {
            pending = 0;
            void refresh();
          }, 100);
      };
      client.onclose = () => {
        socket = undefined;
        if (failures) void refresh();
        disconnect();
      };
    }
    function offline() {
      socket?.close();
      disconnect();
    }
    function online() {
      clearTimeout(retry);
      retry = 0;
      start();
    }
    // Subscribe before reading so the server handshake doubles as the first
    // refresh. Fall back to HTTP when the socket is slow or unavailable.
    let initial = window.setTimeout(() => {
      initial = 0;
      void refresh();
    }, 12);
    start();
    window.addEventListener("focus", refresh);
    window.addEventListener("online", online);
    window.addEventListener("offline", offline);
    return () => {
      stopped = true;
      mounted.current = false;
      request.current?.controller.abort();
      request.current = null;
      for (const timer of [initial, retry, pending, stable, deadline])
        clearTimeout(timer);
      if (socket) {
        socket.onopen = socket.onmessage = socket.onclose = null;
        socket.close();
      }
      window.removeEventListener("focus", refresh);
      window.removeEventListener("online", online);
      window.removeEventListener("offline", offline);
    };
  }, [path, refresh]);
  async function afterSave() {
    if (history.current.activity?.length)
      history.current = { ...history.current, activity: [] };
    saved.current++;
    return refresh();
  }
  async function mutate(
    payload: TaskCommand | PlanningCommand,
    endpoint: string,
  ) {
    wait(true);
    warn("");
    try {
      await api(endpoint, payload);
      await afterSave();
      // A committed write must never be resubmitted on a read failure.
      return true;
    } catch (e) {
      warn(errorMessage(e));
      if (e instanceof ApiError && e.status === 409) void refresh();
      return false;
    } finally {
      wait(false);
    }
  }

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
    send: (command: TaskCommand) => mutate(command, path),
    sendPlanning: (command: PlanningCommand) =>
      mutate(command, `${path}/planning`),
  };
}
