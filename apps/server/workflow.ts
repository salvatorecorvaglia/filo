import type postgres from "postgres";
import { allowed, type Config } from "../../packages/contracts/config.ts";
import { validateValues } from "./customize.ts";
import { conflict as reject } from "./errors.ts";

// Call under the project row lock so capacity checks and writes are atomic.
export async function checkTransition(
  tx: postgres.TransactionSql,
  id: string,
  config: Config,
  old: postgres.Row | undefined,
  status: string,
  archived: boolean,
  input: Record<string, string | string[]> = {},
) {
  const column = config.columns.find((c) => c.id === status);
  if (!column) reject("Unknown workflow status.", 400);
  if (old && !allowed(config, old.status, status))
    reject("This transition is disabled.");
  const extras = await validateValues(tx, id, config, input, old?.extras);
  if (column.limit && !archived && (old?.status !== status || old.archived)) {
    const [row] =
      await tx`select count(*)::int total from tasks where project=${id} and status=${status} and not archived`;
    if (row.total >= column.limit)
      reject(`${column.name} is at its WIP limit (${column.limit}).`);
  }
  return { column, extras };
}
