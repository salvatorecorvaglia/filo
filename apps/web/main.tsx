import { LogOut, Moon, Sun } from "lucide-react";
import { lazy, Suspense, useEffect, useState } from "react";
import { createRoot } from "react-dom/client";
import { useTranslation } from "react-i18next";
import {
  authResponse,
  type Session,
  session as sessionSchema,
} from "../../packages/contracts/api.ts";
import { api, errorMessage } from "./api.ts";

import { canDiscard } from "./Dialog.tsx";
import { avatarInitials } from "./labels.ts";
import "./i18n.ts";
import { LanguageSwitch } from "./LanguageSwitch.tsx";
import { pageLabel } from "./labels.ts";
import "@fontsource-variable/inter";
import "./style.css";

import { AuthForm } from "./AuthForm.tsx";
import { logo } from "./Brand.tsx";
import { Navigation } from "./Navigation.tsx";

const Overview = lazy(() =>
  import("./Overview.tsx").then((m) => ({ default: m.Overview })),
);

function storedTheme() {
  return localStorage.theme === "dark" || localStorage.theme === "light"
    ? localStorage.theme
    : undefined;
}
function systemDark() {
  return window.matchMedia("(prefers-color-scheme: dark)").matches;
}
function App() {
  const { t } = useTranslation();
  const [Board, loadBoard] = useState<typeof import("./Board.tsx").Board>();
  const [session, set] = useState<Session>();
  const [error, warn] = useState("");

  const [dark, toggle] = useState(() => {
    const theme = storedTheme();
    return theme ? theme === "dark" : systemDark();
  });
  const [busy, wait] = useState(false);
  useEffect(() => {
    api("session")
      .then(async (v) => {
        const result = sessionSchema.parse(v);
        if (result.user && result.projects?.length) {
          const board = await import("./Board.tsx");
          loadBoard(() => board.Board);
        }
        set(result);
      })
      .catch((e) => warn(errorMessage(e)));
  }, []);
  useEffect(() => {
    const query = window.matchMedia("(prefers-color-scheme: dark)");
    const sync = () => {
      if (!storedTheme()) toggle(query.matches);
    };
    query.addEventListener("change", sync);
    return () => query.removeEventListener("change", sync);
  }, []);
  const theme = (
    <button
      type="button"
      className="theme"
      aria-label={t("auth.toggleTheme")}
      onClick={() => {
        localStorage.theme = dark ? "light" : "dark";
        toggle(!dark);
      }}
    >
      {dark ? <Sun /> : <Moon />}
    </button>
  );
  const user = session?.user;
  const [page, navigate] = useState("Board");
  const [dirty, markDirty] = useState(false);
  const [preferredProject, selectProject] = useState(
    () => sessionStorage.project ?? localStorage.project,
  );
  const project =
    session?.projects?.find((p: { id: string }) => p.id === preferredProject) ??
    session?.projects?.[0];
  useEffect(() => {
    if (project) sessionStorage.project = project.id;
  }, [project]);
  async function submit(action: string, data = {}) {
    if (busy) return;
    wait(true);
    warn("");

    try {
      const result = authResponse.parse(await api(action, data));
      if (!result.link) {
        if (action !== "auth/logout") history.replaceState(null, "", "/");
        location.reload();
      }
    } catch (e) {
      warn(errorMessage(e));
    } finally {
      wait(false);
    }
  }
  const alert = error && <p role="alert">{error}</p>;
  function openPage(title: string) {
    if (page !== title && canDiscard(dirty)) {
      markDirty(false);
      navigate(title);
    }
  }
  const initials = avatarInitials(user?.name ?? "") || "U";
  return (
    <main className={dark ? "dark" : ""}>
      {(!user || !project) && (
        <div className="auth-theme">
          <LanguageSwitch />
          {theme}
        </div>
      )}
      {!session ? (
        <section>{alert || t("auth.opening")}</section>
      ) : !user ? (
        <AuthForm
          busy={busy}
          submit={submit}
          alert={alert}
          setup={session.setup}
        />
      ) : !project || !Board ? (
        <section>{alert || t("auth.noProjects")}</section>
      ) : (
        <div className="shell">
          <a className="skip" href="#workspace">
            {t("auth.skipToWorkspace")}
          </a>
          <aside>
            <div className="brandRow">{logo}</div>
            <div className="workspace">
              <span className="workspaceIcon" aria-hidden="true">
                {session.org.slice(0, 1).toUpperCase()}
              </span>
              <div>
                <b>{session.org}</b>
                <small>{t("auth.workspace")}</small>
              </div>
            </div>
            <label className="projectPicker">
              <span>{t("auth.currentProject")}</span>
              <select
                aria-label={t("auth.currentProject")}
                disabled={busy}
                value={project.id}
                onChange={(e) => {
                  if (!canDiscard(dirty)) return;
                  markDirty(false);
                  warn("");

                  sessionStorage.project = localStorage.project =
                    e.target.value;
                  selectProject(e.target.value);
                  navigate("Board");
                }}
              >
                {session.projects.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.name}
                  </option>
                ))}
              </select>
            </label>
            <Navigation
              page={page}
              lead={project.role === "Lead"}
              onNavigate={openPage}
            />
            <div className="sidebarFooter">
              <div className="userChip">
                <span className="avatar" aria-hidden="true">
                  {initials}
                </span>
                <div>
                  <b>{user.name}</b>
                  <small>{user.email}</small>
                </div>
              </div>
              <div className="sidebarActions">
                <LanguageSwitch />
                {theme}
                <button
                  type="button"
                  className="logout"
                  disabled={busy}
                  onClick={() => {
                    if (canDiscard(dirty)) {
                      void submit("auth/logout");
                    }
                  }}
                >
                  <LogOut />
                  {t("auth.signOut")}
                </button>
              </div>
            </div>
          </aside>
          <article tabIndex={-1} id="workspace">
            <header>
              <nav className="breadcrumbs" aria-label={t("nav.breadcrumbs")}>
                <button
                  className="breadcrumb-link"
                  type="button"
                  title={session.org}
                  onClick={() => openPage("Overview")}
                >
                  {session.org}
                </button>
                {page !== "Overview" && (
                  <>
                    <span aria-hidden="true">/</span>
                    {page === "Board" ? (
                      <span title={project.name}>{project.name}</span>
                    ) : (
                      <button
                        className="breadcrumb-link"
                        type="button"
                        title={project.name}
                        onClick={() => openPage("Board")}
                      >
                        {project.name}
                      </button>
                    )}
                  </>
                )}
                <span aria-hidden="true">/</span>
                <span aria-current="page">{pageLabel(page, t)}</span>
              </nav>
            </header>
            <Suspense
              fallback={
                <div className="content" role="status">
                  {t("auth.opening")}
                </div>
              }
            >
              {page !== "Overview" ? (
                <Board
                  onDirtyChange={markDirty}
                  key={`${project.id}:${page}`}
                  page={page}
                  project={project}
                  user={user.id}
                  mine={page === "My work"}
                />
              ) : (
                <Overview
                  openPage={openPage}
                  user={user}
                  project={project}
                  busy={busy}
                  wait={wait}
                  warn={warn}
                  alert={alert}
                />
              )}
            </Suspense>
          </article>
        </div>
      )}
    </main>
  );
}
const root = document.getElementById("root");
if (!root) throw Error("Missing root element");
createRoot(root).render(<App />);
