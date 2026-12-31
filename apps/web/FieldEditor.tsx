import { useTranslation } from "react-i18next";
import {
  type Field,
  hasChoices,
  kinds,
} from "../../packages/contracts/config.ts";
import type { EditorProps } from "./configEdits.ts";
export function FieldEditor({
  draft,
  i,
  update,
  previous,
}: EditorProps & { previous: (id: string) => boolean }) {
  const { t: tr } = useTranslation();
  const { fields } = draft;
  const f = fields[i];
  return (
    <div className="line">
      <select
        aria-label={tr("customize.fieldType")}
        disabled={previous(f.id)}
        value={f.kind}
        onChange={(e) =>
          update((n) => (n.fields[i].kind = e.target.value as Field["kind"]))
        }
      >
        {kinds.map((k) => (
          <option key={k} value={k}>
            {tr(`enums.kind.${k}`, { defaultValue: k })}
          </option>
        ))}
      </select>
      <label>
        <input
          type="checkbox"
          checked={f.required}
          onChange={() => update((n) => (n.fields[i].required = !f.required))}
        />
        {tr("customize.required")}
      </label>
      {hasChoices(f) && (
        <input
          aria-label={tr("customize.optionsAria")}
          placeholder={tr("customize.optionsPlaceholder")}
          value={f.options}
          onChange={(e) =>
            update((n) => (n.fields[i].options = e.target.value))
          }
        />
      )}
    </div>
  );
}
