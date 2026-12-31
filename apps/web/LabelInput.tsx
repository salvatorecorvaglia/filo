import { useId, useState } from "react";
import { useTranslation } from "react-i18next";
import { splitLabels } from "./TaskFilters.tsx";
export function LabelInput({
  initial,
  options,
  dirty,
}: {
  initial: string;
  options: string[];
  dirty: () => void;
}) {
  const { t } = useTranslation();
  const id = useId();
  const [tags, set] = useState(() => splitLabels(initial));
  const [input, type] = useState("");
  const value = [...tags, input].filter(Boolean).join(",");
  function commit(raw: string) {
    set(splitLabels([...tags, raw].join(",")));
    type("");
    dirty();
  }
  return (
    <div className="tag-field">
      <label htmlFor={id}>{t("drawer.labels")}</label>
      <div className="chips">
        {tags.map((tag) => (
          <button
            type="button"
            key={tag}
            aria-label={t("ui.removeTag", { name: tag })}
            onClick={() => {
              set(tags.filter((item) => item !== tag));
              dirty();
            }}
          >
            {tag} ×
          </button>
        ))}
      </div>
      <input type="hidden" name="labels" value={value} />
      <input
        id={id}
        list={`${id}-suggest`}
        aria-describedby={`${id}-help`}
        placeholder={t("drawer.labelsPlaceholder")}
        maxLength={Math.max(
          0,
          120 - tags.join(",").length - Number(tags.length > 0),
        )}
        value={input}
        onChange={(e) => {
          const raw = e.target.value;
          if (raw.includes(",")) commit(raw);
          else type(raw);
        }}
        onKeyDown={(e) => {
          if (
            e.key === "Enter" &&
            !e.nativeEvent.isComposing &&
            !e.metaKey &&
            !e.ctrlKey
          ) {
            e.preventDefault();
            commit(input);
          }
        }}
        onBlur={() => {
          if (input.trim()) commit(input);
        }}
      />
      <datalist id={`${id}-suggest`}>
        {options
          .filter((item) => !tags.includes(item))
          .map((item) => (
            <option key={item} value={item} />
          ))}
      </datalist>
      <small id={`${id}-help`}>{t("ui.tagHelp")}</small>
    </div>
  );
}
