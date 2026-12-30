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
];
export const profile = z.strictObject({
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
export type Run = {
  id: string;
  agent: string;
  num: number | null;
  sprint: number | null;
  state: string;
  version: number;
  created: string;
  requested_by: string;
  reviewed_by?: string;
  attempts: number;
  error?: string;
  tokens?: number;
  output?: z.infer<typeof result> & {
    skippedChildren?: boolean;
    accepted?: number[];
    items?: { num: number; version: number }[];
  };
};
export type Provider = {
  endpoint: string;
  model: string;
  workers: number;
  timeout: number;
  retries: number;
  has_key: boolean;
};
