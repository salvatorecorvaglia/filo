import { useTranslation } from "react-i18next";
import { core } from "../../packages/contracts/config.ts";
import type { Snapshot } from "../../packages/contracts/tasks.ts";
import type { EditorProps } from "./configEdits.ts";
import { toggle } from "./configEdits.ts";
import { stageLabel } from "./labels.ts";
export function ColumnEditor({
  draft,
  i,
  update,
  base,
}: EditorProps & { base: Snapshot }) {
  const { t: tr } = useTranslation();
  const { columns } = draft;
  const c = columns[i];
  return (
    <details>
      <summary>{tr("customize.transitions")}</summary>
      {!core.includes(c.id) && (
        <label>
          <input
            type="checkbox"
            checked={c.complete}
            disabled={base.settings.columns.some((x) => x.id === c.id)}
            onChange={() =>
              update((n) => (n.columns[i].complete = !c.complete))
            }
          />
          {tr("customize.countsComplete")}
        </label>
      )}
      {!["Ready", "Backlog", "Done"].includes(c.id) && (
        <label>
          {tr("customize.wipLimit")}
          <input
            type="number"
            min={0}
            max={999}
            value={c.limit}
            onChange={(e) =>
              update((n) => (n.columns[i].limit = Number(e.target.value)))
            }
          />
        </label>
      )}
      <small>{tr("customize.allowMoves")}</small>
      <div className="line">
        {columns
          .filter((v) => v !== c)
          .map((v) => (
            <label key={v.id}>
              <input
                type="checkbox"
                checked={!c.blocked.includes(v.id)}
                onChange={() =>
                  update(
                    (n) => (n.columns[i].blocked = toggle(c.blocked, v.id)),
                  )
                }
              />
              {stageLabel(v, tr)}
            </label>
          ))}
      </div>
    </details>
  );
}
