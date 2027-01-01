import { useEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import type { SessionCommand } from "../../packages/contracts/api.ts";
import {
  type SessionInfo,
  sessionChanged,
  sessions as sessionList,
} from "../../packages/contracts/api.ts";
import { api, errorMessage, notifySessionChange } from "./api.ts";
import { localeFor } from "./labels.ts";

export function Sessions() {
  const { t, i18n } = useTranslation();
  const [sessions, setSessions] = useState<SessionInfo[]>([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const format = (date: string) =>
    new Date(date).toLocaleString(localeFor(i18n.resolvedLanguage ?? "it"));
  const reading = useRef<AbortController | null>(null);
  const writing = useRef(false);
  useEffect(() => () => reading.current?.abort(), []);
  async function load(command?: SessionCommand) {
    if (writing.current) return;
    writing.current = !!command;
    reading.current?.abort();
    const read = new AbortController();
    reading.current = read;
    setBusy(true);
    setError("");
    try {
      if (
        command &&
        sessionChanged.parse(await api("sessions", command)).logout
      ) {
        notifySessionChange();
        location.reload();
        return;
      }
      if (read.signal.aborted) return;
      if (command) setSessions([]);
      const list = sessionList.parse(
        await api("sessions", undefined, read.signal),
      );
      if (!read.signal.aborted) setSessions(list);
    } catch (e) {
      if (!read.signal.aborted) setError(errorMessage(e));
    } finally {
      if (reading.current === read) {
        writing.current = false;
        setBusy(false);
      }
    }
  }
  return (
    <details
      className="box"
      onToggle={(e) => {
        if (e.currentTarget.open) void load();
      }}
    >
      <summary>{t("sessions.summary")}</summary>
      {sessions.map((s, index) => (
        <div className="line" key={s.id}>
          <span id={`session-info-${index}`}>
            {s.current ? t("sessions.thisSession") : t("sessions.otherSession")}{" "}
            {s.device && <>· {s.device} </>}
            <br />
            {s.signedInAt && (
              <>{t("sessions.signedIn", { date: format(s.signedInAt) })} · </>
            )}
            {t("sessions.expires", { date: format(s.expires) })}
          </span>
          <button
            aria-describedby={`session-info-${index}`}
            type="button"
            disabled={busy}
            onClick={() => void load({ action: "revoke", id: s.id })}
          >
            {t("sessions.signOut")}
          </button>
        </div>
      ))}
      <button
        type="button"
        disabled={busy}
        onClick={() => void load({ action: "revokeAll" })}
      >
        {t("sessions.signOutEverywhere")}
      </button>
      <form
        onSubmit={(e) => {
          e.preventDefault();
          const values = new FormData(e.currentTarget);
          void load({
            action: "password",
            current: String(values.get("current")),
            password: String(values.get("password")),
          });
        }}
      >
        <label>
          {t("sessions.currentPassword")}
          <input
            type="password"
            autoComplete="current-password"
            name="current"
            required
            minLength={12}
            maxLength={256}
          />
        </label>
        <label>
          {t("sessions.newPassword")}
          <input
            type="password"
            autoComplete="new-password"
            name="password"
            required
            minLength={12}
            maxLength={256}
          />
        </label>
        <button type="submit" disabled={busy}>
          {t("sessions.changePassword")}
        </button>
      </form>
      {error && <p role="alert">{error}</p>}
    </details>
  );
}
