import { useState } from "react";
import { useTranslation } from "react-i18next";
import { Dialog } from "./Dialog.tsx";
import { pageGroups } from "./Navigation.tsx";

export function CommandPalette({
  admin,
  lead,
  close,
  navigate,
}: {
  admin: boolean;
  lead: boolean;
  close: () => void;
  navigate: (page: string) => void;
}) {
  const { t } = useTranslation();
  const [query, search] = useState("");
  const entries: { label: string; key?: string; run: () => void }[] = pageGroups
    .flatMap((g) => [...g.pages])
    .filter(
      (p) =>
        (admin || p.title !== "Manage") && (lead || p.title !== "Customize"),
    )
    .map((p) => ({
      label: t(p.key === "manage" ? "ui.manage" : `nav.pages.${p.key}`),
      run: () => navigate(p.title),
    }));
  entries.push({ label: t("ui.account"), run: () => navigate("Account") });
  const quick = document.getElementById("quick-create");
  if (quick)
    entries.push({
      label: t("ui.quick"),
      key: "Alt + C",
      run: () => quick.click(),
    });
  const create = document.getElementById("create-task");
  const input = document.querySelector<HTMLInputElement>(
    ".board .toolbar input",
  );
  if (create)
    entries.push({
      label: t("board.newTask"),

      run: () => create.click(),
    });
  if (input)
    entries.push({
      label: t("board.searchPlaceholder"),
      key: "Alt + /",
      run: () => input.focus(),
    });
  const matches = entries.filter((item) =>
    item.label.toLowerCase().includes(query.trim().toLowerCase()),
  );
  function run(index: number) {
    if (matches[index]) {
      close();
      requestAnimationFrame(matches[index].run);
    }
  }
  return (
    <Dialog
      label={t("ui.commands")}
      title={<b>{t("ui.commands")}</b>}
      busy={false}
      onDismiss={close}
    >
      <div className="palette">
        <input
          aria-label={t("ui.commands")}
          data-initial-focus
          value={query}
          onChange={(e) => search(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter" && !e.nativeEvent.isComposing) {
              e.preventDefault();
              run(0);
            }
            if (e.key === "ArrowDown")
              e.currentTarget.nextElementSibling
                ?.querySelector("button")
                ?.focus();
          }}
        />
        <div>
          {matches.map((item, i) => (
            <button
              type="button"
              key={item.label}
              onClick={() => run(i)}
              onKeyDown={(e) => {
                if (e.key === "ArrowDown" || e.key === "ArrowUp") {
                  e.preventDefault();
                  const node =
                    e.key === "ArrowDown"
                      ? e.currentTarget.nextElementSibling
                      : (e.currentTarget.previousElementSibling ??
                        e.currentTarget.parentElement?.previousElementSibling);
                  if (node instanceof HTMLElement) node.focus();
                }
              }}
            >
              {item.label}
              {item.key && <kbd>{item.key}</kbd>}
            </button>
          ))}
        </div>
        {!matches.length && <p role="status">{t("ui.nothing")}</p>}
        <details>
          <summary>{t("ui.guide")}</summary>
          <p>{t("ui.guideBody")}</p>
          <p>{t("ui.tip")}</p>
        </details>
      </div>
    </Dialog>
  );
}
