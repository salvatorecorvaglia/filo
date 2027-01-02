import { z } from "zod";
import { schema } from "./config.ts";
export const positiveId = z.int().positive().max(2147483647);
export const calendarDate = z.iso
  .date()
  .refine((value) => !value.startsWith("0000-"), "Year must be 0001 or later");

const limit = z.int().min(0).max(999);
export const assignmentLimit = 500;
export const planningCommand = z.discriminatedUnion("type", [
  z.object({
    type: z.literal("limits"),
    revision: z.int().nonnegative(),
    doing: limit,
    review: limit,
  }),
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

export const sessions = z.array(
  z.object({
    id: z.uuid(),
    current: z.boolean(),
    expires: z.string(),
    device: z.string().max(64).nullish(),
    signedInAt: z.string().nullish(),
  }),
);
export const projectRole = z.enum([
  "Lead",
  "Manager",
  "Member",
  "Commenter",
  "Viewer",
]);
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
        role: projectRole,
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
export const authResponse = z.strictObject({});
export const invitationCreated = z.object({ link: z.url() });
export const acknowledged = z.object({ ok: z.literal(true) });
export const taskChanged = z.object({ num: positiveId });
export const projectCreated = z.object({ id: z.uuid() });
export const sessionChanged = z.object({ logout: z.boolean() });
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
  role: z.enum(["Admin", ...projectRole.options]),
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
  role: projectRole,
});

export const activityPageSize = 50;
export const snapshotQuery = z.object({
  history: z.enum(["lazy", "paged"]).optional(),
  compact: z.literal("1").optional(),
  detail: z.literal("1").optional(),
  archives: z.literal("1").optional(),
  descriptions: z.literal("1").optional(),
  beforeActivity: z.coerce.number().int().positive().max(2147483647).optional(),
  view: z.enum(["board", "planning"]).optional(),
  task: z.coerce.number().int().positive().max(2147483647).optional(),
});

export const activityQuery = snapshotQuery.pick({
  task: true,
  beforeActivity: true,
});
export type PlanningCommand = z.input<typeof planningCommand>;
export type SettingsCommand = z.input<typeof settingsCommand>;
export type SessionCommand = z.input<typeof sessionAction>;

export const projectAccessList = z.object({
  members: z.array(
    z.object({
      id: z.uuid(),
      name: z.string(),
      email: z.string(),
      role: membership.shape.role,
    }),
  ),
  invites: z.array(
    z.object({
      id: z.uuid(),
      role: invitation.shape.role,
      expires: z.string(),
    }),
  ),
});
export const accessChange = z.discriminatedUnion("action", [
  z.strictObject({ action: z.literal("revoke"), id: z.uuid() }),
  z.strictObject({
    action: z.literal("member"),
    id: z.uuid(),
    previous: membership.shape.role,
    role: membership.shape.role.nullable(),
  }),
]);
export type AccessList = z.infer<typeof projectAccessList>;
export type AccessChange = z.infer<typeof accessChange>;

export const burnQuery = z.object({
  sprint: z.coerce.number().pipe(positiveId),
  before: z.coerce.number().pipe(positiveId).optional(),
});
export const burnPage = z.object({
  entries: z.array(
    z.object({ id: positiveId, remaining: z.int(), recorded: z.string() }),
  ),
  before: positiveId.optional(),
});
