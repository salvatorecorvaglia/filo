import { useState } from "react";
import type { Run } from "../../packages/contracts/agents.ts";
import type { AgentCommand } from "../../packages/contracts/api.ts";
import { agentResponse } from "../../packages/contracts/api.ts";
import type { Snapshot } from "../../packages/contracts/tasks.ts";
import { api, errorMessage } from "./api.ts";
import type { HistoryPage } from "./useProjectSnapshot.ts";
export type Props = {
  data: Snapshot;
  taskIndex: Map<number, Snapshot["tasks"][number]>;
  history: HistoryPage;
  change: (page: HistoryPage) => void;
  pending: boolean;
  lead: boolean;
  viewer: boolean;
  reviewReady: boolean;
  path: string;
  refresh: () => Promise<void>;
};
export const active = (r: Run) => r.state === "queued" || r.state === "working";
export function useAgentActions({ path, refresh }: Props) {
  const [busy, wait] = useState(false),
    [error, warn] = useState(""),
    [notice, note] = useState("");
  async function act(payload: AgentCommand, message = "") {
    wait(true);
    warn("");
    note("");
    try {
      const response = await api(`${path}/agents`, payload);
      await refresh();
      note(message);
      return agentResponse.parse(response);
    } catch (e) {
      warn(errorMessage(e));
    } finally {
      wait(false);
    }
  }
  return {
    act,
    busy,
    feedback: error ? (
      <p role="alert">{error}</p>
    ) : notice ? (
      <p role="status">{notice}</p>
    ) : null,
  };
}
