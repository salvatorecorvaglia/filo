import type postgres from "postgres";
import { fail } from "./errors.ts";

const spacing = 1024;
const ceiling = 2_147_000_000;
export function nextRank(lower: number, upper?: number) {
  const rank =
    upper === undefined ? lower + spacing : Math.floor((lower + upper) / 2);
  return rank > lower && rank < ceiling ? rank : null;
}
export function rebalance(
  existing: number[],
  num: number,
  before: number | null,
) {
  const order = [...existing];
  order.splice(before === null ? order.length : order.indexOf(before), 0, num);
  const step = Math.max(
    1,
    Math.min(spacing, Math.floor(ceiling / order.length)),
  );
  return { order, step };
}
// The caller holds the project row lock for the entire operation.
export async function positionTask(
  tx: postgres.TransactionSql,
  id: string,
  num: number,
  status: string,
  before: number | null,
) {
  const lane = tx`project=${id} and status=${status} and num!=${num}`;
  const [target] =
    before === null
      ? []
      : await tx`select position from tasks where ${lane} and num=${before}`;
  if (before !== null && !target) fail(409, "destinationChanged");
  const [left] =
    await tx`select position from tasks where ${lane} ${target ? tx`and (position,num)<(${target.position},${before})` : tx``} order by position desc,num desc limit 1`;
  const lower = left?.position ?? 0;
  const rank = nextRank(lower, target?.position);
  if (rank !== null) {
    await tx`update tasks set position=${rank} where project=${id} and num=${num}`;
  } else {
    const rows =
      await tx`select num from tasks where ${lane} order by position,num`;
    const { order, step } = rebalance(
      rows.map((r) => r.num),
      num,
      before,
    );
    await tx`update tasks set position=x.pos*${step}::int from unnest(${order}::int[]) with ordinality as x(n,pos) where project=${id} and num=x.n and position!=x.pos*${step}::int`;
  }
}
