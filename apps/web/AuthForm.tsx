import { ArrowRight, Eye, EyeOff } from "lucide-react";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { logo } from "./Brand.tsx";
import { IconButton } from "./Controls.tsx";
export function AuthForm({
  busy,
  submit,
  alert,
  setup,
}: {
  busy: boolean;
  submit: (action: string, data: object) => Promise<void>;
  alert: React.ReactNode;
  setup: boolean;
}) {
  const { t } = useTranslation();
  const [visible, reveal] = useState(false);
  const invite = new URLSearchParams(location.hash.slice(1)).get("invite");
  const mode = setup ? "setup" : invite ? "join" : "login";
  return (
    <section>
      <form
        className="box"
        onSubmit={(e) => {
          e.preventDefault();
          submit(`auth/${mode}`, {
            key: invite,
            ...Object.fromEntries(new FormData(e.currentTarget)),
          });
        }}
      >
        {logo}
        <h1>
          {mode === "setup"
            ? t("auth.setupTitle")
            : invite
              ? t("auth.joinTitle")
              : t("auth.loginTitle")}
        </h1>
        {mode === "setup" && (
          <>
            <label>
              {t("auth.setupKey")}
              <input
                name="key"
                type="password"
                placeholder={t("auth.setupKeyPlaceholder")}
                required
              />
            </label>
            <div className="row">
              <label>
                {t("auth.organization")}
                <input
                  name="org"
                  placeholder={t("auth.organizationPlaceholder")}
                  required
                />
              </label>
              <label>
                {t("auth.firstProject")}
                <input
                  name="project"
                  placeholder={t("auth.firstProjectPlaceholder")}
                  required
                />
              </label>
            </div>
          </>
        )}
        {mode !== "login" && (
          <label>
            {t("auth.fullName")}
            <input name="name" required />
          </label>
        )}
        <label>
          {t("auth.email")}
          <input name="email" autoComplete="username" type="email" required />
        </label>
        <label htmlFor="password">{t("auth.password")}</label>
        <div className="password-field">
          <input
            id="password"
            name="password"
            type={visible ? "text" : "password"}
            autoComplete={
              mode === "login" ? "current-password" : "new-password"
            }
            minLength={mode === "login" ? undefined : 12}
            placeholder={t(
              mode === "login" ? "ui.password" : "auth.passwordPlaceholder",
            )}
            required
          />
          <IconButton
            label={t(visible ? "ui.hide" : "ui.show")}
            onClick={() => reveal(!visible)}
          >
            {visible ? <EyeOff /> : <Eye />}
          </IconButton>
        </div>
        {mode === "login" && (
          <details className="login-help">
            <summary>{t("ui.help")}</summary>
            <p>{t("ui.recovery")}</p>
          </details>
        )}
        {alert}
        <button type="submit" disabled={busy}>
          {mode === "setup"
            ? t("auth.createWorkspace")
            : invite
              ? t("auth.acceptInvitation")
              : t("auth.signIn")}
          <ArrowRight />
        </button>
      </form>
    </section>
  );
}
