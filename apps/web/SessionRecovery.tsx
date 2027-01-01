import { useLayoutEffect, useRef, useState, useSyncExternalStore } from "react";
import { useTranslation } from "react-i18next";
import type { Session } from "../../packages/contracts/api.ts";
import {
  errorMessage,
  observeSession,
  recoverSession,
  sessionBlocked,
} from "./api.ts";

export function SessionRecovery({
  previous,
}: {
  previous: Session | undefined;
}) {
  const blocked = useSyncExternalStore(observeSession, sessionBlocked);
  return blocked ? <Recovery previous={previous} /> : null;
}

function Recovery({ previous }: { previous: Session | undefined }) {
  const { t } = useTranslation();
  const dialog = useRef<HTMLDialogElement>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  useLayoutEffect(() => {
    const panel = dialog.current;
    panel?.showModal();
    return () => panel?.close();
  }, []);
  async function retry() {
    setBusy(true);
    setError("");
    try {
      await recoverSession(previous);
    } catch (e) {
      setError(errorMessage(e));
    } finally {
      setBusy(false);
    }
  }
  return (
    <dialog
      ref={dialog}
      className="session-recovery"
      aria-labelledby="session-message"
      onCancel={(event) => event.preventDefault()}
    >
      <h2 id="session-message">{t("errors.server.signInAgain")}</h2>
      {error && <p role="alert">{error}</p>}
      <button type="button" disabled={busy} onClick={retry}>
        {t("board.retryRefresh")}
      </button>
    </dialog>
  );
}
