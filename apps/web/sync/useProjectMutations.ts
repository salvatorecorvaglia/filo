import { useCallback, useRef, useState } from "react";
import {
  acknowledged,
  type PlanningCommand,
  taskChanged,
} from "../../../packages/contracts/api.ts";
import type { TaskCommand } from "../../../packages/contracts/tasks.ts";
import { ApiError, api, errorMessage } from "../api.ts";
import { beginOperation } from "./operations.ts";
export function useProjectMutations(
  path: string,
  user: string,
  afterSave: () => Promise<boolean>,
  refresh: () => Promise<boolean>,
) {
  const submitting = useRef(false);
  const [busy, setBusy] = useState(false);
  const [error, warn] = useState("");
  const mutate = useCallback(
    async (payload: TaskCommand | PlanningCommand, endpoint: string) => {
      if (submitting.current) return false;
      submitting.current = true;
      let operation: Awaited<ReturnType<typeof beginOperation>> | undefined;
      const keyed =
        payload.type === "create" ||
        payload.type === "comment" ||
        payload.type === "plan";
      setBusy(true);
      warn("");
      try {
        if (keyed) operation = await beginOperation(user, endpoint, payload);
        const result = await api(endpoint, payload, undefined, operation?.key);
        (endpoint === path ? taskChanged : acknowledged).parse(result);
        operation?.finish();
        await afterSave();
        // A committed write must never be resubmitted on a read failure.
        return true;
      } catch (e) {
        if (
          e instanceof ApiError &&
          e.status >= 400 &&
          e.status < 500 &&
          e.status !== 408 &&
          e.status !== 429
        )
          operation?.finish();
        warn(errorMessage(e));
        if (e instanceof ApiError && e.status === 409) void refresh();
        return false;
      } finally {
        submitting.current = false;
        setBusy(false);
      }
    },
    [afterSave, path, refresh, user],
  );

  return {
    busy,
    error,
    warn,
    send: useCallback(
      (command: TaskCommand) => mutate(command, path),
      [mutate, path],
    ),
    sendPlanning: (command: PlanningCommand) =>
      mutate(command, `${path}/planning`),
  };
}
