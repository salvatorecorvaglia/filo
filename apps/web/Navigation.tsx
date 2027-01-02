import {
  Building2,
  CalendarDays,
  Columns3,
  Layers,
  LayoutGrid,
  List,
  ListChecks,
  Settings2,
} from "lucide-react";
import { Fragment } from "react";
import { useTranslation } from "react-i18next";

export const pageGroups = [
  {
    label: "nav.workspace",
    pages: [{ title: "Overview", key: "overview", icon: LayoutGrid }],
  },
  {
    label: "nav.project",
    pages: [
      { title: "My work", key: "myWork", icon: ListChecks },
      { title: "Board", key: "board", icon: Columns3 },
      { title: "Backlog", key: "backlog", icon: Layers },
      { title: "Planning", key: "planning", icon: CalendarDays },
      { title: "List", key: "list", icon: List },
    ],
  },
  {
    label: "nav.configure",
    pages: [
      { title: "Customize", key: "customize", icon: Settings2 },
      { title: "Manage", key: "manage", icon: Building2 },
    ],
  },
] as const;
export function pageTranslationKey(key: string) {
  return key === "manage" ? "ui.manage" : `nav.pages.${key}`;
}
export function visiblePages(manage: boolean, lead: boolean) {
  return pageGroups
    .map((group) => ({
      ...group,
      pages: group.pages.filter(
        ({ title }) =>
          (title !== "Customize" || lead) && (title !== "Manage" || manage),
      ),
    }))
    .filter((group) => group.pages.length);
}
export function Navigation({
  page,
  lead,
  manage,
  onNavigate,
}: {
  page: string;
  lead: boolean;
  manage: boolean;
  onNavigate: (title: string) => void;
}) {
  const { t } = useTranslation();
  return (
    <nav aria-label={t("auth.navigation")}>
      {visiblePages(manage, lead).map(({ label, pages }) => {
        return (
          <Fragment key={label}>
            <span className="navLabel">{t(label)}</span>
            {pages.map(({ title, key, icon: Icon }) => (
              <button
                type="button"
                key={title}
                title={t(pageTranslationKey(key))}
                aria-current={page === title}
                onClick={() => onNavigate(title)}
              >
                <Icon />
                <span>{t(pageTranslationKey(key))}</span>
              </button>
            ))}
          </Fragment>
        );
      })}
    </nav>
  );
}
