import { readFile } from "node:fs/promises";
import type postgres from "postgres";
export const version = 10;

function contiguous(rows: { version: number }[]) {
  return rows.every((row, index) => row.version === index + 1);
}

export async function schemaCurrent(db: postgres.Sql) {
  const rows = await db<
    { version: number }[]
  >`select version from migrations order by version`;
  return rows.length === version && contiguous(rows);
}

export async function migrate(db: postgres.Sql, rolePassword?: string) {
  await db.begin(async (tx) => {
    await tx`select pg_advisory_xact_lock(4312)`;
    await tx`create table if not exists migrations(version int primary key)`;
    const existing = await tx<
      { version: number }[]
    >`select version from migrations order by version`;
    if (existing.length > version || !contiguous(existing))
      throw Error("Database migration history does not match this build");
    for (let i = existing.length + 1; i <= version; i++) {
      const path = `packages/database/${String(i).padStart(3, "0")}.sql`;
      await tx.unsafe(await readFile(path, "utf8"));
      await tx`insert into migrations values(${i})`;
    }
    if (rolePassword) {
      if (!/^[a-f0-9]{64}$/i.test(rolePassword))
        throw Error("APP_DB_PASSWORD requires 64 hex characters");
      if (
        !(await tx`select 1 from pg_roles where rolname='filo_runtime'`).length
      )
        await tx`create role filo_runtime login`;
      await tx.unsafe(
        "alter role filo_runtime with login nosuperuser nocreatedb nocreaterole password '" +
          rolePassword +
          "'",
      );
      await tx`grant usage on schema public to filo_runtime`;
      await tx`grant select on migrations to filo_runtime`;
      await tx`revoke update,delete on accounts,organization,projects,memberships,sessions,invites,tasks,activity,sprints,burn from filo_runtime`;
      await tx`grant select,insert on accounts,organization,projects,memberships,sessions,invites,tasks,activity,sprints,burn to filo_runtime`;
      await tx`grant select,insert,delete on mutation_receipts to filo_runtime`;
      await tx`grant insert on security_events to filo_runtime`;
      await tx`grant update on projects,tasks,sprints to filo_runtime`;
      await tx`grant update(name,password) on accounts to filo_runtime`;
      await tx`grant update(role) on memberships to filo_runtime`;
      await tx`grant delete on sessions,invites,memberships to filo_runtime`;
      await tx`grant usage on all sequences in schema public to filo_runtime`;
    }
  });
}
