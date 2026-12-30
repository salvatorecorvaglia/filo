import { z } from "zod";
import { type Config, core, options, schema } from "./config.ts";

const name = z.string().trim().min(1).max(64);
const slug = z
  .string()
  .max(80)
  .regex(/^[a-z][a-z0-9-]*$/);
export const manifest = z.strictObject({
  format: z.literal(1),
  slug,
  version: z.string().regex(/^\d{1,5}\.\d{1,5}\.\d{1,5}$/),
  name,
  description: z.string().trim().min(1).max(400),
  category: z.enum(["Workflow", "Team", "Quality", "Agents"]),
  columns: z
    .array(schema.shape.columns.element.strict().extend({ id: z.uuid() }))
    .max(20),
  fields: z
    .array(
      schema.shape.fields.element
        .strict()
        .extend({ archived: z.literal(false) }),
    )
    .max(60),
  layouts: z.array(schema.shape.layouts.element.strict()).max(30),
  templates: z.array(schema.shape.templates.element.strict()).max(30),
  agents: z
    .array(
      z.strictObject({
        name,
        role: name,
        instructions: z.string().min(1).max(2000),
        trigger: z.enum(["Manual", "Assignment", "Sprint planning"]),
      }),
    )
    .max(12),
});
export type Pack = z.infer<typeof manifest>;
export const groups = ["columns", "fields", "layouts", "templates"] as const;
export const command = z.discriminatedUnion("action", [
  z.strictObject({ action: z.literal("install"), pack: manifest }),
  z.strictObject({ action: z.literal("remove"), slug }),
]);
export type Command = z.infer<typeof command>;
export type Preview = {
  changes: string[];
  conflicts: string[];
  revision: number;
};
export function checkPack(p: Pack) {
  const issues: string[] = [];
  const stages = new Set([...core, ...p.columns.map((c) => c.id)]);
  const fields = new Set(p.fields.map((f) => f.id));
  const ids = groups.flatMap((g) => p[g].map((item) => item.id));
  if (!ids.length && !p.agents.length)
    issues.push("The package has no presets.");
  if (new Set(ids).size !== ids.length)
    issues.push("Preset identifiers must be unique.");
  for (const g of groups) {
    const names = p[g].map((v) => v.name.toLowerCase());
    if (new Set(names).size !== names.length)
      issues.push(`Duplicate names in ${g}.`);
  }
  for (const c of p.columns)
    if (c.blocked.some((id) => !stages.has(id)))
      issues.push(`Unknown transition in ${c.name}`);
  for (const f of p.fields)
    if (f.kind.includes("elect") && !options(f).length)
      issues.push(`Missing options for ${f.name}`);
  for (const t of p.templates)
    if (!stages.has(t.status)) issues.push(`Unknown stage in ${t.name}`);
  for (const l of p.layouts)
    if (
      l.visible.some((id) => !stages.has(id)) ||
      l.show.some((id) => !fields.has(id))
    )
      issues.push(`Unknown field or stage in ${l.name}`);
  return issues;
}
export function duplicate(pack: Pack, name: string) {
  const copy = structuredClone(pack);
  const ids = new Map<string, string>();
  copy.slug = `copy-${crypto.randomUUID()}`;
  copy.name = name;
  for (const g of groups)
    for (const item of copy[g]) {
      const id = crypto.randomUUID();
      ids.set(item.id, id);
      item.id = id;
      item.name = `${name.slice(0, 24)} · ${item.name.slice(0, 37)}`;
    }
  const ref = (key: string) => ids.get(key) ?? key;
  for (const c of copy.columns) c.blocked = c.blocked.map(ref);
  for (const l of copy.layouts) {
    l.visible = l.visible.map(ref);
    l.show = l.show.map(ref);
  }
  for (const t of copy.templates) t.status = ref(t.status);
  return copy;
}
export function projectPack(settings: Config, name: string): Pack {
  const fields = settings.fields
    .filter((f) => !f.archived)
    .map((f) => ({ ...f, archived: false as const }));
  return {
    format: 1,
    slug: `project-${crypto.randomUUID()}`,
    version: "1.0.0",
    category: "Team",
    name: name.slice(0, 64),
    description:
      "Custom project stages, active fields, layouts and task templates.",
    columns: settings.columns.filter((c) => !core.includes(c.id)),
    fields,
    templates: settings.templates,
    layouts: settings.layouts.map((l) => ({
      ...l,
      show: l.show.filter((id) => fields.some((f) => f.id === id)),
    })),
    agents: [],
  };
}
