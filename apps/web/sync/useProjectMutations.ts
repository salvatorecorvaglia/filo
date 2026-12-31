import { useState } from "react";
import type { PlanningCommand } from "../../../packages/contracts/api.ts";
import type { TaskCommand } from "../../../packages/contracts/tasks.ts";
import { ApiError, api, errorMessage } from "../api.ts";
export function useProjectMutations(
  path: string,
  afterSave: () => Promise<boolean>,
  refresh: () => Promise<boolean>,
) {
  const [busy, setBusy] = useState(false);
  const [error, warn] = useState("");
  async function mutate(
    payload: TaskCommand | PlanningCommand,
    endpoint: string,
  ) {
    setBusy(true);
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
      setBusy(false);
    }
  }

  return {
    busy,
    error,
    warn,
    send: (command: TaskCommand) => mutate(command, path),
    sendPlanning: (command: PlanningCommand) =>
      mutate(command, `${path}/planning`),
  };
}
