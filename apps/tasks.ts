import { z } from "zod";
import type { Agent, Provider, Run } from "./agents.ts";
import type { Config } from "./config.ts";
import type { Pack } from "./extensions.ts";
export const priorities = ["Low", "Medium", "High", "Urgent"] as const;
export const fields = z.object({
  points: z.int().min(0).max(999).nullable().optional(),
  title: z.string().trim().min(1).max(180),
  description: z.string().max(4000).default(""),
  priority: z.enum(priorities).default("Medium"),
  extras: z
    .record(
      z.uuid(),
      z.union([z.string().max(2000), z.array(z.string().max(800)).max(100)]),
    )
    .default({}),
  status: z.string().default("Ready"),
  assignee: z.uuid().nullable().default(null),
  due: z.iso.date().nullable().default(null),
  labels: z.string().max(120).default(""),
  archived: z.boolean().default(false),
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
  agents: Agent[];
  runs: Run[];
  provider?: Provider;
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
