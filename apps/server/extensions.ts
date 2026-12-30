import { isDeepStrictEqual as same } from "node:util";
import type postgres from "postgres";
import { z } from "zod";
import { catalog } from "../catalog.ts";
import { type Config, schema } from "../config.ts";
import {
  checkPack,
  command,
  groups,
  manifest,
  type Pack,
  type Preview,
} from "../extensions.ts";
import { configOf, customize } from "./customize.ts";

const request = z.strictObject({
  command,
  revision: z.int(),
  preview: z.boolean(),
  changes: z.array(z.string()).optional(),
});
function conflict(message: string): never {
  throw Object.assign(Error(message), { statusCode: 409 });
}
function merge<K extends keyof Config>(
  key: K,
  config: Config,
  p: Pack,
  report: Preview,
  borrowed: Set<string>,
) {
  for (const item of p[key]) {
    const existing = config[key].find((x) => x.id === item.id);
    if (existing && same(existing, item)) {
      borrowed.add(item.id);
      report.changes.push(`Reuse existing · ${item.name}`);
      continue;
    }
    if (
      key === "fields" &&
      existing &&
      same(existing, { ...item, archived: true })
    ) {
      Object.assign(existing, { archived: false });
      report.changes.push(`Restore field · ${item.name}`);
      continue;
    }
    if (
      existing ||
      config[key].some((x) => x.name.toLowerCase() === item.name.toLowerCase())
    ) {
      report.conflicts.push(`Already in ${key} · ${item.name}`);
      continue;
    }
    (config[key] as Config[keyof Config][number][]).push(item);
    report.changes.push(`Add to ${key} · ${item.name}`);
  }
}
function detach(
  config: Config,
  p: Pack,
  occupied: Set<string>,
  report: Preview,
  borrowed: Set<string>,
) {
  const removing = new Set<string>();
  for (const key of groups)
    for (const item of p[key]) {
      const current = config[key].find((v) => v.id === item.id);
      if (!current) continue;
      if (
        !borrowed.has(item.id) &&
        same(current, item) &&
        !(key === "columns" && occupied.has(item.id))
      )
        removing.add(item.id);
    }
  // Keep references needed by user-edited presets, including transitive transition targets.
  for (const t of config.templates)
    if (!removing.has(t.id)) removing.delete(t.status);
  for (const l of config.layouts)
    if (!removing.has(l.id))
      for (const id of [...l.visible, ...l.show]) removing.delete(id);
  let count: number;
  do {
    count = removing.size;
    for (const c of config.columns)
      if (!removing.has(c.id)) for (const id of c.blocked) removing.delete(id);
  } while (count !== removing.size);
  for (const key of groups)
    for (const item of p[key]) {
      const list = config[key];
      const index = list.findIndex((v) => v.id === item.id);
      if (index < 0) continue;
      const current = list[index];
      if (!removing.has(item.id))
        report.changes.push(`Keep edited or in use · ${current.name}`);
      else if ("archived" in current) {
        current.archived = true;
        report.changes.push(`Archive field · ${item.name}`);
      } else {
        list.splice(index, 1);
        report.changes.push(`Remove from ${key} · ${item.name}`);
      }
    }
}
export async function extensions(
  tx: postgres.TransactionSql,
  id: string,
  actor: string,
  project: postgres.Row,
  body: unknown,
) {
  const req = request.parse(body);
  if (req.revision !== project.revision)
    conflict("Project changed. Preview again.");
  const cmd = req.command;
  const slug = cmd.action === "install" ? cmd.pack.slug : cmd.slug;
  const [row] =
    await tx`select manifest,borrowed from extensions where project=${id} and slug=${slug}`;
  const borrowed = new Set<string>(row?.borrowed ?? []);
  const report: Preview = {
    changes: [],
    conflicts: [],
    revision: project.revision,
  };
  const settings = structuredClone(configOf(project));
  if (cmd.action === "install") {
    const p = cmd.pack;
    const bundled = catalog.find((c) => c.slug === slug);
    if (bundled && !same(p, bundled))
      report.conflicts.push(
        "Reserved catalog identifier. Duplicate this package first.",
      );
    if (row)
      report.conflicts.push(
        "Already installed. Remove it first or duplicate it.",
      );
    report.conflicts.push(...checkPack(p));
    for (const key of groups) merge(key, settings, p, report, borrowed);
    for (const a of p.agents)
      report.changes.push(`Save agent preset · ${a.name}`);
    if (!schema.safeParse(settings).success)
      report.conflicts.push("Project configuration limits exceeded.");
  } else {
    if (!row) conflict("Package no longer installed.");
    const occupied =
      await tx`select distinct status from tasks where project=${id}`;
    const p = manifest.parse(row.manifest);
    const others =
      await tx`select borrowed from extensions where project=${id} and slug<>${slug}`;
    for (const other of others)
      for (const key of other.borrowed) borrowed.add(key);
    detach(
      settings,
      p,
      new Set(occupied.map((t) => t.status)),
      report,
      borrowed,
    );
    for (const a of p.agents)
      report.changes.push(`Remove agent preset · ${a.name}`);
  }
  if (req.preview) return report;
  if (report.conflicts.length) conflict(report.conflicts.join(" · "));
  if (!same(report.changes, req.changes))
    conflict("Usage changed. Preview again.");
  await customize(tx, id, actor, project, { revision: req.revision, settings });
  if (cmd.action === "install")
    await tx`insert into extensions(project,slug,manifest,installed_by,borrowed) values(${id},${slug},${JSON.stringify(cmd.pack)},${actor},${JSON.stringify([...borrowed])})`;
  else await tx`delete from extensions where project=${id} and slug=${slug}`;
  await tx`select pg_notify('filo_board',${id})`;
  return { ok: true };
}
