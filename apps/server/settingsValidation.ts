import {
  type Config,
  core,
  hasChoices,
  options,
} from "../../packages/contracts/config.ts";
import { fail } from "./errors.ts";
export function validateSettings(old: Config, settings: Config) {
  for (const group of Object.values(settings)) {
    if (
      new Set(group.map((x) => x.id)).size !== group.length ||
      new Set(group.map((x) => x.name.toLowerCase())).size !== group.length
    )
      fail(400, "uniqueNames");
  }
  const find = (key: string) => settings.columns.find((c) => c.id === key);
  for (const key of core) {
    const c = find(key);
    if (!c || c.complete !== (key === "Done")) fail(400, "builtInRoles");
    if (["Backlog", "Ready", "Done"].includes(key) && c.limit)
      fail(400, "wipWorkingStages");
  }
  for (const c of settings.columns) {
    if (c.blocked.some((k) => !find(k))) fail(400, "unknownTransition");
    const previous = old.columns.find((v) => v.id === c.id);
    if (previous && previous.complete !== c.complete)
      fail(400, "newStageForCompletion");
  }
  for (const t of settings.templates)
    if (!find(t.status)) fail(400, "invalidTemplateStatus");
  for (const view of settings.layouts)
    if (
      view.visible.some((k) => !find(k)) ||
      view.show.some((k) => !settings.fields.some((f) => f.id === k))
    )
      fail(400, "invalidBoardLayout");
  for (const f of old.fields) {
    const next = settings.fields.find((x) => x.id === f.id);
    if (
      !next ||
      next.kind !== f.kind ||
      options(f).some((v) => !options(next).includes(v))
    )
      fail(400, "preserveFieldTypes");
  }
  for (const f of settings.fields) {
    if (!hasChoices(f)) continue;
    const choices = options(f);
    if (!choices.length) fail(400, "provideChoices", { name: f.name });
    if (new Set(choices).size !== choices.length)
      fail(400, "duplicateChoices", { name: f.name });
  }
  const doing = find("In progress");
  const review = find("Review");
  if (!doing || !review) fail(400, "builtInRoles");
  return { find, doing, review };
}
