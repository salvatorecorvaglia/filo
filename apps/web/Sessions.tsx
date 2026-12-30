import { useState } from "react";
import {
  type SessionInfo,
  sessionChanged,
  sessions as sessionList,
} from "../../packages/contracts/api.ts";
import { api, errorMessage } from "./api.ts";

export function Sessions() {
  const [sessions, setSessions] = useState<SessionInfo[]>([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  async function load(command?: object) {
    setBusy(true);
    setError("");
    try {
      if (
        command &&
        sessionChanged.parse(await api("sessions", command)).logout
      ) {
        location.reload();
        return;
      }
      setSessions(sessionList.parse(await api("sessions")));
    } catch (e) {
      setError(errorMessage(e));
    } finally {
      setBusy(false);
    }
  }
  return (
    <details
      className="box"
      onToggle={(e) => {
        if (e.currentTarget.open) void load();
      }}
    >
      <summary>Sessions and password</summary>
      {sessions.map((s) => (
        <div className="line" key={s.id}>
          <span>
            {s.current ? "This session" : "Other session"} · expires{" "}
            {new Date(s.expires).toLocaleString()}
          </span>
          <button
            type="button"
            disabled={busy}
            onClick={() => void load({ action: "revoke", id: s.id })}
          >
            Sign out
          </button>
        </div>
      ))}
      <button
        type="button"
        disabled={busy}
        onClick={() => void load({ action: "revokeAll" })}
      >
        Sign out everywhere
      </button>
      <form
        onSubmit={(e) => {
          e.preventDefault();
          void load({
            action: "password",
            ...Object.fromEntries(new FormData(e.currentTarget)),
          });
        }}
      >
        <label>
          Current password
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
          New password (12 characters minimum)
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
          Change password and sign out everywhere
        </button>
      </form>
      {error && <p role="alert">{error}</p>}
    </details>
  );
}
