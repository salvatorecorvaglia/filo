import { X } from "lucide-react";
import { type ReactNode, useEffect, useLayoutEffect, useRef } from "react";
import { useTranslation } from "react-i18next";
import { IconButton } from "./Controls.tsx";
import i18n from "./i18n.ts";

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
export function canDiscard(dirty: boolean) {
  return !dirty || window.confirm(i18n.t("dialog.discardUnsaved"));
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
  function close() {
    if (!busy && canDiscard(dirty)) onDismiss();
  }
  return (
    <dialog
      ref={dialog}
      aria-label={label}
      onCancel={(e) => {
        e.preventDefault();
        close();
      }}
    >
      <div className="toolbar">
        {title}
        <IconButton
          label={t("dialog.close")}
          aria-disabled={busy}
          onClick={close}
        >
          <X />
        </IconButton>
      </div>
      {children}
    </dialog>
  );
}
