import { useTranslation } from "react-i18next";
import {
  hasChoices,
  isDecimal,
  options,
} from "../../packages/contracts/config.ts";
import type { Snapshot, Task } from "../../packages/contracts/tasks.ts";
export function ExtraFields({ data, task }: { data: Snapshot; task: Task }) {
  const { t } = useTranslation();
  return data.settings.fields
    .filter((f) => !f.archived)
    .map((f) => {
      const value = task.extras[f.id];
      const props = { id: f.id, name: f.id, required: f.required };
      return (
        <label key={f.id} htmlFor={f.id}>
          {f.name}
          {f.required ? " *" : ""}
          {f.kind === "Checkbox" ? (
            <input
              {...props}
              type="checkbox"
              value="true"
              defaultChecked={value === "true"}
            />
          ) : f.kind === "Member" || hasChoices(f) ? (
            <select
              {...props}
              multiple={f.kind === "Multi-select"}
              defaultValue={value ?? (f.kind === "Multi-select" ? [] : "")}
            >
              {f.kind !== "Multi-select" && (
                <option value="">{t("common.choose")}</option>
              )}
              {f.kind === "Member" &&
                typeof value === "string" &&
                value &&
                !(data.fieldPeople ?? data.people).some(
                  (p) => p.id === value,
                ) && <option value={value}>{t("access.former")}</option>}
              {f.kind === "Member"
                ? (data.fieldPeople ?? data.people).map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.name}
                    </option>
                  ))
                : options(f).map((o) => <option key={o}>{o}</option>)}
            </select>
          ) : (
            <input
              {...props}
              type={
                f.kind === "Number" &&
                typeof value === "string" &&
                !isDecimal(value)
                  ? "text"
                  : f.kind.toLowerCase()
              }
              step="any"
              defaultValue={value ?? ""}
            />
          )}
        </label>
      );
    });
}
