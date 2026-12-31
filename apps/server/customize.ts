import type postgres from "postgres";
import { z } from "zod";
import { calendarDate, settingsCommand } from "../../packages/contracts/api.ts";
import {
  type Config,
  core,
  defaults,
  isDecimal,
  options,
} from "../../packages/contracts/config.ts";
import { fail } from "./errors.ts";
import {
  type ProjectRow,
  type ProjectSettings,
  projectPeople,
} from "./projectQueries.ts";

export function configOf(project: ProjectSettings): Config {
  const config: Config = project.settings ?? defaults();
  return {
    ...config,
    columns: config.columns.map((column) => {
      if (column.id === "In progress")
        return { ...column, limit: project.doing };
      if (column.id === "Review") return { ...column, limit: project.review };
      return column;
    }),
  };
}
export async function customize(
  tx: postgres.TransactionSql,
  id: string,
  actor: string,
  project: ProjectRow,
  input: unknown,
) {
  const { revision, settings, migrate } = settingsCommand.parse(input);
  if (revision !== project.revision) fail(409, "settingsChangedReload");
  const old = configOf(project);
  for (const group of Object.values(settings)) {
    if (
      new Set(group.map((x) => x.id)).size !== group.length ||
      new Set(group.map((x) => x.name.toLowerCase())).size !== group.length
    )
      fail(400, "uniqueNames");
  }
  const find = (key: string) => settings.columns.find((c) => c.id === key);
  for (const key of core) {
    const c = find(key);
    if (!c || c.complete !== (key === "Done")) fail(400, "builtInRoles");
    if (["Backlog", "Ready", "Done"].includes(key) && c.limit)
      fail(400, "wipWorkingStages");
  }
  for (const c of settings.columns) {
    if (c.blocked.some((k) => !find(k))) fail(400, "unknownTransition");
    const previous = old.columns.find((v) => v.id === c.id);
    if (previous && previous.complete !== c.complete)
      fail(400, "newStageForCompletion");
  }
  for (const t of settings.templates)
    if (!find(t.status)) fail(400, "invalidTemplateStatus");
  for (const view of settings.layouts)
    if (
      view.visible.some((k) => !find(k)) ||
      view.show.some((k) => !settings.fields.some((f) => f.id === k))
    )
      fail(400, "invalidBoardLayout");
  for (const f of old.fields) {
    const next = settings.fields.find((x) => x.id === f.id);
    if (
      !next ||
      next.kind !== f.kind ||
      options(f).some((v) => !options(next).includes(v))
    )
      fail(400, "preserveFieldTypes");
  }
  for (const f of settings.fields)
    if (f.kind.includes("elect") && !options(f).length)
      fail(400, "provideChoices", { name: f.name });
  const doing = find("In progress");
  const review = find("Review");
  if (!doing || !review) fail(400, "builtInRoles");
  await tx`update projects set settings=${tx.json(settings)},revision=revision+1,doing=${doing.limit},review=${review.limit} where id=${id}`;
  for (const c of old.columns) {
    if (find(c.id)) continue;
    const target = find(migrate[c.id]);
    const rows =
      await tx`select num,archived from tasks where project=${id} and status=${c.id}`;
    if (!rows.length) continue;
    if (!target || target.complete !== c.complete)
      fail(400, "replacementRequired", { name: c.name });
    if (target.limit) {
      const [existing] =
        await tx`select count(*)::int n from tasks where project=${id} and status=${target.id} and not archived`;
      if (existing.n + rows.filter((r) => !r.archived).length > target.limit)
        fail(400, "replacementExceedsWip");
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
      fail(400, "unknownArchivedField");
  const changedMembers = new Set<string>();
  for (const f of config.fields) {
    if (f.archived) continue;
    const v = input[f.id] ?? values[f.id];
    if (v == null || !v.length || (typeof v === "string" && !v.trim())) {
      if (f.required) fail(400, "fieldRequired", { name: f.name });
      delete values[f.id];
      continue;
    }
    const bad = () => fail(400, "invalidValueFor", { name: f.name });
    if (f.kind === "Multi-select") {
      if (!Array.isArray(v) || v.some((x) => !options(f).includes(x))) bad();
    } else if (typeof v !== "string") bad();
    else
      switch (f.kind) {
        case "Date":
          if (!calendarDate.safeParse(v).success) bad();
          break;
        case "Number":
          if (Object.hasOwn(input, f.id) && !isDecimal(v)) bad();
          break;
        case "Checkbox":
          if (v !== "true") bad();
          break;
        case "Select":
          if (!options(f).includes(v)) bad();
          break;
        case "Member":
          if (!z.uuid().safeParse(v).success) bad();
          if (v !== previous[f.id]) changedMembers.add(v.toLowerCase());
      }
    values[f.id] = v;
  }
  if (changedMembers.size) {
    const people = await projectPeople(tx, id, "field", [...changedMembers]);
    const valid = new Set(people.map((person) => person.id));
    for (const f of config.fields) {
      const value = values[f.id];
      if (
        f.kind === "Member" &&
        !f.archived &&
        typeof value === "string" &&
        value !== previous[f.id]
      ) {
        if (!valid.has(value.toLowerCase()))
          fail(400, "invalidValueFor", { name: f.name });
        values[f.id] = value.toLowerCase();
      }
    }
  }
  return values;
}
