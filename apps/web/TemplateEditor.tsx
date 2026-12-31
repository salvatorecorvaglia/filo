import { useTranslation } from "react-i18next";
import { priorities } from "../../packages/contracts/tasks.ts";
import type { EditorProps } from "./configEdits.ts";
import { stageLabel } from "./labels.ts";
export function TemplateEditor({ draft, i, update }: EditorProps) {
  const { t: tr } = useTranslation();
  const { columns, templates } = draft;
  const t = templates[i];
  return (
    <>
      <label>
        {tr("customize.taskTitle")}
        <input
          value={t.title}
          onChange={(e) =>
            update((n) => (n.templates[i].title = e.target.value))
          }
        />
      </label>
      <label>
        {tr("customize.description")}
        <textarea
          value={t.description}
          onChange={(e) =>
            update((n) => (n.templates[i].description = e.target.value))
          }
        />
      </label>
      <div className="pair">
        <label>
          {tr("customize.initialStatus")}
          <select
            value={t.status}
            onChange={(e) =>
              update((n) => (n.templates[i].status = e.target.value))
            }
          >
            {columns.map((v) => (
              <option key={v.id} value={v.id}>
                {stageLabel(v, tr)}
              </option>
            ))}
          </select>
        </label>
        <label>
          {tr("customize.priority")}
          <select
            value={t.priority}
            onChange={(e) =>
              update(
                (n) =>
                  (n.templates[i].priority = e.target
                    .value as typeof t.priority),
              )
            }
          >
            {priorities.map((v) => (
              <option key={v} value={v}>
                {tr(`enums.priority.${v.toLowerCase()}`, {
                  defaultValue: v,
                })}
              </option>
            ))}
          </select>
        </label>
      </div>
      <label>
        {tr("customize.labels")}
        <input
          value={t.labels}
          onChange={(e) =>
            update((n) => (n.templates[i].labels = e.target.value))
          }
        />
      </label>
    </>
  );
}
