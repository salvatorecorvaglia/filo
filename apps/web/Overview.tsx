import { Check, Columns3, LockKeyhole, UserPlus } from "lucide-react";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import {
  acknowledged,
  invitationCreated,
  projectCreated,
  projectRole,
  type Session,
} from "../../packages/contracts/api.ts";
import { api, errorMessage } from "./api.ts";
import { useConfirm } from "./Dialog.tsx";
import { roleLabel } from "./labels.ts";
import { ProjectAccess } from "./ProjectAccess.tsx";
import { ProjectDashboard } from "./ProjectDashboard.tsx";
import { Sessions } from "./Sessions.tsx";
import { rememberProject } from "./storage.ts";

function MemberForm({
  project,
  changed,
}: {
  changed: () => void;
  project: { id: string; name: string };
}) {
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
          acknowledged.parse(
            await api(
              `projects/${project.id}/members`,
              Object.fromEntries(new FormData(e.currentTarget)),
            ),
          );
          confirmAdded(true);
          changed();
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
          defaultValue="Member"
          onChange={() => confirmAdded(false)}
          name="role"
          aria-label={t("overview.projectRole")}
        >
          {projectRole.options.map((role) => (
            <option key={role} value={role}>
              {roleLabel(role, t)}
            </option>
          ))}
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
  changed,
}: {
  project: { id: string; name: string };
  owner: boolean;
  changed: () => void;
}) {
  const { t } = useTranslation();
  const { ask, dialog: confirmDialog } = useConfirm();
  const [admin, setAdmin] = useState(false);
  const [grant, share] = useState<{
    link: string;
    role: string;
    project: string;
  }>();
  const [busy, wait] = useState(false);
  const [error, warn] = useState("");
  return (
    <>
      <form
        className="box"
        onSubmit={async (e) => {
          e.preventDefault();
          const role = String(new FormData(e.currentTarget).get("role"));
          if (
            role === "Admin" &&
            !(await ask({
              message: t("access.admin"),
              confirmLabel: t("overview.createLink"),
              tone: "danger",
            }))
          )
            return;
          wait(true);
          share(undefined);
          warn("");
          try {
            const result = invitationCreated.parse(
              await api("invites", { project: project.id, role }),
            );
            share({ link: result.link, role, project: project.name });
            changed();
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
            defaultValue="Member"
            onChange={(e) => {
              setAdmin(e.target.value === "Admin");
              share(undefined);
              warn("");
            }}
          >
            {projectRole.options.map((role) => (
              <option key={role} value={role}>
                {roleLabel(role, t)}
              </option>
            ))}
            {owner && <option value="Admin">{roleLabel("Admin", t)}</option>}
          </select>
          <button type="submit" disabled={busy}>
            {t("overview.createLink")}
          </button>
        </div>
        {error && <p role="alert">{error}</p>}
        {admin && (
          <p role="status" className="result-notice">
            {t("common.adminScope")}
          </p>
        )}
        {grant && (
          <>
            <label>
              <Check /> {t("overview.invitationReady")} {grant.project} ·{" "}
              {roleLabel(grant.role, t)}
              <input
                readOnly
                value={grant.link}
                onFocus={(e) => e.target.select()}
              />
            </label>
            <CopyInvitation key={grant.link} link={grant.link} />
          </>
        )}
      </form>
      {confirmDialog}
    </>
  );
}
function CopyInvitation({ link }: { link: string }) {
  const { t } = useTranslation();
  const [result, setResult] = useState<"copied" | "manual">();
  return (
    <div className="row">
      <button
        type="button"
        onClick={async (e) => {
          const input = e.currentTarget.form?.querySelector("input[readonly]");
          try {
            await navigator.clipboard.writeText(link);
            setResult("copied");
          } catch {
            if (input instanceof HTMLInputElement && input.isConnected) {
              input.focus();
              input.select();
            }
            setResult("manual");
          }
        }}
      >
        {t("common.copy")}
      </button>
      <span role="status">{result && t(`common.${result}`)}</span>
    </div>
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
}: {
  page: string;
  openPage: (page: string) => void;
  user: NonNullable<Session["user"]>;
  project: NonNullable<Session["projects"]>[number];
  busy: boolean;
  wait: (value: boolean) => void;
  warn: (error: string) => void;
}) {
  const { t } = useTranslation();
  const [revision, refresh] = useState(0);
  const [revoked, clear] = useState(0);
  const changed = () => refresh((n) => n + 1);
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
            role={project.role}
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
      {page === "Manage" &&
        (user.role !== "Member" || project.role === "Manager") && (
          <>
            <h1>
              {t("overview.manage")} · {project.name}
            </h1>

            <InviteForm
              changed={changed}
              key={project.id + revoked}
              project={project}
              owner={user.role === "Owner"}
            />

            <MemberForm changed={changed} key={project.id} project={project} />
            <ProjectAccess
              key={project.id + revision}
              project={project.id}
              onRevoke={() => clear((n) => n + 1)}
            />

            {user.role !== "Member" && (
              <form
                className="box"
                onSubmit={async (e) => {
                  e.preventDefault();
                  if (busy) return;
                  wait(true);
                  try {
                    rememberProject(
                      projectCreated.parse(
                        await api(
                          "projects",
                          Object.fromEntries(new FormData(e.currentTarget)),
                        ),
                      ).id,
                    );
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
                    placeholder="FILO"
                    pattern="[a-zA-Z][a-zA-Z0-9]{1,7}"
                    required
                  />
                </label>
                <button disabled={busy} type="submit">
                  {t("overview.createProject")}
                </button>
              </form>
            )}
          </>
        )}
    </div>
  );
}
