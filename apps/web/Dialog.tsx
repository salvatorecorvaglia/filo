import { AlertTriangle, X } from "lucide-react";
import {
  type ReactNode,
  useCallback,
  useEffect,
  useId,
  useLayoutEffect,
  useRef,
  useState,
} from "react";
import { useTranslation } from "react-i18next";
import { IconButton } from "./Controls.tsx";

export type ConfirmOptions = {
  message: string;
  title?: string;
  confirmLabel?: string;
  cancelLabel?: string;
  tone?: "default" | "danger";
};

function ConfirmDialog({
  options,
  settle,
}: {
  options: ConfirmOptions;
  settle: (result: boolean) => void;
}) {
  const { t } = useTranslation();
  const dialog = useRef<HTMLDialogElement>(null);
  const titleId = useId();
  const descriptionId = useId();
  const title = options.title ?? t("dialog.confirmTitle");
  useLayoutEffect(() => {
    const panel = dialog.current;
    if (!panel) return;
    const opener = document.activeElement;
    panel.showModal();
    panel.querySelector<HTMLElement>("[data-initial-focus]")?.focus();
    return () => {
      panel.close();
      queueMicrotask(() => {
        if (opener instanceof HTMLElement && opener.isConnected && !panel.open)
          opener.focus();
      });
    };
  }, []);
  return (
    <dialog
      ref={dialog}
      className="confirmDialog"
      role="alertdialog"
      aria-labelledby={titleId}
      aria-describedby={descriptionId}
      onCancel={(event) => {
        event.preventDefault();
        settle(false);
      }}
      onClick={(event) => {
        if (event.target === event.currentTarget) settle(false);
      }}
      onKeyDown={(event) => {
        if (event.key === "Escape") {
          event.preventDefault();
          settle(false);
        }
      }}
    >
      <div className="confirmHeader">
        <span
          className="confirmIcon"
          data-tone={options.tone ?? "default"}
          aria-hidden="true"
        >
          <AlertTriangle />
        </span>
        <div>
          <h2 id={titleId}>{title}</h2>
          <p id={descriptionId}>{options.message}</p>
        </div>
      </div>
      <div className="confirmActions">
        <button type="button" data-initial-focus onClick={() => settle(false)}>
          {options.cancelLabel ?? t("dialog.cancel")}
        </button>
        <button
          type="button"
          className={options.tone === "danger" ? "danger" : "primary"}
          onClick={() => settle(true)}
        >
          {options.confirmLabel ?? t("dialog.confirm")}
        </button>
      </div>
    </dialog>
  );
}

export function useConfirm() {
  const { t } = useTranslation();
  const [options, setOptions] = useState<ConfirmOptions>();
  const pending = useRef<((result: boolean) => void) | null>(null);
  const ask = useCallback((next: ConfirmOptions) => {
    if (pending.current) return Promise.resolve(false);
    return new Promise<boolean>((resolve) => {
      pending.current = resolve;
      setOptions(next);
    });
  }, []);
  const settle = useCallback((result: boolean) => {
    const resolve = pending.current;
    pending.current = null;
    setOptions(undefined);
    resolve?.(result);
  }, []);
  const confirmDiscard = useCallback(
    (dirty: boolean) =>
      !dirty ||
      ask({
        title: t("dialog.discardTitle"),
        message: t("dialog.discardUnsaved"),
        confirmLabel: t("dialog.discardAction"),
        cancelLabel: t("dialog.cancel"),
        tone: "danger",
      }),
    [ask, t],
  );
  const dialog = options ? (
    <ConfirmDialog options={options} settle={settle} />
  ) : null;
  return { ask, confirmDiscard, dialog };
}
export function useUnsavedChanges(dirty: boolean) {
  useEffect(() => {
    if (!dirty) return;
    function protect(event: BeforeUnloadEvent) {
      event.preventDefault();
      event.returnValue = true;
    }
    window.addEventListener("beforeunload", protect);
    return () => window.removeEventListener("beforeunload", protect);
  }, [dirty]);
}
export function Dialog({
  label,
  title,
  busy,
  dirty = false,
  onDismiss,
  children,
}: {
  label: string;
  title: ReactNode;
  busy: boolean;
  dirty?: boolean;
  onDismiss: () => void;
  children: ReactNode;
}) {
  const { t } = useTranslation();
  const { confirmDiscard, dialog: confirmDialog } = useConfirm();
  const dialog = useRef<HTMLDialogElement>(null);
  useUnsavedChanges(dirty);
  useLayoutEffect(() => {
    const panel = dialog.current;
    if (!panel) return;
    const opener = document.activeElement;
    panel.showModal();
    panel.querySelector<HTMLElement>("[data-initial-focus]:enabled")?.focus();
    return () => {
      panel.close();
      queueMicrotask(() => {
        if (opener instanceof HTMLElement && opener.isConnected && !panel.open)
          opener.focus();
      });
    };
  }, []);
  async function close() {
    if (busy || !(await confirmDiscard(dirty))) return;
    onDismiss();
  }
  return (
    <>
      <dialog
        ref={dialog}
        aria-label={label}
        onCancel={(e) => {
          e.preventDefault();
          void close();
        }}
      >
        <div className="toolbar">
          {title}
          <IconButton
            label={t("dialog.close")}
            aria-disabled={busy}
            onClick={() => void close()}
          >
            <X />
          </IconButton>
        </div>
        {children}
      </dialog>
      {confirmDialog}
    </>
  );
}
