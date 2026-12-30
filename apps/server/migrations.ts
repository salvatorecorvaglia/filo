import { readFile } from "node:fs/promises";
import type postgres from "postgres";
export const version = 9;
export async function migrate(
  db: postgres.Sql,
  rolePassword?: string,
  recovery = false,
) {
  await db.begin(async (tx) => {
    await tx`select pg_advisory_xact_lock(4312)`;
    await tx`create table if not exists migrations(version int primary key)`;
    const existing = await tx`select version from migrations order by version`;
    if (
      existing.length > version ||
      existing.some((r, i) => r.version !== i + 1)
    )
      throw Error("Database migration history does not match this build");
    for (let i = existing.length + 1; i <= version; i++) {
      const path = `packages/database/${String(i).padStart(3, "0")}.sql`;
      await tx.unsafe(await readFile(path, "utf8"));
      await tx`insert into migrations values(${i})`;
    }
    if (rolePassword || recovery) {
      if (!recovery && rolePassword) {
        if (!/^[a-f0-9]{64}$/i.test(rolePassword))
          throw Error("APP_DB_PASSWORD requires 64 hex characters");
        if (
          !(await tx`select 1 from pg_roles where rolname='filo_runtime'`)
            .length
        )
          await tx`create role filo_runtime login`;
        await tx.unsafe(
          "alter role filo_runtime with login nosuperuser nocreatedb nocreaterole password '" +
            rolePassword +
            "'",
        );
      }
      await tx`grant usage on schema public to filo_runtime`;
      await tx`grant select on migrations to filo_runtime`;
      await tx`revoke update,delete on accounts,organization,projects,memberships,sessions,invites,tasks,activity,sprints,burn,extensions,agents,providers,runs,agent_requests from filo_runtime`;
      await tx`grant select,insert on accounts,organization,projects,memberships,sessions,invites,tasks,activity,sprints,burn,extensions,agents,providers,runs,agent_requests to filo_runtime`;
      await tx`grant insert on security_events to filo_runtime`;
      await tx`grant update on organization,projects,tasks,sprints,agents,runs to filo_runtime`;
      await tx`grant update(name,password) on accounts to filo_runtime`;
      await tx`grant delete on sessions,invites,providers,extensions to filo_runtime`;
      await tx`grant usage on all sequences in schema public to filo_runtime`;
    }
  });
}
