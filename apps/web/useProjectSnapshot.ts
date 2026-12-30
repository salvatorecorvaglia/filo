import { useEffect, useRef, useState } from "react";
import {
  projectSnapshot,
  type Snapshot,
} from "../../packages/contracts/tasks.ts";
import { api, errorMessage } from "./api.ts";
export function useProjectSnapshot(
  path: string,
  page: string,
  taskNum?: number,
) {
  const [data, set] = useState<Snapshot>();
  const [error, warn] = useState("");
  const [live, connect] = useState(false);
  const [busy, wait] = useState(false);
  const selected = useRef<number>(0);
  selected.current = taskNum ?? 0;
  const request = useRef<AbortController | null>(null);
  const mounted = useRef(true);
  const [syncError, setSyncError] = useState("");
  const [loadedTask, setLoadedTask] = useState(0);
  const saved = useRef(false);
  async function refresh() {
    if (!mounted.current) return false;
    request.current?.abort();
    const controller = new AbortController();
    request.current = controller;
    const task = selected.current;
    try {
      const snapshot = await api(
        path +
          (page === "Extensions" || page === "Agents"
            ? "?library=1"
            : "?view=" +
              (page === "Planning" ? "planning" : "board") +
              (selected.current ? `&task=${selected.current}` : "")),
        undefined,
        AbortSignal.any([controller.signal, AbortSignal.timeout(15000)]),
      );
      if (controller.signal.aborted) return false;
      set(projectSnapshot.parse(snapshot));
      setLoadedTask(task);
      setSyncError("");
      saved.current = false;
      return true;
    } catch (e) {
      if (!controller.signal.aborted) setSyncError(errorMessage(e));
      return false;
    } finally {
      if (request.current === controller) request.current = null;
    }
  }
  useEffect(() => {
    if (taskNum) void refresh();
    else {
      setLoadedTask(0);
      if (request.current && !selected.current) void refresh();
    }
  }, [taskNum]);
  useEffect(() => {
    mounted.current = true;
    let pending = 0;
    let stopped = false,
      timer: number,
      socket: WebSocket;
    function start() {
      socket = new WebSocket(
        (location.protocol === "https:" ? "wss://" : "ws://") +
          location.host +
          "/api/v1/" +
          path +
          "/live",
      );
      socket.onopen = () => connect(true);
      socket.onmessage = () => {
        if (!pending && !stopped)
          pending = window.setTimeout(() => {
            pending = 0;
            void refresh();
          }, 100);
      };
      socket.onclose = () => {
        connect(false);
        if (!stopped) {
          void refresh();
          timer = window.setTimeout(start, 5000);
        }
      };
    }
    void refresh();
    start();
    window.addEventListener("focus", refresh);
    return () => {
      stopped = true;
      mounted.current = false;
      request.current?.abort();
      clearTimeout(timer);
      clearTimeout(pending);
      socket.close();
      window.removeEventListener("focus", refresh);
    };
  }, [path]);
  async function afterSave() {
    saved.current = true;
    await refresh();
  }
  async function send(payload: object, planning = false) {
    wait(true);
    warn("");
    try {
      await api(path + (planning ? "/planning" : ""), payload);
      await afterSave();
      return true;
    } catch (e) {
      warn(errorMessage(e));
      return false;
    } finally {
      wait(false);
    }
  }

  return {
    data,
    error,
    warn,
    live,
    busy,
    syncError,
    loadedTask,
    saved: saved.current,
    refresh,
    afterSave,
    send,
  };
}
