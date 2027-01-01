import { z } from "zod";
import { calendarDate, positiveId, projectRole } from "./api.ts";
import { priorities, schema } from "./config.ts";

export { priorities };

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
  complete: z.boolean(),
  num: z.int(),
  version: z.int(),
  sprint: z.int().nullable(),
});
const summaryTask = task.extend({ description: input.description.optional() });
export type Task = z.infer<typeof summaryTask>;
export const projectSnapshot = z.object({
  nextActivity: positiveId.optional(),
  projectRole: projectRole.optional(),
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
      latestBurn: z.int().nullable().optional(),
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
export const activityPage = projectSnapshot.pick({
  activity: true,
  nextActivity: true,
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
  target.extend({
    type: z.literal("edit"),
    revision: z.int().optional(),
    fields: updates,
  }),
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

export const detailSnapshot = projectSnapshot
  .pick({
    projectRole: true,
    tasks: true,
    activity: true,
    nextActivity: true,
  })
  .extend({ revision: z.int().optional() });
