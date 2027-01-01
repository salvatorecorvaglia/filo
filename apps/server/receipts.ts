import type postgres from "postgres";
import { z } from "zod";
import { digest } from "./access.ts";
import { fail } from "./errors.ts";

// Call only after locking the project and rechecking authorization. Concurrent
// retries then see the committed result, and rollback leaves no receipt.
export async function receipt<T extends { num: number } | { ok: true }>(
  tx: postgres.TransactionSql,
  project: string,
  actor: string,
  key: unknown,
  command: unknown,
  schema: z.ZodType<T>,
) {
  if (key === undefined) return;
  const operation = z.uuid().parse(key);
  const fingerprint = digest(JSON.stringify(command));
  const [existing] =
    await tx`select fingerprint,response from mutation_receipts where project=${project} and actor=${actor} and operation=${operation}`;
  if (existing && existing.fingerprint !== fingerprint)
    fail(409, "operationConflict");
  return {
    result: existing ? schema.parse(existing.response) : undefined,
    async save(response: T) {
      await tx`insert into mutation_receipts(project,actor,operation,fingerprint,response) values(${project},${actor},${operation},${fingerprint},${tx.json(response)})`;
    },
  };
}
