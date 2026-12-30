import { z } from "zod";
import type { Agent, Provider, Run } from "./agents.ts";
import type { Config } from "./config.ts";
import type { Pack } from "./extensions.ts";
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
  due: z.iso.date().nullable(),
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
export type Task = z.infer<typeof fields> & {
  comments?: number;
  parent?: number;
  complete: boolean;
  num: number;
  version: number;
  sprint: number | null;
};
export type Snapshot = {
  tokenUsage?: {
    id: string;
    token_last_used: string | null;
    token_expires: string | null;
  }[];
  agents: (Omit<Agent, "instructions"> & { instructions?: string })[];
  runs: Run[];
  provider?: Pick<Provider, "model"> & Partial<Provider>;
  paused: boolean;
  admin: boolean;
  installed: Pack[];
  settings: Config;
  revision: number;
  code: string;
  doing: number;
  review: number;
  flow: { throughput: number; hours: number | null };
  sprints: {
    id: number;
    name: string;
    goal: string;
    starts: string;
    ends: string;
    capacity: number;
    state: "planned" | "active" | "closed";
    committed: number;
    delivered: number;
  }[];
  burn: { sprint: number; recorded: string; remaining: number }[];
  people: { id: string; name: string }[];
  tasks: Task[];
  activity: {
    id: number;
    complete: boolean;
    num: number;
    name: string;
    created: string;
    kind: string;
    body: string;
  }[];
};
