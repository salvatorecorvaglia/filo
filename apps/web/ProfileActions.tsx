import { ChevronUp, LogOut, UserRound } from "lucide-react";
import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import type { Session } from "../../packages/contracts/api.ts";
import { avatarInitials } from "./labels.ts";

export function ProfileActions({
  user,
  busy,
  account,
  logout,
}: {
  user: NonNullable<Session["user"]>;
  busy: boolean;
  account: () => void;
  logout: () => void;
}) {
  const { t } = useTranslation();
  const initials = avatarInitials(user.name) || "U";
  const [profile, menu] = useState(false);
  const trigger = useRef<HTMLButtonElement>(null);
  const options = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    if (profile) options.current?.querySelector("button")?.focus();
  }, [profile]);
  useEffect(() => {
    if (!profile) return;
    function dismiss(event: Event) {
      const target = event.target;
      if (
        target instanceof Node &&
        !trigger.current?.contains(target) &&
        !options.current?.contains(target)
      )
        menu(false);
    }
    function handleEscape(event: KeyboardEvent) {
      if (event.key === "Escape") {
        menu(false);
        trigger.current?.focus();
      }
    }
    document.addEventListener("pointerdown", dismiss);
    document.addEventListener("focusin", dismiss);
    document.addEventListener("keydown", handleEscape);
    return () => {
      document.removeEventListener("pointerdown", dismiss);
      document.removeEventListener("focusin", dismiss);
      document.removeEventListener("keydown", handleEscape);
    };
  }, [profile]);
  return (
    <>
      {profile && (
        <div ref={options} id="profile-options" className="profile-options">
          <button
            type="button"
            onClick={() => {
              menu(false);
              trigger.current?.focus();
              account();
            }}
          >
            <UserRound />
            {t("ui.account")}
          </button>
          <button
            type="button"
            onClick={() => {
              menu(false);
              trigger.current?.focus();
              logout();
            }}
            disabled={busy}
          >
            <LogOut />
            {t("auth.signOut")}
          </button>
        </div>
      )}
      <button
        ref={trigger}
        aria-controls={profile ? "profile-options" : undefined}
        className="userChip"
        type="button"
        aria-expanded={profile}
        onClick={() => menu(!profile)}
      >
        <span className="avatar">{initials}</span>
        <span className="profile-text">
          <b>{user.name}</b>
          <small>{user.email}</small>
        </span>
        <span className="sr-only">{t("ui.profile")}</span>
        <ChevronUp />
      </button>
    </>
  );
}
