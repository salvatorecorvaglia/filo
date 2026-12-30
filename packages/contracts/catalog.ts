import { type Config, core } from "./config.ts";
import { manifest, type Pack } from "./extensions.ts";

const id = (n: number) =>
  `190eab10-2300-4000-8000-${String(n).padStart(12, "0")}`;
function pack(
  slug: string,
  name: string,
  category: Pack["category"],
  description: string,
  contents: Partial<Pack>,
) {
  return manifest.parse({
    format: 1,
    slug,
    name,
    category,
    description,
    version: "1.0.0",
    columns: [],
    fields: [],
    layouts: [],
    templates: [],
    agents: [],
    ...contents,
  });
}
function stage(n: number, name: string, color: string, limit = 0) {
  return { id: id(n), name, color, limit, complete: false, blocked: [] };
}
function field(n: number, name: string, choices = ""): Pack["fields"][number] {
  return {
    id: id(n),
    name,
    kind: choices ? "Select" : "Text",
    options: choices,
    required: false,
    archived: false,
  };
}
function layout(
  n: number,
  name: string,
  additional: number[],
  show: number[],
  group: Config["layouts"][number]["group"] = "None",
): Pack["layouts"][number] {
  return {
    id: id(n),
    name,
    visible: [...core, ...additional.map(id)],
    show: show.map(id),
    group,
    priority: "All",
    mine: false,
    compact: false,
  };
}
function task(
  n: number,
  name: string,
  description: string,
  labels: string,
  status = "Ready",
): Pack["templates"][number] {
  return {
    id: id(n),
    name,
    title: "",
    description,
    labels,
    status,
    priority: "Medium",
  };
}
export const catalog = [
  pack(
    "scrum",
    "Scrum essentials",
    "Workflow",
    "Refine stories before a sprint and review work by assignee.",
    {
      columns: [stage(1, "Refinement", "#9781d3")],
      layouts: [layout(2, "Sprint team", [1], [], "Assignee")],
      templates: [
        task(
          3,
          "User story",
          "As a …\nI want …\nSo that …\n\nAcceptance criteria\n- ",
          "Story",
          "Backlog",
        ),
        task(
          4,
          "Sprint retrospective",
          "What helped?\n\nWhat slowed us down?\n\nOne change for the next sprint",
          "Team",
        ),
      ],
    },
  ),
  pack(
    "scrumban",
    "Scrumban flow",
    "Workflow",
    "Manage intake and limit verification to three concurrent tasks.",
    {
      columns: [
        stage(5, "Intake", "#6090bd"),
        stage(6, "Verification", "#bd8327", 3),
      ],
      layouts: [layout(7, "Continuous flow", [5, 6], [], "Priority")],
      templates: [
        task(
          8,
          "Intake request",
          "Requested outcome\n\nDeadline and impact",
          "Request",
          id(5),
        ),
      ],
    },
  ),
  pack(
    "engineering",
    "Software delivery",
    "Team",
    "Track pull requests through review and release.",
    {
      columns: [stage(9, "Release queue", "#308684")],
      fields: [field(10, "Pull request")],
      layouts: [layout(11, "Release board", [9], [10])],
      templates: [
        task(
          12,
          "Engineering change",
          "Purpose\n\nImplementation\n\nTest plan\n\nRollback",
          "Engineering",
        ),
      ],
    },
  ),
  pack(
    "triage",
    "Bug triage",
    "Quality",
    "Capture severity, reproduction steps and impact in a priority view.",
    {
      fields: [
        field(13, "Severity", "Critical, Major, Minor, Cosmetic"),
        field(14, "Environment"),
      ],
      layouts: [layout(15, "Triage queue", [], [13, 14], "Priority")],
      templates: [
        task(
          16,
          "Bug report",
          "Steps to reproduce\n1. \n\nExpected result\n\nActual result",
          "Bug",
          "Backlog",
        ),
      ],
    },
  ),
  pack(
    "discovery",
    "Product discovery",
    "Team",
    "Turn customer interviews into testable product hypotheses.",
    {
      fields: [
        field(17, "Evidence link"),
        field(18, "Confidence", "Low, Medium, High"),
      ],
      layouts: [layout(19, "Opportunities", [], [17, 18])],
      templates: [
        task(
          20,
          "Hypothesis",
          "We believe …\nFor …\nWe will know when …",
          "Discovery",
          "Backlog",
        ),
      ],
    },
  ),
  pack(
    "marketing",
    "Campaign studio",
    "Team",
    "Coordinate content, channels and editorial approval.",
    {
      columns: [stage(21, "Editorial approval", "#bf6792")],
      fields: [field(22, "Channel", "Email, Social, Blog, Events")],
      layouts: [layout(23, "Campaign calendar board", [21], [22], "Assignee")],
      templates: [
        task(
          24,
          "Campaign brief",
          "Audience\n\nMessage\n\nCall to action\n\nSuccess measure",
          "Campaign",
        ),
      ],
    },
  ),
  pack(
    "bdd",
    "BDD & quality",
    "Quality",
    "Write Gherkin scenarios and record test outcomes.",
    {
      fields: [
        field(25, "Test result", "Untested, Passed, Failed, Blocked"),
        field(26, "Feature file"),
      ],
      templates: [
        task(
          27,
          "BDD scenario",
          "Feature: \n\nScenario: \n  Given \n  When \n  Then ",
          "BDD, QA",
        ),
      ],
      layouts: [layout(28, "Quality checks", [], [25, 26])],
    },
  ),
  pack(
    "agents",
    "Agent teammates",
    "Agents",
    "Create quality and planning teammates from these presets in Agents.",
    {
      version: "1.1.0",
      agents: [
        {
          name: "Ada",
          role: "Quality analyst",
          instructions:
            "Draft Given, When, Then scenarios from the acceptance criteria. Flag missing details for human review.",
          trigger: "Assignment",
        },
        {
          name: "Mira",
          role: "Scrum assistant",
          instructions:
            "Suggest a sprint within team capacity. Explain dependencies and ask for review before changing scope.",
          trigger: "Sprint planning",
        },
      ],
    },
  ),
];
