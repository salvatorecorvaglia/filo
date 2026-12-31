import { z } from "zod";
import { profile, providerInfo, run } from "./agents.ts";
import { calendarDate, positiveId } from "./api.ts";
import { schema } from "./config.ts";
export const priorities = ["Low", "Medium", "High", "Urgent"] as const;
const taskInput = z.object({
  points: z.int().min(0).max(999).nullable().optional(),
  title: z.string().trim().min(1).max(180),
  description: z.string().max(4000),
  priority: z.enum(priorities),
  extras: z.record(
    z.uuid(),
    z.union([z.string().max(2000), z.array(z.string().max(800)).max(100)]),
  ),
  status: z.string(),
  assignee: z.uuid().nullable(),
  due: calendarDate.nullable(),
  labels: z.string().max(120),
  archived: z.boolean(),
});
export const updates = taskInput
  .partial()
  .refine(
    (value) => Object.keys(value).length > 0,
    "Provide at least one task field.",
  );
const input = taskInput.shape;
export const fields = taskInput.extend({
  description: input.description.default(""),
  priority: input.priority.default("Medium"),
  extras: input.extras.default({}),
  status: input.status.default("Ready"),
  assignee: input.assignee.default(null),
  due: input.due.default(null),
  labels: input.labels.default(""),
  archived: input.archived.default(false),
});

const task = taskInput.extend({
  comments: z.int().optional(),
  parent: z.int().nullish(),
  complete: z.boolean(),
  num: z.int(),
  version: z.int(),
  sprint: z.int().nullable(),
});
const summaryTask = task.extend({ description: input.description.optional() });
export type Task = z.infer<typeof summaryTask>;
export const projectSnapshot = z.object({
  tokenUsage: z
    .array(
      z.object({
        id: z.string(),
        token_last_used: z.string().nullable(),
        token_expires: z.string().nullable(),
      }),
    )
    .optional(),
  agents: z.array(
    profile.extend({
      id: z.uuid(),
      instructions: profile.shape.instructions.optional(),
    }),
  ),
  runs: z.array(run),
  nextActivity: positiveId.optional(),
  nextRun: z.uuid().optional(),
  activeAgents: z.array(z.uuid()).optional(),
  provider: providerInfo.optional(),
  paused: z.boolean(),
  admin: z.boolean(),
  settings: schema,
  revision: z.int(),
  code: z.string(),
  doing: z.int(),
  review: z.int(),
  flow: z.object({ throughput: z.int(), hours: z.number().nullable() }),
  sprints: z.array(
    z.object({
      id: z.int(),
      name: z.string(),
      goal: z.string(),
      starts: z.string(),
      ends: z.string(),
      capacity: z.int(),
      state: z.enum(["planned", "active", "closed"]),
      committed: z.int().nullable(),
      delivered: z.int().nullable(),
    }),
  ),
  burn: z.array(
    z.object({ sprint: z.int(), recorded: z.string(), remaining: z.int() }),
  ),
  fieldPeople: z
    .array(z.object({ id: z.string(), name: z.string() }))
    .optional(),
  people: z.array(z.object({ id: z.string(), name: z.string() })),
  tasks: z.array(task),
  activity: z.array(
    z.object({
      id: z.int(),
      num: z.int(),
      name: z.string(),
      created: z.string(),
      kind: z.string(),
      body: z.string(),
    }),
  ),
});
export const compactSnapshot = projectSnapshot.extend({
  tasks: z.array(summaryTask),
});
export type Snapshot = z.infer<typeof compactSnapshot>;
const target = z.object({
  num: positiveId,
  version: positiveId,
});
export const taskCommand = z.discriminatedUnion("type", [
  z.object({ type: z.literal("create"), fields }),
  target.extend({ type: z.literal("edit"), fields: updates }),
  target.extend({
    type: z.literal("move"),
    status: z.string(),
    before: positiveId.nullable(),
  }),
  z.object({
    type: z.literal("comment"),
    num: positiveId,
    text: z.string().trim().min(1).max(2000),
  }),
]);

export type TaskCommand = z.input<typeof taskCommand>;
export function agentReady(task: {
  status: string;
  assignee: string | null;
  labels: string;
}) {
  return (
    task.status === "Ready" &&
    !task.assignee &&
    task.labels
      .split(",")
      .some((label) => label.trim().toLowerCase() === "agent-ready")
  );
}

export const detailSnapshot = projectSnapshot.pick({
  tasks: true,
  activity: true,
  runs: true,
  nextRun: true,
  nextActivity: true,
});
