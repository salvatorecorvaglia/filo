import { z } from "zod";

const stages = ["Backlog", "Ready", "In progress", "Review", "Done"] as const;
export const core: readonly string[] = stages;
export const priorities = ["Low", "Medium", "High", "Urgent"] as const;
export const kinds = [
  "Text",
  "Number",
  "Date",
  "Checkbox",
  "Select",
  "Multi-select",
  "Member",
] as const;
const id = z.uuid();
const name = z.string().trim().min(1).max(64);
const status = z.union([z.enum(stages), id]);
const named = z.object({ id, name });
export const schema = z.object({
  columns: z
    .array(
      z.object({
        id: status,
        name,
        color: z.string().regex(/^#[0-9a-f]{6}$/i),
        complete: z.boolean(),
        limit: z.int().min(0).max(999),
        blocked: z.array(status),
      }),
    )
    .min(5)
    .max(25),
  fields: z
    .array(
      named.extend({
        kind: z.enum(kinds),
        required: z.boolean(),
        archived: z.boolean(),
        options: z.string().max(800),
      }),
    )
    .max(60),
  layouts: z
    .array(
      named.extend({
        visible: z.array(status).min(1),
        group: z.enum(["None", "Priority", "Assignee"]),
        priority: z.enum(["All", ...priorities]),
        mine: z.boolean(),
        compact: z.boolean(),
        show: z.array(id),
      }),
    )
    .max(30),
  templates: z
    .array(
      named.extend({
        title: z.string().max(180),
        description: z.string().max(4000),
        labels: z.string().max(120),
        priority: z.enum(priorities),
        status,
      }),
    )
    .max(30),
});
export type Config = z.infer<typeof schema>;
export type Field = Config["fields"][number];
export function defaults(): Config {
  return {
    columns: core.map((id, i) => ({
      id,
      name: id,
      color: ["#969bac", "#4796de", "#e9a32f", "#9873e5", "#30ae83"][i],
      complete: id === "Done",
      limit: 0,
      blocked: [],
    })),
    fields: [],
    templates: [],
    layouts: [],
  };
}
export function hasChoices(field: Field) {
  return field.kind === "Select" || field.kind === "Multi-select";
}
export const options = (field: Field) =>
  field.options
    .split(",")
    .map((o) => o.trim())
    .filter(Boolean);
export function allowed(config: Config, from: string, to: string) {
  return (
    from === to ||
    !config.columns.find((c) => c.id === from)?.blocked.includes(to)
  );
}

// Match the decimal syntax supported by HTML number inputs.
export function isDecimal(value: string) {
  return (
    /^-?(?:\d+(?:\.\d+)?|\.\d+)(?:[eE][+-]?\d+)?$/.test(value) &&
    Number.isFinite(Number(value))
  );
}
