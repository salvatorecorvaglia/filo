import { z } from "zod";

const text = z.string().trim().min(1);
export const personas = [
  {
    name: "Ada",
    specialty: "Quality analyst",
    mode: "BDD",
    trigger_mode: "Assignment",
    instructions:
      "Draft testable Gherkin scenarios including edge cases. Flag missing acceptance criteria.",
  },
  {
    name: "Leo",
    specialty: "Product analyst",
    mode: "Refinement",
    trigger_mode: "Assignment",
    instructions:
      "Clarify the story, propose acceptance criteria and suggest small actionable subtasks.",
  },
  {
    name: "Mira",
    specialty: "Scrum assistant",
    mode: "Planning",
    trigger_mode: "Manual",
    instructions:
      "Suggest unassigned sprint scope within remaining capacity. Identify dependencies, blockers and missing estimates.",
  },
] as const;
export const profile = z.strictObject({
  revision: z.int().positive().optional(),
  id: z.uuid().optional(),
  name: text.max(48).regex(/^[\p{L}\p{N} _-]+$/u),
  specialty: text.max(80),
  instructions: text.max(3000),
  mode: z.enum(["BDD", "Refinement", "Planning", "External"]),
  trigger_mode: z.enum(["Manual", "Assignment", "Ready queue"]),
  enabled: z.boolean(),
});
export const scenario = z.strictObject({
  title: text.max(150),
  given: text.max(600),
  when: text.max(600),
  // biome-ignore lint/suspicious/noThenProperty: Gherkin Then step field
  then: text.max(600),
});
export const result = z.strictObject({
  summary: text.max(2000),
  scenarios: z.array(scenario).max(10).default([]),
  description: text.max(4000).optional(),
  subtasks: z.array(text.max(180)).max(10).default([]),
});
export const suggestion = z.strictObject({
  summary: text.max(2000),
  items: z.array(z.int().positive()).min(1).max(50),
});
export type Agent = z.infer<typeof profile> & { id: string };

const taskOutput = result.extend({
  skippedChildren: z.boolean().optional(),
  items: z.never().optional(),
  accepted: z.never().optional(),
});
const planningOutput = z.object({
  summary: z.string(),
  items: z.array(z.object({ num: z.int(), version: z.int() })),
  accepted: z.array(z.int()).optional(),
  scenarios: z.never().optional(),
  description: z.never().optional(),
  subtasks: z.never().optional(),
  skippedChildren: z.never().optional(),
});
const summary = z.object({
  id: z.string(),
  agent: z.string(),
  state: z.enum([
    "queued",
    "working",
    "review",
    "approved",
    "rejected",
    "failed",
    "cancelled",
  ]),
  created: z.string(),
  requested_by: z.string(),
  reviewed_by: z.string().nullable(),
  attempts: z.int(),
  error: z.string().nullable(),
  tokens: z.int().nullable(),
});
export const run = z.union([
  summary.extend({
    num: z.int(),
    version: z.int(),
    sprint: z.null(),
    output: taskOutput.nullable(),
  }),
  summary.extend({
    num: z.null(),
    version: z.null(),
    sprint: z.int(),
    output: planningOutput.nullable(),
  }),
]);
export type Run = z.infer<typeof run>;
export const providerInfo = z.object({
  revision: z.int().positive().optional(),
  model: z.string(),
  endpoint: z.string().optional(),
  workers: z.int().optional(),
  timeout: z.int().optional(),
  retries: z.int().optional(),
  has_key: z.boolean().optional(),
});
