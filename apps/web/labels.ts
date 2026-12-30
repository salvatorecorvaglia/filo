import type { TFunction } from "i18next";

const statusKeys: Record<string, string> = {
  Backlog: "backlog",
  Ready: "ready",
  "In progress": "inProgress",
  Review: "review",
  Done: "done",
};

const pageKeys: Record<string, string> = {
  Overview: "overview",
  "My work": "myWork",
  Board: "board",
  Planning: "planning",
  Backlog: "backlog",
  List: "list",
  Customize: "customize",
  Agents: "agents",
  Extensions: "extensions",
};

export const pageLabel = (page: string, t: TFunction) =>
  t(`nav.pages.${pageKeys[page] ?? "board"}`);

export const stageLabel = (
  stage: { id: string; name: string },
  t: TFunction,
) =>
  stage.name === stage.id && statusKeys[stage.id]
    ? t(`enums.status.${statusKeys[stage.id]}`)
    : stage.name;

export const priorityLabel = (priority: string, t: TFunction) =>
  t(`enums.priority.${priority.toLowerCase()}`, { defaultValue: priority });

export const statusFilterLabel = (value: string, t: TFunction) =>
  value === "All" ? t("enums.priority.all") : priorityLabel(value, t);

export const roleLabel = (role: string, t: TFunction) =>
  t(`enums.role.${role.toLowerCase()}`, { defaultValue: role });

export const sprintStateLabel = (state: string, t: TFunction) =>
  t(`enums.sprintState.${state}`, { defaultValue: state });

export const runStateLabel = (state: string, t: TFunction) =>
  t(`enums.runState.${state}`, { defaultValue: state });

export const modeLabel = (mode: string, t: TFunction) =>
  t(`enums.mode.${mode}`, { defaultValue: mode });

export const triggerLabel = (trigger: string, t: TFunction) =>
  t(`enums.trigger.${trigger}`, { defaultValue: trigger });

export const kindLabel = (kind: string, t: TFunction) =>
  t(`enums.kind.${kind}`, { defaultValue: kind });

export const categoryLabel = (category: string, t: TFunction) =>
  t(`enums.category.${category}`, { defaultValue: category });

export const groupLabel = (group: string, t: TFunction) =>
  t(`enums.group.${group}`, { defaultValue: group });

const specialtyKeys: Record<string, string> = {
  "Quality analyst": "qualityAnalyst",
  "Product analyst": "productAnalyst",
  "Scrum assistant": "scrumAssistant",
};

export const specialtyLabel = (specialty: string, t: TFunction) =>
  specialtyKeys[specialty]
    ? t(`specialties.${specialtyKeys[specialty]}`)
    : specialty;

export const localeFor = (language: string) =>
  language === "en" ? "en-US" : "it-IT";

export const activityLabel = (body: string, t: TFunction) => {
  const exact: Record<string, string> = {
    "created this task": "activity.created",
    "reordered this task": "activity.reordered",
    "archived this task": "activity.archived",
    "restored this task": "activity.restored",
    "updated this task": "activity.updated",
    "returned to backlog": "activity.returnedToBacklog",
  };
  if (exact[body]) return t(exact[body]);
  let match = body.match(/^moved from (.+) to (.+)$/);
  if (match)
    return t("activity.movedFromTo", {
      from: stageLabel({ id: match[1], name: match[1] }, t),
      to: stageLabel({ id: match[2], name: match[2] }, t),
    });
  match = body.match(/^assigned to (.+)$/);
  if (match) return t("activity.assignedTo", { name: match[1] });
  match = body.match(/^approved subtask of #(\d+)$/);
  if (match) return t("activity.approvedSubtaskOf", { num: match[1] });
  match = body.match(/^(approved|rejected|cancelled) agent work$/);
  if (match)
    return t("activity.agentWork", {
      state: t(`activity.states.${match[1]}`),
    });
  return body;
};
