import { Moon, PanelLeft, Search, Sun } from "lucide-react";
import { lazy, Suspense, useEffect, useState } from "react";
import { createRoot } from "react-dom/client";
import { useTranslation } from "react-i18next";
import packageJson from "../../package.json" with { type: "json" };
import { authResponse } from "../../packages/contracts/api.ts";
import { api, errorMessage, notifySessionChange } from "./api.ts";
import { useConfirm } from "./Dialog.tsx";
import { ProfileActions } from "./ProfileActions.tsx";
import { local, rememberProject } from "./storage.ts";
import { useWorkspaceSession } from "./useWorkspaceSession.ts";
import "./i18n.ts";
import { LanguageSwitch } from "./LanguageSwitch.tsx";
import { commandShortcut, pageLabel } from "./labels.ts";
import "@fontsource-variable/inter";
import "./style.css";
import "./controls.css";

import { AuthForm } from "./AuthForm.tsx";
import { logo } from "./Brand.tsx";
import { CommandPalette } from "./CommandPalette.tsx";
import { Navigation } from "./Navigation.tsx";
import { SessionRecovery } from "./SessionRecovery.tsx";

const Overview = lazy(() =>
  import("./Overview.tsx").then((m) => ({ default: m.Overview })),
);

function storedTheme() {
  const theme = local.getItem("theme");
  return theme === "dark" || theme === "light" ? theme : undefined;
}
function systemDark() {
  return window.matchMedia("(prefers-color-scheme: dark)").matches;
}
function App() {
  const { t } = useTranslation();
  const { confirmDiscard, dialog: confirmDialog } = useConfirm();
  const { session, project, selectProject, Board, startupError, retry } =
    useWorkspaceSession();
  const [error, warn] = useState("");

  const [dark, toggle] = useState(() => {
    const theme = storedTheme();
    return theme ? theme === "dark" : systemDark();
  });
  const [busy, wait] = useState(false);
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
        local.setItem("theme", dark ? "light" : "dark");
        toggle(!dark);
      }}
    >
      {dark ? <Sun /> : <Moon />}
    </button>
  );
  const user = session?.user;
  const canManage =
    !!user &&
    !!project &&
    (user.role !== "Member" || project.role === "Manager");
  const canLead =
    !!project && (project.role === "Lead" || project.role === "Manager");
  const [page, navigate] = useState("Board");
  const [collapsed, fold] = useState(
    () => local.getItem("sidebar") === "compact",
  );
  const [commands, palette] = useState(false);
  const [dirty, markDirty] = useState(false);
  useEffect(() => {
    function shortcut(e: KeyboardEvent) {
      if (
        !user ||
        !project ||
        e.isComposing ||
        document.querySelector("dialog[open]")
      )
        return;
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        palette(true);
        return;
      }
      if (
        e.ctrlKey ||
        e.metaKey ||
        !e.altKey ||
        (e.target instanceof HTMLElement &&
          e.target.closest("input,textarea,select,[contenteditable]"))
      )
        return;
      if (e.code === "Slash") {
        const search =
          document.querySelector<HTMLInputElement>(".toolbar input");
        if (search) {
          e.preventDefault();
          search.focus();
        }
      }
      if (e.code === "KeyC" && !e.repeat) {
        e.preventDefault();
        document.getElementById("quick-create")?.click();
      }
    }
    window.addEventListener("keydown", shortcut);
    return () => window.removeEventListener("keydown", shortcut);
  }, [user, project]);
  async function submit(action: string, data = {}) {
    if (busy) return;
    wait(true);
    warn("");

    try {
      authResponse.parse(await api(action, data));
      if (action !== "auth/logout") history.replaceState(null, "", "/");
      notifySessionChange();
      location.reload();
    } catch (e) {
      warn(errorMessage(e));
    } finally {
      wait(false);
    }
  }
  const alert = error && <p role="alert">{error}</p>;
  async function openPage(title: string) {
    if (page !== title && (await confirmDiscard(dirty))) {
      markDirty(false);
      navigate(title);
    }
  }
  return (
    <main className={dark ? "dark" : ""}>
      {(!user || !project) && (
        <div className="auth-theme">
          <LanguageSwitch />
          {theme}
        </div>
      )}
      {!session ? (
        <section>
          {startupError ? (
            <div>
              <p role="alert">{startupError}</p>
              <button type="button" onClick={retry}>
                {t("board.retryRefresh")}
              </button>
            </div>
          ) : (
            <span role="status">{t("auth.opening")}</span>
          )}
        </section>
      ) : !user ? (
        <AuthForm
          busy={busy}
          submit={submit}
          alert={alert}
          setup={session.setup}
        />
      ) : !project || !Board ? (
        <section>
          {alert || t("auth.noProjects")}{" "}
          <button
            type="button"
            disabled={busy}
            onClick={() => void submit("auth/logout")}
          >
            {t("auth.signOut")}
          </button>
        </section>
      ) : (
        <div className="shell" data-compact={collapsed}>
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
                onChange={async (e) => {
                  const select = e.currentTarget;
                  const next = select.value;
                  if (!(await confirmDiscard(dirty))) {
                    select.value = project.id;
                    return;
                  }
                  markDirty(false);
                  warn("");

                  rememberProject(next);
                  selectProject(next);
                  navigate("Overview");
                }}
              >
                {session.projects.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.name}
                  </option>
                ))}
              </select>
            </label>
            <button
              type="button"
              className="command-launch"
              title={t("ui.commands")}
              aria-keyshortcuts="Control+k Meta+k"
              onClick={() => palette(true)}
            >
              <Search />
              <span>{t("ui.commands")}</span>
              <kbd>{commandShortcut()}</kbd>
            </button>
            <Navigation
              manage={canManage}
              page={page}
              lead={canLead}
              onNavigate={openPage}
            />
            <div className="sidebarFooter">
              <ProfileActions
                user={user}
                busy={busy}
                account={() => openPage("Account")}
                logout={async () => {
                  if (await confirmDiscard(dirty)) await submit("auth/logout");
                }}
              />
              <div className="sidebarActions">
                <LanguageSwitch />
                {theme}
                <span className="appVersion">v{packageJson.version}</span>
              </div>
            </div>
          </aside>
          <article tabIndex={-1} id="workspace">
            {alert}
            {commands && (
              <CommandPalette
                manage={canManage}
                lead={canLead}
                close={() => palette(false)}
                navigate={openPage}
              />
            )}
            <header>
              <button
                type="button"
                className="sidebar-toggle"
                aria-label={t(collapsed ? "ui.expand" : "ui.collapse")}
                onClick={() => {
                  local.setItem("sidebar", collapsed ? "full" : "compact");
                  fold(!collapsed);
                }}
              >
                <PanelLeft />
              </button>
              <nav className="breadcrumbs" aria-label={t("nav.breadcrumbs")}>
                <button
                  className="breadcrumb-link"
                  type="button"
                  title={session.org}
                  onClick={() => openPage("Overview")}
                >
                  {session.org}
                </button>
                {!["Overview", "Account"].includes(page) && (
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
                <span aria-current="page">
                  {page === "Account"
                    ? t("ui.account")
                    : page === "Manage"
                      ? t("ui.manage")
                      : pageLabel(page, t)}
                </span>
              </nav>
            </header>
            <Suspense
              fallback={
                <div className="content" role="status">
                  {t("auth.opening")}
                </div>
              }
            >
              {!["Overview", "Account", "Manage"].includes(page) ? (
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
                  page={page}
                  openPage={openPage}
                  user={user}
                  project={project}
                  busy={busy}
                  wait={wait}
                  warn={warn}
                />
              )}
            </Suspense>
          </article>
        </div>
      )}
      {confirmDialog}
      <SessionRecovery previous={session} />
    </main>
  );
}
const root = document.getElementById("root");
if (!root) throw Error("Missing root element");
createRoot(root).render(<App />);
