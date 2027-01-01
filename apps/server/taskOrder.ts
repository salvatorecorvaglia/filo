import type postgres from "postgres";
import { fail } from "./errors.ts";

const spacing = 1024;
const ceiling = 2_147_000_000;
function rankStep(count: number) {
  return Math.max(1, Math.min(spacing, Math.floor((ceiling - 1) / count)));
}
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
  const step = rankStep(order.length);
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

// Reserve a contiguous batch under the project lock. Only compact the target
// lane when the entire batch cannot fit with normal spacing.
export async function appendRanks(
  tx: postgres.TransactionSql,
  id: string,
  status: string,
  nums: number[],
) {
  if (!nums.length) return [];
  const [last] =
    await tx`select position from tasks where project=${id} and status=${status} order by position desc,num desc limit 1`;
  const lower = last?.position ?? 0;
  if (nextRank(lower + (nums.length - 1) * spacing) !== null)
    return nums.map((_, i) => lower + (i + 1) * spacing);
  const rows =
    await tx`select num from tasks where project=${id} and status=${status} and num<>all(${nums}::int[]) order by position,num`;
  const step = rankStep(rows.length + nums.length);
  if (rows.length)
    await tx`update tasks set position=x.pos*${step}::int from unnest(${rows.map((r) => r.num)}::int[]) with ordinality as x(n,pos) where project=${id} and num=x.n and position!=x.pos*${step}::int`;
  return nums.map((_, i) => (rows.length + i + 1) * step);
}
