import { Check, Columns3, LockKeyhole, UserPlus } from "lucide-react";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import {
  authResponse,
  projectCreated,
  type Session,
} from "../../packages/contracts/api.ts";
import { api, errorMessage } from "./api.ts";
import { roleLabel } from "./labels.ts";
import { ProjectDashboard } from "./ProjectDashboard.tsx";
import { Sessions } from "./Sessions.tsx";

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
export function Overview({
  page,
  openPage,
  user,
  project,
  busy,
  wait,
  warn,
  alert,
}: {
  page: string;
  openPage: (page: string) => void;
  user: NonNullable<Session["user"]>;
  project: NonNullable<Session["projects"]>[number];
  busy: boolean;
  wait: (value: boolean) => void;
  warn: (error: string) => void;
  alert: React.ReactNode;
}) {
  const { t } = useTranslation();
  return (
    <div className="content">
      <p>{t("overview.eyebrow")}</p>
      {page === "Overview" && (
        <>
          <h1>{t("overview.welcome", { name: user.name.split(" ")[0] })}</h1>
          <div className="banner">
            <Columns3 />
            <h2>{project.name}</h2>
            {t("overview.projectWorkspace", {
              role: roleLabel(project.role, t),
            })}
          </div>
          <ProjectDashboard
            key={project.id}
            project={project.id}
            user={user.id}
            openPage={openPage}
          />
        </>
      )}
      {page === "Account" && (
        <>
          <h1>{t("overview.account")}</h1>
          <div className="box">
            <h3>
              <LockKeyhole />
              {t("overview.yourAccess")}
            </h3>
            {user.email} · {roleLabel(user.role, t)}
          </div>
          <Sessions />
        </>
      )}
      {page === "Manage" && user.role !== "Member" && (
        <>
          <h1>
            {t("overview.manage")} · {project.name}
          </h1>

          <InviteForm
            key={project.id}
            project={project}
            owner={user.role === "Owner"}
          />

          <MemberForm key={project.id} project={project} />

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
        </>
      )}
      {alert}
    </div>
  );
}
