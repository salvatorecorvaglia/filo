import type { PlanningCommand } from "../../packages/contracts/api.ts";
import type { Snapshot } from "../../packages/contracts/tasks.ts";
export type PlanningProps = {
  data: Snapshot;
  lead: boolean;
  busy: boolean;
  send: (command: PlanningCommand) => Promise<boolean>;
};
