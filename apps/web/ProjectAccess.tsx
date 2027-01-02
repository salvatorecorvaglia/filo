import { useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import {
  type AccessChange,
  type AccessList,
  acknowledged,
  projectAccessList,
  projectRole,
} from "../../packages/contracts/api.ts";
import { api, errorMessage } from "./api.ts";
import { useConfirm } from "./Dialog.tsx";
import { localeFor, roleLabel } from "./labels.ts";

export function ProjectAccess({
  project,
  onRevoke,
}: {
  project: string;
  onRevoke: () => void;
}) {
  const { t, i18n } = useTranslation();
  const { ask, dialog: confirmDialog } = useConfirm();
  const [data, setData] = useState<AccessList>();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const loaded = useRef(false);
  const path = `projects/${project}/access`;
  async function load(change?: AccessChange) {
    if (busy) return;
    setBusy(true);
    setError("");
    try {
      if (change) {
        acknowledged.parse(await api(path, change));
        if (change.action === "revoke") onRevoke();
        setData(undefined);
      }
      setData(projectAccessList.parse(await api(path)));
    } catch (e) {
      setError(errorMessage(e));
    } finally {
      setBusy(false);
    }
  }
  return (
    <>
      <details
        className="box"
        open
        ref={(node) => {
          if (node && !loaded.current) {
            loaded.current = true;
            void load();
          }
        }}
        onToggle={(e) => {
          if (e.currentTarget.open) void load();
        }}
      >
        <summary>{t("access.manage")}</summary>
        <button type="button" disabled={busy} onClick={() => void load()}>
          {t("access.refresh")}
        </button>
        {error && <p role="alert">{error}</p>}
        {data && (
          <>
            <h3>{t("access.members")}</h3>
            {!data.members.length && <p>{t("access.empty")}</p>}
            {data.members.map((m) => (
              <div className="line" key={m.id}>
                <span id={`access-m-${m.id}`}>
                  {m.name} · {m.email}
                </span>
                <select
                  aria-label={t("access.role", { name: m.email })}
                  disabled={busy}
                  value={m.role}
                  onChange={async (e) => {
                    const select = e.currentTarget;
                    const role = projectRole.parse(select.value);
                    if (
                      !(await ask({
                        message: t("access.change", {
                          name: m.email,
                          role: roleLabel(role, t),
                        }),
                        tone: "danger",
                      }))
                    ) {
                      select.value = m.role;
                      return;
                    }
                    void load({
                      action: "member",
                      previous: m.role,
                      id: m.id,
                      role,
                    });
                  }}
                >
                  {projectRole.options.map((role) => (
                    <option key={role} value={role}>
                      {roleLabel(role, t)}
                    </option>
                  ))}
                </select>
                <button
                  aria-describedby={`access-m-${m.id}`}
                  type="button"
                  disabled={busy}
                  onClick={async () => {
                    if (
                      !(await ask({
                        message: t("access.confirmRemove", { name: m.email }),
                        confirmLabel: t("access.remove"),
                        tone: "danger",
                      }))
                    )
                      return;
                    void load({
                      action: "member",
                      previous: m.role,
                      id: m.id,
                      role: null,
                    });
                  }}
                >
                  {t("access.remove")}
                </button>
              </div>
            ))}
            <h3>{t("access.invites")}</h3>
            {!data.invites.length && <p>{t("access.empty")}</p>}
            {data.invites.map((invite) => (
              <div className="line" key={invite.id}>
                <span id={`access-invite-${invite.id}`}>
                  {roleLabel(invite.role, t)} · {t("access.expires")}{" "}
                  {new Date(invite.expires).toLocaleString(
                    localeFor(i18n.resolvedLanguage ?? "it"),
                  )}
                </span>
                <button
                  aria-describedby={`access-invite-${invite.id}`}
                  disabled={busy}
                  type="button"
                  onClick={async () => {
                    if (
                      !(await ask({
                        message: t("access.confirmRevoke"),
                        confirmLabel: t("access.revoke"),
                        tone: "danger",
                      }))
                    )
                      return;
                    void load({ action: "revoke", id: invite.id });
                  }}
                >
                  {t("access.revoke")}
                </button>
              </div>
            ))}
          </>
        )}
      </details>
      {confirmDialog}
    </>
  );
}
