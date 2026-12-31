import type postgres from "postgres";
import type { Config } from "../../packages/contracts/config.ts";
import type { Task } from "../../packages/contracts/tasks.ts";

type Tx = postgres.TransactionSql;
export type ProjectSettings = {
  settings: Config | null;
  doing: number;
  review: number;
};
export type ProjectRow = ProjectSettings & {
  id: string;
  counter: number;
  revision: number;
};
export type WorkflowTask = Pick<
  Task,
  | "num"
  | "version"
  | "extras"
  | "assignee"
  | "status"
  | "archived"
  | "complete"
  | "sprint"
  | "labels"
> & { position: number };

export async function workflowTask(
  tx: Tx,
  project: string,
  num: number,
): Promise<WorkflowTask | undefined> {
  const [task] = await tx<
    WorkflowTask[]
  >`select num,version,extras,assignee,status,archived,complete,sprint,labels,position from tasks where project=${project} and num=${num}`;
  return task;
}

export function projectPeople(
  tx: Tx,
  project: string,
  purpose: "assignment" | "field",
  account?: string,
) {
  return tx<{ id: string; name: string }[]>`select id,name from accounts
where (role in ('Owner','Admin') or id in (
 select account from memberships where project=${project}
 ${purpose === "assignment" ? tx`and role!='Viewer'` : tx``}
)) ${account ? tx`and id=${account}` : tx``} order by name`;
}

// Both queue consumers alias the candidate task as t.
export function agentReadyPredicate(tx: Tx) {
  return tx`t.assignee is null and t.status='Ready' and lower(t.labels)~'(^|,)[[:space:]]*agent-ready[[:space:]]*(,|$)'`;
}
