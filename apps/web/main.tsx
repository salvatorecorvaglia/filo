import { ChevronUp, LogOut, Moon, PanelLeft, Search, Sun } from "lucide-react";
import { lazy, Suspense, useEffect, useState } from "react";
import { createRoot } from "react-dom/client";
import { useTranslation } from "react-i18next";
import {
  authResponse,
  type Session,
  session as sessionSchema,
} from "../../packages/contracts/api.ts";
import {
  api,
  errorMessage,
  invalidate,
  notifySessionChange,
  sessionBlocked,
} from "./api.ts";
import { canDiscard } from "./Dialog.tsx";
import { avatarInitials } from "./labels.ts";
import { local, rememberProject, tabStore } from "./storage.ts";
import "./i18n.ts";
import { LanguageSwitch } from "./LanguageSwitch.tsx";
import { pageLabel } from "./labels.ts";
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
        local.setItem("theme", dark ? "light" : "dark");
        toggle(!dark);
      }}
    >
      {dark ? <Sun /> : <Moon />}
    </button>
  );
  const user = session?.user;
  const [page, navigate] = useState("Board");
  const [collapsed, fold] = useState(
    () => local.getItem("sidebar") === "compact",
  );
  const [commands, palette] = useState(false);
  const [profile, menu] = useState(false);
  const [dirty, markDirty] = useState(false);
  const [preferredProject, selectProject] = useState(
    () => tabStore.getItem("project") ?? local.getItem("project"),
  );
  const project =
    session?.projects?.find((p: { id: string }) => p.id === preferredProject) ??
    session?.projects?.[0];
  useEffect(() => {
    if (project) {
      tabStore.setItem("project", project.id);
      selectProject(project.id);
    }
  }, [project]);
  useEffect(() => {
    if (!session?.user) return;
    let active: AbortController | undefined;
    const refresh = async () => {
      if (sessionBlocked()) return;
      active?.abort();
      const request = new AbortController();
      active = request;
      try {
        const next = sessionSchema.parse(
          await api("session", undefined, request.signal),
        );
        if (request.signal.aborted || sessionBlocked()) return;
        if (
          !next.user ||
          next.user.id !== session.user?.id ||
          next.user.role !== session.user.role ||
          (project &&
            !next.projects.some(
              (p) => p.id === project.id && p.role === project.role,
            ))
        ) {
          invalidate();
          return;
        }
        if (!Board && next.projects.length) {
          const module = await import("./Board.tsx");
          if (request.signal.aborted || sessionBlocked()) return;
          loadBoard(() => module.Board);
        }
        set(next);
      } catch {
        // Keep the current workspace during transient network failures.
      }
    };
    window.addEventListener("focus", refresh);
    window.addEventListener("filo-catalog", refresh);
    const timer = !project ? window.setInterval(refresh, 30000) : undefined;
    return () => {
      active?.abort();
      clearInterval(timer);
      window.removeEventListener("focus", refresh);
      window.removeEventListener("filo-catalog", refresh);
    };
  }, [session, project, Board]);
  useEffect(() => {
    function shortcut(e: KeyboardEvent) {
      if (
        !user ||
        !project ||
        e.isComposing ||
        document.querySelector("dialog[open]")
      )
        return;
      if (e.key === "Escape") menu(false);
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
  function openPage(title: string) {
    menu(false);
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
                onChange={(e) => {
                  if (!canDiscard(dirty)) return;
                  markDirty(false);
                  warn("");

                  rememberProject(e.target.value);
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
            <button
              type="button"
              className="command-launch"
              title={t("ui.commands")}
              aria-keyshortcuts="Control+k Meta+k"
              onClick={() => palette(true)}
            >
              <Search />
              <span>{t("ui.commands")}</span>
              <kbd>
                {/Mac|iPhone|iPad/.test(navigator.platform) ? "⌘" : "Ctrl"} K
              </kbd>
            </button>
            <Navigation
              admin={user.role !== "Member"}
              page={page}
              lead={project.role === "Lead"}
              onNavigate={openPage}
            />
            <div className="sidebarFooter">
              {profile && (
                <div className="profile-options">
                  <button type="button" onClick={() => openPage("Account")}>
                    {t("ui.account")}
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      menu(false);
                      if (canDiscard(dirty)) void submit("auth/logout");
                    }}
                    disabled={busy}
                  >
                    <LogOut />
                    {t("auth.signOut")}
                  </button>
                </div>
              )}
              <button
                className="userChip"
                type="button"
                aria-expanded={profile}
                onClick={() => menu(!profile)}
              >
                <span className="avatar">{initials}</span>
                <span className="profile-text">
                  <b>{user.name}</b>
                  <small>{user.email}</small>
                </span>
                <span className="sr-only">{t("ui.profile")}</span>
                <ChevronUp />
              </button>
              <div className="sidebarActions">
                <LanguageSwitch />
                {theme}
              </div>
            </div>
          </aside>
          <article tabIndex={-1} id="workspace">
            {alert}
            {commands && (
              <CommandPalette
                admin={user.role !== "Member"}
                lead={project.role === "Lead"}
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
                  menu(false);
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
      <SessionRecovery previous={session} />
    </main>
  );
}
const root = document.getElementById("root");
if (!root) throw Error("Missing root element");
createRoot(root).render(<App />);
