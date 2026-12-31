import { useTranslation } from "react-i18next";
import { priorities } from "../../packages/contracts/tasks.ts";
import type { EditorProps } from "./configEdits.ts";
import { toggle } from "./configEdits.ts";
import { stageLabel } from "./labels.ts";
export function LayoutEditor({ draft, i, update }: EditorProps) {
  const { t: tr } = useTranslation();
  const { columns, fields, layouts } = draft;
  const l = layouts[i];
  return (
    <>
      <div className="pair">
        <label>
          {tr("customize.groupCards")}
          <select
            value={l.group}
            onChange={(e) =>
              update(
                (n) => (n.layouts[i].group = e.target.value as typeof l.group),
              )
            }
          >
            {["None", "Priority", "Assignee"].map((v) => (
              <option key={v} value={v}>
                {tr(`enums.group.${v}`, { defaultValue: v })}
              </option>
            ))}
          </select>
        </label>
        <label>
          {tr("customize.priority")}
          <select
            value={l.priority}
            onChange={(e) =>
              update(
                (n) =>
                  (n.layouts[i].priority = e.target.value as typeof l.priority),
              )
            }
          >
            {["All", ...priorities].map((v) => (
              <option key={v} value={v}>
                {v === "All"
                  ? tr("enums.priority.all")
                  : tr(`enums.priority.${v.toLowerCase()}`, {
                      defaultValue: v,
                    })}
              </option>
            ))}
          </select>
        </label>
      </div>
      <div className="line">
        <label>
          <input
            type="checkbox"
            checked={l.mine}
            onChange={() => update((n) => (n.layouts[i].mine = !l.mine))}
          />
          {tr("customize.assignedToMe")}
        </label>
        <label>
          <input
            type="checkbox"
            checked={l.compact}
            onChange={() => update((n) => (n.layouts[i].compact = !l.compact))}
          />
          {tr("customize.compactCards")}
        </label>
      </div>
      <small>{tr("customize.visibleColumns")}</small>
      <div className="line">
        {columns.map((v) => (
          <label key={v.id}>
            <input
              type="checkbox"
              checked={l.visible.includes(v.id)}
              onChange={() =>
                update((n) => (n.layouts[i].visible = toggle(l.visible, v.id)))
              }
            />
            {stageLabel(v, tr)}
          </label>
        ))}
      </div>
      {fields.some((v) => !v.archived) && (
        <>
          <small>{tr("customize.showOnCards")}</small>
          <div className="line">
            {fields
              .filter((v) => !v.archived)
              .map((v) => (
                <label key={v.id}>
                  <input
                    type="checkbox"
                    checked={l.show.includes(v.id)}
                    onChange={() =>
                      update((n) => (n.layouts[i].show = toggle(l.show, v.id)))
                    }
                  />
                  {v.name}
                </label>
              ))}
          </div>
        </>
      )}
    </>
  );
}
