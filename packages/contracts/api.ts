import { z } from "zod";
import { profile, result } from "./agents.ts";
import { schema } from "./config.ts";
export const positiveId = z.int().positive().max(2147483647);
export const calendarDate = z.iso
  .date()
  .refine((value) => !value.startsWith("0000-"), "Year must be 0001 or later");
export const provider = z.strictObject({
  revision: z.int().nonnegative().default(0),
  endpoint: z.url({ protocol: /^https?$/ }).refine((value) => {
    if (!URL.canParse(value)) return false;
    const u = new URL(value);
    return !u.username && !u.password && !u.search && !u.hash;
  }, "Use a base URL without credentials or query parameters"),
  model: z.string().trim().min(1).max(160),
  removeKey: z.boolean().default(false),
  key: z.string().max(4096).default(""),
  timeout: z.int().min(3).max(180),
  workers: z.int().min(1).max(8),
  retries: z.int().min(0).max(3),
});
export const agentRequest = z.discriminatedUnion("action", [
  z.strictObject({ action: z.literal("configure"), settings: provider }),
  z.strictObject({ action: z.literal("test") }),
  z.strictObject({ action: z.literal("pause"), paused: z.boolean() }),
  z.strictObject({ action: z.literal("save"), profile }),
  z.strictObject({
    action: z.literal("token"),
    agent: z.uuid(),
    revoke: z.boolean(),
  }),
  z.strictObject({
    action: z.literal("run"),
    agent: z.uuid(),
    num: positiveId,
    version: positiveId,
    claim: z.boolean().default(false),
  }),
  z.strictObject({
    action: z.literal("plan"),
    agent: z.uuid(),
    sprint: positiveId,
  }),
  z.strictObject({
    action: z.enum(["approve", "complete", "reject", "cancel"]),
    version: positiveId.optional(),
    createChildren: z.boolean().optional(),
    selection: z.array(positiveId).min(1).max(50).optional(),
    run: z.uuid(),
  }),
]);
export const externalCommand = z.discriminatedUnion("action", [
  z.strictObject({
    action: z.literal("claim"),
    request: z.uuid(),
    num: positiveId,
    version: positiveId,
  }),
  z.strictObject({
    action: z.literal("progress"),
    request: z.uuid(),
    run: z.uuid(),
    text: z.string().trim().min(1).max(2000),
  }),
  z.strictObject({
    action: z.literal("submit"),
    request: z.uuid(),
    run: z.uuid(),
    output: result,
  }),
]);

const limit = z.int().min(0).max(999);
export const assignmentLimit = 500;
export const planningCommand = z.discriminatedUnion("type", [
  z.object({ type: z.literal("limits"), doing: limit, review: limit }),
  z.object({
    type: z.literal("plan"),
    name: z.string().trim().min(1).max(80),
    goal: z.string().trim().min(1).max(400),
    starts: calendarDate,
    ends: calendarDate,
    capacity: z.int().positive().max(99999),
  }),
  z.object({ type: z.literal("start"), sprint: positiveId }),
  z.object({
    type: z.literal("close"),
    sprint: positiveId,
    to: positiveId.nullable(),
  }),
  z.object({
    type: z.literal("assign"),
    to: positiveId.nullable(),
    items: z
      .array(
        z.object({
          num: positiveId,
          version: positiveId,
        }),
      )
      .min(1)
      .max(assignmentLimit),
  }),
]);

export const settingsCommand = z.object({
  revision: z.int(),
  settings: schema,
  migrate: z.record(z.uuid(), z.string()).default({}),
});
export const name = z.string().trim().min(1).max(80);
export const credentials = z.object({
  email: z.email().toLowerCase(),
  password: z.string().min(12).max(256),
});
export const sessionAction = z.discriminatedUnion("action", [
  z.strictObject({ action: z.literal("revoke"), id: z.uuid() }),
  z.strictObject({ action: z.literal("revokeAll") }),
  z.strictObject({
    action: z.literal("password"),
    current: credentials.shape.password,
    password: credentials.shape.password,
  }),
]);
export const apiError = z.object({
  code: z.string(),
  message: z.string(),
  id: z.string().optional(),
  params: z.object({ name: z.string(), limit: z.int().optional() }).optional(),
});

export const workList = z.object({
  project: z.uuid(),
  agent: z.uuid(),
  tasks: z.array(
    z.object({
      num: positiveId,
      title: z.string(),
      description: z.string(),
      status: z.string(),
      version: positiveId,
      run: z.uuid().nullable(),
    }),
  ),
});
export const workResponse = z.union([
  z.object({ id: z.uuid(), version: positiveId }),
  z.object({ ok: z.literal(true) }),
]);
export const sessions = z.array(
  z.object({ id: z.uuid(), current: z.boolean(), expires: z.string() }),
);
export const session = z.union([
  z.object({
    org: z.string(),
    user: z.object({
      id: z.string(),
      name: z.string(),
      email: z.string(),
      role: z.enum(["Owner", "Admin", "Member"]),
    }),
    projects: z.array(
      z.object({
        id: z.string(),
        name: z.string(),
        role: z.enum(["Lead", "Member", "Viewer"]),
      }),
    ),
    setup: z.undefined().optional(),
  }),
  z.object({
    setup: z.boolean(),
    user: z.undefined().optional(),
    projects: z.undefined().optional(),
    org: z.undefined().optional(),
  }),
]);
export const authResponse = z.object({ link: z.string().optional() });
export const projectCreated = z.object({ id: z.uuid() });
export const sessionChanged = z.object({ logout: z.boolean() });
export const agentResponse = z.union([
  z.object({ token: z.string().nullable() }),
  z.object({ ok: z.literal(true) }),
  z.object({ id: z.uuid(), version: z.int().nullable() }),
]);
export type Session = z.infer<typeof session>;
export type SessionInfo = z.infer<typeof sessions>[number];

export const registration = z.object({
  name,
  key: z.string(),
  org: name.optional(),
  project: name.optional(),
});

export const invitation = z.object({
  project: z.uuid(),
  role: z.enum(["Admin", "Lead", "Member", "Viewer"]),
});

export const newProject = z.object({
  name: z.string().trim().min(1).max(80),
  code: z
    .string()
    .toUpperCase()
    .regex(/^[A-Z][A-Z0-9]{1,7}$/)
    .refine((v) => v !== "FIL", "FIL is reserved"),
});

export const membership = z.object({
  email: z.email().toLowerCase(),
  role: z.enum(["Lead", "Member", "Viewer"]),
});

export const runPageSize = 25;
export const activityPageSize = 50;
export const snapshotQuery = z.object({
  compact: z.literal("1").optional(),
  detail: z.literal("1").optional(),
  archives: z.literal("1").optional(),
  descriptions: z.literal("1").optional(),
  beforeActivity: z.coerce.number().int().positive().max(2147483647).optional(),
  beforeRun: z.uuid().optional(),
  runAgent: z.uuid().optional(),
  view: z.enum(["board", "planning", "agents"]).optional(),
  task: z.coerce.number().int().positive().max(2147483647).optional(),
});

export type PlanningCommand = z.input<typeof planningCommand>;
export type AgentCommand = z.input<typeof agentRequest>;
export type SettingsCommand = z.input<typeof settingsCommand>;
export type SessionCommand = z.input<typeof sessionAction>;
