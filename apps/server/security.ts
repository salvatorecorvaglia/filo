import type postgres from "postgres";

export async function audit(
  tx: postgres.TransactionSql,
  actor: string,
  action: string,
  project: string | null = null,
  subject: string | null = null,
) {
  await tx`insert into security_events(actor,action,project,subject) values(${actor},${action},${project},${subject})`;
}

export async function cleanup(db: postgres.Sql) {
  await db`delete from mutation_receipts where (project,actor,operation) in (select project,actor,operation from mutation_receipts where recorded<now()-interval '24 hours' order by recorded limit 5000)`;
  await db`delete from sessions where token in (select token from sessions where expires<=now() order by expires limit 500)`;
  await db`delete from invites where token in (select token from invites where expires<=now() order by expires limit 500)`;
}
