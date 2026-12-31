import {
  ArrowRight,
  Bot,
  Cable,
  CalendarDays,
  Check,
  Columns3,
  Layers,
  LayoutGrid,
  List,
  ListChecks,
  LockKeyhole,
  LogOut,
  Moon,
  Settings2,
  Sun,
  UserPlus,
} from "lucide-react";
import { Fragment, useEffect, useState } from "react";
import { createRoot } from "react-dom/client";
import { useTranslation } from "react-i18next";
import {
  authResponse,
  projectCreated,
  type Session,
  session as sessionSchema,
} from "../../packages/contracts/api.ts";
import { api, errorMessage } from "./api.ts";
import { Board } from "./Board.tsx";
import { canDiscard } from "./Dialog.tsx";
import "./i18n.ts";
import { LanguageSwitch } from "./LanguageSwitch.tsx";
import { pageLabel, roleLabel } from "./labels.ts";
import { Sessions } from "./Sessions.tsx";
import "@fontsource-variable/inter";
import "./style.css";

const logo = (
  <strong>
    <Cable />
    Filo
  </strong>
);
const pageGroups = [
  {
    label: "nav.workspace",
    pages: [
      { title: "Overview", key: "overview", icon: LayoutGrid },
      { title: "My work", key: "myWork", icon: ListChecks },
    ],
  },
  {
    label: "nav.project",
    pages: [
      { title: "Board", key: "board", icon: Columns3 },
      { title: "Planning", key: "planning", icon: CalendarDays },
      { title: "Backlog", key: "backlog", icon: Layers },
      { title: "List", key: "list", icon: List },
    ],
  },
  {
    label: "nav.configure",
    pages: [
      { title: "Customize", key: "customize", icon: Settings2 },
      { title: "Agents", key: "agents", icon: Bot },
    ],
  },
] as const;
function MemberForm({ project }: { project: { id: string; name: string } }) {
  const { t } = useTranslation();
  const [pending, setPending] = useState(false);
  const [error, warn] = useState("");
  const [added, confirmAdded] = useState(false);
  return (
    <form
      className="box"
      onSubmit={async (e) => {
        e.preventDefault();
        if (pending) return;
        setPending(true);
        confirmAdded(false);
        warn("");
        try {
          await api(
            `projects/${project.id}/members`,
            Object.fromEntries(new FormData(e.currentTarget)),
          );
          confirmAdded(true);
        } catch (err) {
          warn(errorMessage(err));
        } finally {
          setPending(false);
        }
      }}
    >
      <h3>{t("overview.addTeammateTitle")}</h3>
      <label>
        {t("overview.email")}
        <input
          disabled={pending}
          type="email"
          name="email"
          required
          onChange={() => confirmAdded(false)}
        />
      </label>
      <div className="row">
        <select
          disabled={pending}
          onChange={() => confirmAdded(false)}
          name="role"
          aria-label={t("overview.projectRole")}
        >
          <option value="Member">{roleLabel("Member", t)}</option>
          <option value="Viewer">{roleLabel("Viewer", t)}</option>
          <option value="Lead">{roleLabel("Lead", t)}</option>
        </select>
        <button disabled={pending} type="submit">
          {t("overview.addToProject")}
        </button>
      </div>
      {error && <p role="alert">{error}</p>}
      {added && t("overview.addedTo", { name: project.name })}
    </form>
  );
}
function InviteForm({
  project,
  owner,
}: {
  project: { id: string; name: string };
  owner: boolean;
}) {
  const { t } = useTranslation();
  const [grant, share] = useState<{
    link: string;
    role: string;
    project: string;
  }>();
  const [busy, wait] = useState(false);
  const [error, warn] = useState("");
  return (
    <form
      className="box"
      onSubmit={async (e) => {
        e.preventDefault();
        const role = String(new FormData(e.currentTarget).get("role"));
        wait(true);
        share(undefined);
        warn("");
        try {
          const result = authResponse.parse(
            await api("invites", { project: project.id, role }),
          );
          if (result.link)
            share({ link: result.link, role, project: project.name });
          else warn(t("errors.unexpectedResponse"));
        } catch (err) {
          warn(errorMessage(err));
        } finally {
          wait(false);
        }
      }}
    >
      <h3>
        <UserPlus />
        {t("overview.inviteTitle")}
      </h3>
      {t("overview.inviteHint")}
      <div className="row">
        <select
          aria-label={t("overview.accessRole")}
          name="role"
          disabled={busy}
          onChange={() => share(undefined)}
        >
          <option value="Member">{roleLabel("Member", t)}</option>
          <option value="Viewer">{roleLabel("Viewer", t)}</option>
          <option value="Lead">{roleLabel("Lead", t)}</option>
          {owner && <option value="Admin">{roleLabel("Admin", t)}</option>}
        </select>
        <button type="submit" disabled={busy}>
          {t("overview.createLink")}
        </button>
      </div>
      {error && <p role="alert">{error}</p>}
      {grant && (
        <label>
          <Check /> {t("overview.invitationReady")} {grant.project} ·{" "}
          {roleLabel(grant.role, t)}
          <input
            readOnly
            value={grant.link}
            onFocus={(e) => e.target.select()}
          />
        </label>
      )}
    </form>
  );
}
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
  const [session, set] = useState<Session>();
  const [error, warn] = useState("");

  const [dark, toggle] = useState(() => {
    const theme = storedTheme();
    return theme ? theme === "dark" : systemDark();
  });
  const [busy, wait] = useState(false);
  useEffect(() => {
    api("session")
      .then((v) => set(sessionSchema.parse(v)))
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
  const invite = new URLSearchParams(location.hash.slice(1)).get("invite");
  const mode = session?.setup ? "setup" : invite ? "join" : "login";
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
  const initials =
    user?.name
      .split(" ")
      .map((n) => n[0])
      .join("")
      .slice(0, 2)
      .toUpperCase() || "U";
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
        <section>
          <form
            className="box"
            onSubmit={(e) => {
              e.preventDefault();
              submit(`auth/${mode}`, {
                key: invite,
                ...Object.fromEntries(new FormData(e.currentTarget)),
              });
            }}
          >
            {logo}
            <h1>
              {mode === "setup"
                ? t("auth.setupTitle")
                : invite
                  ? t("auth.joinTitle")
                  : t("auth.loginTitle")}
            </h1>
            {mode === "setup" && (
              <>
                <label>
                  {t("auth.setupKey")}
                  <input
                    name="key"
                    type="password"
                    placeholder={t("auth.setupKeyPlaceholder")}
                    required
                  />
                </label>
                <div className="row">
                  <label>
                    {t("auth.organization")}
                    <input
                      name="org"
                      placeholder={t("auth.organizationPlaceholder")}
                      required
                    />
                  </label>
                  <label>
                    {t("auth.firstProject")}
                    <input
                      name="project"
                      placeholder={t("auth.firstProjectPlaceholder")}
                      required
                    />
                  </label>
                </div>
              </>
            )}
            {mode !== "login" && (
              <label>
                {t("auth.fullName")}
                <input name="name" required />
              </label>
            )}
            <label>
              {t("auth.email")}
              <input name="email" type="email" required />
            </label>
            <label>
              {t("auth.password")}
              <input
                name="password"
                type="password"
                minLength={12}
                placeholder={t("auth.passwordPlaceholder")}
                required
              />
            </label>
            {alert}
            <button type="submit" disabled={busy}>
              {mode === "setup"
                ? t("auth.createWorkspace")
                : invite
                  ? t("auth.acceptInvitation")
                  : t("auth.signIn")}
              <ArrowRight />
            </button>
          </form>
        </section>
      ) : !project ? (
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
              <span>{t("auth.project")}</span>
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
            <nav aria-label={t("auth.navigation")}>
              {pageGroups.map((group) => (
                <Fragment key={group.label}>
                  <span className="navLabel">{t(group.label)}</span>
                  {group.pages.map(({ title, key, icon: Icon }) =>
                    title === "Customize" && project.role !== "Lead" ? null : (
                      <button
                        type="button"
                        key={title}
                        aria-current={page === title}
                        onClick={() => {
                          if (page !== title && canDiscard(dirty)) {
                            markDirty(false);
                            navigate(title);
                          }
                        }}
                      >
                        <Icon />
                        {t(`nav.pages.${key}`)}
                      </button>
                    ),
                  )}
                </Fragment>
              ))}
            </nav>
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
              {session.org}　 /　 {pageLabel(page, t)}
            </header>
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
              <div className="content">
                <p>{t("overview.eyebrow")}</p>
                <h1>
                  {t("overview.welcome", { name: user.name.split(" ")[0] })}
                </h1>
                <div className="banner">
                  <Columns3 />
                  <h2>{project.name}</h2>
                  {t("overview.projectWorkspace", {
                    role: roleLabel(project.role, t),
                  })}
                </div>
                <div className="box">
                  <h3>
                    <LockKeyhole />
                    {t("overview.yourAccess")}
                  </h3>
                  {user.email} · {roleLabel(user.role, t)}
                </div>
                <Sessions />
                {user.role !== "Member" && (
                  <InviteForm
                    key={project.id}
                    project={project}
                    owner={user.role === "Owner"}
                  />
                )}
                {user.role !== "Member" && (
                  <MemberForm key={project.id} project={project} />
                )}
                {user.role !== "Member" && (
                  <form
                    className="box"
                    onSubmit={async (e) => {
                      e.preventDefault();
                      if (busy) return;
                      wait(true);
                      try {
                        sessionStorage.project = localStorage.project =
                          projectCreated.parse(
                            await api(
                              "projects",
                              Object.fromEntries(new FormData(e.currentTarget)),
                            ),
                          ).id;
                        location.reload();
                      } catch (err) {
                        warn(errorMessage(err));
                      } finally {
                        wait(false);
                      }
                    }}
                  >
                    <h3>{t("overview.newProject")}</h3>
                    <label>
                      {t("overview.projectName")}
                      <input name="name" required />
                    </label>
                    <label>
                      {t("overview.taskPrefix")}
                      <input
                        name="code"
                        placeholder="ENG"
                        pattern="[a-zA-Z][a-zA-Z0-9]{1,7}"
                        required
                      />
                    </label>
                    <button disabled={busy} type="submit">
                      {t("overview.createProject")}
                    </button>
                  </form>
                )}
                {alert}
              </div>
            )}
          </article>
        </div>
      )}
    </main>
  );
}
const root = document.getElementById("root");
if (!root) throw Error("Missing root element");
createRoot(root).render(<App />);
