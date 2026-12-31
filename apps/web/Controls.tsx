import { type ComponentProps, useId } from "react";
import { useTranslation } from "react-i18next";

export function IconButton({
  label,
  ...props
}: Omit<ComponentProps<"button">, "type" | "aria-label"> & { label: string }) {
  return <button type="button" aria-label={label} title={label} {...props} />;
}

export function ColorPicker({
  value,
  change,
}: {
  value: string;
  change: (color: string) => void;
}) {
  const { t } = useTranslation();
  const id = useId();
  return (
    <>
      <IconButton
        className="swatch"
        label={t("customize.color")}
        popoverTarget={id}
      >
        <span style={{ backgroundColor: value }} />
      </IconButton>
      <div popover="auto" id={id} className="color-popover">
        <div className="color-options">
          {[
            "#969bac",
            "#4796de",
            "#e9a32f",
            "#9873e5",
            "#30ae83",
            "#ef5350",
            "#26c6da",
            "#ec4899",
          ].map((color) => (
            <IconButton
              key={color}
              label={color}
              aria-pressed={value.toLowerCase() === color}
              className="swatch"
              onClick={(e) => {
                change(color);
                e.currentTarget
                  .closest<HTMLElement>("[popover]")
                  ?.hidePopover();
              }}
            >
              <span style={{ backgroundColor: color }} />
            </IconButton>
          ))}
        </div>
        <label>
          {t("customize.color")} · {value}
          <input
            type="color"
            value={value}
            onChange={(e) => change(e.target.value)}
          />
        </label>
      </div>
    </>
  );
}
