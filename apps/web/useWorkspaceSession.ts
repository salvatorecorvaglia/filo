import { useEffect, useState } from "react";
import {
  type Session,
  session as sessionSchema,
} from "../../packages/contracts/api.ts";
import { api, errorMessage, invalidate, sessionBlocked } from "./api.ts";
import { retainsAccess } from "./sessionAccess.ts";
import { local, tabStore } from "./storage.ts";

export function useWorkspaceSession() {
  const [Board, loadBoard] = useState<typeof import("./Board.tsx").Board>();
  const [session, setSession] = useState<Session>();

  const [startupError, setStartupError] = useState("");

  useEffect(() => {
    if (session || startupError) return;
    const controller = new AbortController();
    const { signal } = controller;
    async function load() {
      const result = sessionSchema.parse(
        await api("session", undefined, signal),
      );
      if (signal.aborted || sessionBlocked()) return;
      if (result.projects?.length) {
        const board = await import("./Board.tsx");
        if (signal.aborted || sessionBlocked()) return;
        loadBoard(() => board.Board);
      }
      setSession(result);
    }
    void load().catch((e) => {
      if (!signal.aborted) setStartupError(errorMessage(e));
    });
    return () => controller.abort();
  }, [session, startupError]);
  function retry() {
    setStartupError("");
  }
  const [preferredProject, selectProject] = useState(
    () => tabStore.getItem("project") ?? local.getItem("project"),
  );
  const project =
    session?.projects?.find((p) => p.id === preferredProject) ??
    session?.projects?.[0];
  useEffect(() => {
    if (project) {
      tabStore.setItem("project", project.id);
      selectProject(project.id);
    }
  }, [project]);
  useEffect(() => {
    if (!session?.user) return;
    let active: AbortController | undefined;
    const refresh = async () => {
      if (sessionBlocked()) return;
      active?.abort();
      const request = new AbortController();
      active = request;
      try {
        const next = sessionSchema.parse(
          await api("session", undefined, request.signal),
        );
        if (request.signal.aborted || sessionBlocked()) return;
        if (!retainsAccess(session, next, project ? [project] : [])) {
          invalidate();
          return;
        }
        if (!Board && next.projects?.length) {
          const module = await import("./Board.tsx");
          if (request.signal.aborted || sessionBlocked()) return;
          loadBoard(() => module.Board);
        }
        setSession(next);
      } catch {
        // Keep the current workspace during transient network failures.
      }
    };
    window.addEventListener("focus", refresh);
    window.addEventListener("filo-catalog", refresh);
    const timer = !project ? window.setInterval(refresh, 30000) : undefined;
    return () => {
      active?.abort();
      clearInterval(timer);
      window.removeEventListener("focus", refresh);
      window.removeEventListener("filo-catalog", refresh);
    };
  }, [session, project, Board]);

  return { session, project, selectProject, Board, startupError, retry };
}
