import {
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

const pageGroups = [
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
    pages: [{ title: "Customize", key: "customize", icon: Settings2 }],
  },
] as const;
export function Navigation({
  page,
  lead,
  onNavigate,
}: {
  page: string;
  lead: boolean;
  onNavigate: (title: string) => void;
}) {
  const { t } = useTranslation();
  return (
    <nav aria-label={t("auth.navigation")}>
      {pageGroups.map((group) => {
        const pages = group.pages.filter(
          ({ title }) => title !== "Customize" || lead,
        );
        if (!pages.length) return null;
        return (
          <Fragment key={group.label}>
            <span className="navLabel">{t(group.label)}</span>
            {pages.map(({ title, key, icon: Icon }) => (
              <button
                type="button"
                key={title}
                aria-current={page === title}
                onClick={() => onNavigate(title)}
              >
                <Icon />
                {t(`nav.pages.${key}`)}
              </button>
            ))}
          </Fragment>
        );
      })}
    </nav>
  );
}
