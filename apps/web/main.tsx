import {
  ArrowRight,
  Blocks,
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
import {
  authResponse,
  projectCreated,
  type Session,
  session as sessionSchema,
} from "../../packages/contracts/api.ts";
import { api, errorMessage } from "./api.ts";
import { Board } from "./Board.tsx";
import { canDiscard } from "./Dialog.tsx";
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
    label: "Workspace",
    pages: [
      ["Overview", LayoutGrid],
      ["My work", ListChecks],
    ],
  },
  {
    label: "Project",
    pages: [
      ["Board", Columns3],
      ["Planning", CalendarDays],
      ["Backlog", Layers],
      ["List", List],
    ],
  },
  {
    label: "Configure",
    pages: [
      ["Customize", Settings2],
      ["Agents", Bot],
      ["Extensions", Blocks],
    ],
  },
] as const;
function App() {
  const [session, set] = useState<Session>();
  const [error, warn] = useState("");
  const [added, confirmAdded] = useState(false);
  const [link, share] = useState("");
  const [dark, toggle] = useState(localStorage.theme === "dark");
  const [busy, wait] = useState(false);
  useEffect(() => {
    api("session")
      .then((v) => set(sessionSchema.parse(v)))
      .catch((e) => warn(errorMessage(e)));
  }, []);
  const theme = (
    <button
      type="button"
      className="theme"
      aria-label="Toggle theme"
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
    wait(true);
    warn("");
    share("");
    try {
      const result = authResponse.parse(await api(action, data));
      if (result.link) share(result.link);
      else {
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
      {(!user || !project) && <div className="auth-theme">{theme}</div>}
      {!session ? (
        <section>{alert || "Opening Filo…"}</section>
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
                ? "Create your workspace"
                : invite
                  ? "Join your team"
                  : "Welcome back"}
            </h1>
            {mode === "setup" && (
              <>
                <label>
                  Setup key
                  <input
                    name="key"
                    type="password"
                    placeholder="SETUP_KEY from your .env file"
                    required
                  />
                </label>
                <div className="row">
                  <label>
                    Organization
                    <input name="org" placeholder="Acme" required />
                  </label>
                  <label>
                    First project
                    <input name="project" placeholder="Engineering" required />
                  </label>
                </div>
              </>
            )}
            {mode !== "login" && (
              <label>
                Full name
                <input name="name" required />
              </label>
            )}
            <label>
              Email
              <input name="email" type="email" required />
            </label>
            <label>
              Password
              <input
                name="password"
                type="password"
                minLength={12}
                placeholder="12 characters minimum"
                required
              />
            </label>
            {alert}
            <button type="submit" disabled={busy}>
              {mode === "setup"
                ? "Create workspace"
                : invite
                  ? "Accept invitation"
                  : "Sign in"}
              <ArrowRight />
            </button>
          </form>
        </section>
      ) : !project ? (
        <section>{alert || "No projects yet."}</section>
      ) : (
        <div className="shell">
          <a className="skip" href="#workspace">
            Skip to workspace
          </a>
          <aside>
            <div className="brandRow">{logo}</div>
            <div className="workspace">
              <span className="workspaceIcon" aria-hidden="true">
                {session.org.slice(0, 1).toUpperCase()}
              </span>
              <div>
                <b>{session.org}</b>
                <small>Workspace</small>
              </div>
            </div>
            <label className="projectPicker">
              <span>Project</span>
              <select
                aria-label="Current project"
                disabled={busy}
                value={project.id}
                onChange={(e) => {
                  if (!canDiscard(dirty)) return;
                  markDirty(false);
                  warn("");
                  share("");
                  confirmAdded(false);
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
            <nav aria-label="Workspace navigation">
              {pageGroups.map((group) => (
                <Fragment key={group.label}>
                  <span className="navLabel">{group.label}</span>
                  {group.pages.map(([title, Icon]) =>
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
                        {title}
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
                {theme}
                <button
                  type="button"
                  className="logout"
                  onClick={() => {
                    if (canDiscard(dirty)) {
                      void submit("auth/logout");
                    }
                  }}
                >
                  <LogOut />
                  Sign out
                </button>
              </div>
            </div>
          </aside>
          <article tabIndex={-1} id="workspace">
            <header>
              {session.org}　 /　 {page}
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
                <p>WORKSPACE</p>
                <h1>Welcome, {user.name.split(" ")[0]}</h1>
                <div className="banner">
                  <Columns3 />
                  <h2>{project.name}</h2>
                  {project.role} · Project workspace
                </div>
                <div className="box">
                  <h3>
                    <LockKeyhole />
                    Your access
                  </h3>
                  {user.email} · {user.role}
                </div>
                <Sessions />
                {user.role !== "Member" && (
                  <form
                    className="box"
                    onSubmit={(e) => {
                      e.preventDefault();
                      submit("invites", {
                        project: project.id,
                        ...Object.fromEntries(new FormData(e.currentTarget)),
                      });
                    }}
                  >
                    <h3>
                      <UserPlus />
                      Invite a teammate
                    </h3>
                    Create a single-use link for a new account. It expires in 48
                    hours.
                    <div className="row">
                      <select
                        aria-label="Access role"
                        name="role"
                        onChange={() => share("")}
                      >
                        <option>Member</option>
                        <option>Viewer</option>
                        <option>Lead</option>
                        {user.role === "Owner" && <option>Admin</option>}
                      </select>
                      <button type="submit" disabled={busy}>
                        Create link
                      </button>
                    </div>
                    {link && (
                      <label>
                        <Check /> Invitation ready
                        <input
                          readOnly
                          value={link}
                          onFocus={(e) => e.target.select()}
                        />
                      </label>
                    )}
                  </form>
                )}
                {user.role !== "Member" && (
                  <form
                    className="box"
                    onSubmit={async (e) => {
                      e.preventDefault();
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
                      }
                    }}
                  >
                    <h3>Add an existing teammate</h3>
                    <label>
                      Email
                      <input
                        type="email"
                        name="email"
                        required
                        onChange={() => confirmAdded(false)}
                      />
                    </label>
                    <div className="row">
                      <select name="role" aria-label="Project role">
                        <option>Member</option>
                        <option>Viewer</option>
                        <option>Lead</option>
                      </select>
                      <button type="submit">Add to project</button>
                    </div>
                    {added && `Added to ${project.name}`}
                  </form>
                )}
                {user.role !== "Member" && (
                  <form
                    className="box"
                    onSubmit={async (e) => {
                      e.preventDefault();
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
                      }
                    }}
                  >
                    <h3>New project</h3>
                    <label>
                      Project name
                      <input name="name" required />
                    </label>
                    <label>
                      Task prefix
                      <input
                        name="code"
                        placeholder="ENG"
                        pattern="[a-zA-Z][a-zA-Z0-9]{1,7}"
                        required
                      />
                    </label>
                    <button type="submit">Create project</button>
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
