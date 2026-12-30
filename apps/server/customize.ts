import type postgres from "postgres";
import { z } from "zod";
import { type Config, core, defaults, options, schema } from "../config.ts";

function reject(message: string, statusCode = 400): never {
  throw Object.assign(Error(message), { statusCode });
}
export function configOf(project: postgres.Row): Config {
  const config: Config = project.settings ?? defaults();
  for (const c of config.columns) {
    if (c.id === "In progress") c.limit = project.doing;
    if (c.id === "Review") c.limit = project.review;
  }
  return config;
}
const payload = z.object({
  revision: z.int(),
  settings: schema,
  migrate: z.record(z.uuid(), z.string()).default({}),
});
export async function customize(
  tx: postgres.TransactionSql,
  id: string,
  actor: string,
  project: postgres.Row,
  input: unknown,
) {
  const { revision, settings, migrate } = payload.parse(input);
  if (revision !== project.revision)
    reject("Settings changed. Reload the latest version.", 409);
  const old = configOf(project);
  for (const group of Object.values(settings)) {
    if (
      new Set(group.map((x) => x.id)).size !== group.length ||
      new Set(group.map((x) => x.name.toLowerCase())).size !== group.length
    )
      reject("Names and identifiers must be unique in each section.");
  }
  const find = (key: string) => settings.columns.find((c) => c.id === key);
  for (const key of core) {
    const c = find(key);
    if (!c || c.complete !== (key === "Done"))
      reject("Built-in workflow roles must be preserved.");
    if (["Backlog", "Ready", "Done"].includes(key) && c.limit)
      reject("Use WIP limits on working stages.");
  }
  for (const c of settings.columns) {
    if (c.blocked.some((k) => !find(k))) reject("Unknown transition.");
    const previous = old.columns.find((v) => v.id === c.id);
    if (previous && previous.complete !== c.complete)
      reject("Create a new stage to change completion behavior.");
  }
  for (const t of settings.templates)
    if (!find(t.status)) reject("Invalid template status.");
  for (const view of settings.layouts)
    if (
      view.visible.some((k) => !find(k)) ||
      view.show.some((k) => !settings.fields.some((f) => f.id === k))
    )
      reject("Invalid board layout.");
  for (const f of old.fields) {
    const next = settings.fields.find((x) => x.id === f.id);
    if (
      !next ||
      next.kind !== f.kind ||
      options(f).some((v) => !options(next).includes(v))
    )
      reject(
        "Preserve field types and existing choices. Archive fields instead of deleting them.",
      );
  }
  for (const f of settings.fields)
    if (f.kind.includes("elect") && !options(f).length)
      reject(`Provide choices for ${f.name}`);
  const doing = find("In progress");
  const review = find("Review");
  if (!doing || !review) reject("Built-in workflow roles must be preserved.");
  await tx`update projects set settings=${JSON.stringify(settings)},revision=revision+1,doing=${doing.limit},review=${review.limit} where id=${id}`;
  for (const c of old.columns) {
    if (find(c.id)) continue;
    const target = find(migrate[c.id]);
    const rows =
      await tx`select num,archived from tasks where project=${id} and status=${c.id}`;
    if (!rows.length) continue;
    if (!target || target.complete !== c.complete)
      reject(
        `Choose a replacement with matching completion behavior for ${c.name}`,
      );
    if (target.limit) {
      const [existing] =
        await tx`select count(*)::int n from tasks where project=${id} and status=${target.id} and not archived`;
      if (existing.n + rows.filter((r) => !r.archived).length > target.limit)
        reject("Replacement exceeds WIP limit.");
    }
    await tx`update tasks set status=${target.id},version=version+1 where project=${id} and status=${c.id}`;
    await tx`insert into activity(project,num,actor,kind,body) select ${id},n,${actor},'workflow',${`moved from ${c.name} to ${target.name}`} from unnest(${rows.map((r) => r.num)}::int[]) n`;
  }
}
export async function validateValues(
  tx: postgres.TransactionSql,
  id: string,
  config: Config,
  input: Record<string, string | string[]>,
  previous: Record<string, string | string[]> = {},
) {
  const values = { ...previous };
  for (const key of Object.keys(input))
    if (!config.fields.some((f) => !f.archived && f.id === key))
      reject("Unknown or archived field.");
  for (const f of config.fields) {
    if (f.archived) continue;
    const v = input[f.id] ?? values[f.id];
    if (v == null || !v.length || (typeof v === "string" && !v.trim())) {
      if (f.required) reject(`${f.name} is required.`);
      delete values[f.id];
      continue;
    }
    const bad = () => reject(`Invalid value for ${f.name}`);
    if (f.kind === "Multi-select") {
      if (!Array.isArray(v) || v.some((x) => !options(f).includes(x))) bad();
    } else if (typeof v !== "string") bad();
    else
      switch (f.kind) {
        case "Date":
          if (!z.iso.date().safeParse(v).success) bad();
          break;
        case "Number":
          if (!Number.isFinite(Number(v))) bad();
          break;
        case "Checkbox":
          if (v !== "true") bad();
          break;
        case "Select":
          if (!options(f).includes(v)) bad();
          break;
        case "Member":
          if (
            !z.uuid().safeParse(v).success ||
            !(
              await tx`select id from accounts where id=${v} and (role in ('Owner','Admin') or id in(select account from memberships where project=${id}))`
            ).length
          )
            bad();
      }
    values[f.id] = v;
  }
  return values;
}
