import type { Config } from "../../packages/contracts/config.ts";

type NewItemLabels = {
  columns?: string;
  fields?: string;
  layouts?: string;
  templates?: string;
};
export function addItem(
  next: Config,
  tab: keyof Config,
  labels: NewItemLabels = {},
) {
  const id = crypto.randomUUID();

  switch (tab) {
    case "columns":
      next.columns.push({
        id,
        name: labels.columns ?? "New stage",
        color: "#7569dc",
        complete: false,
        blocked: [],
        limit: 0,
      });
      break;
    case "fields":
      next.fields.push({
        id,
        name: labels.fields ?? "New field",
        kind: "Text",
        options: "",
        required: false,
        archived: false,
      });
      break;
    case "layouts":
      next.layouts.push({
        id,
        name: labels.layouts ?? "New layout",
        group: "None",
        visible: next.columns.map((c) => c.id),
        priority: "All",
        show: [],
        compact: false,
        mine: false,
      });
      break;
    case "templates":
      next.templates.push({
        id,
        name: labels.templates ?? "New template",
        status: "Ready",
        priority: "Medium",
        title: "",
        description: "",
        labels: "",
      });
  }
}
export function removeItem(next: Config, tab: keyof Config, id: string) {
  const index = next[tab].findIndex((x) => x.id === id);
  if (index < 0) return;
  next[tab].splice(index, 1);
  if (tab === "columns") {
    for (const c of next.columns) c.blocked = c.blocked.filter((v) => v !== id);
    for (const l of next.layouts) l.visible = l.visible.filter((v) => v !== id);
    for (const t of next.templates) if (t.status === id) t.status = "Ready";
  }
  if (tab === "fields")
    for (const l of next.layouts) l.show = l.show.filter((v) => v !== id);
}

export type EditorProps = {
  draft: Config;
  i: number;
  update: (change: (next: Config) => void) => void;
};
export function toggle(ids: string[], id: string) {
  return ids.includes(id) ? ids.filter((i) => i !== id) : [...ids, id];
}
