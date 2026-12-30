import { X } from "lucide-react";
import { type ReactNode, useEffect, useLayoutEffect, useRef } from "react";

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
  return !dirty || window.confirm("Discard unsaved changes?");
}
export function Dialog({
  label,
  title,
  busy,
  dirty = false,
  onDismiss,
  children,
  header = "toolbar",
}: {
  label: string;
  title: ReactNode;
  busy: boolean;
  dirty?: boolean;
  onDismiss: () => void;
  children: ReactNode;
  header?: string;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  useUnsavedChanges(dirty);
  useLayoutEffect(() => {
    const panel = dialog.current;
    if (!panel) return;
    const opener = document.activeElement;
    panel.showModal();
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
      <div className={header}>
        {title}
        <button
          type="button"
          aria-label="Close"
          aria-disabled={busy}
          onClick={close}
        >
          <X />
        </button>
      </div>
      {children}
    </dialog>
  );
}
