import { useState } from "react";
import { useTranslation } from "react-i18next";
import { type Agent, profile } from "../../packages/contracts/agents.ts";
import { Dialog } from "./Dialog.tsx";
import { modeLabel, triggerLabel } from "./labels.ts";
import type { useAgentActions } from "./useAgentActions.tsx";
export function AgentEditor({
  draft,
  onClose,
  act,
  busy,
  feedback,
}: { draft: Partial<Agent>; onClose: () => void } & ReturnType<
  typeof useAgentActions
>) {
  const { t } = useTranslation();
  const [dirty, markDirty] = useState(false);
  return (
    <Dialog
      label={t("agents.detailsLabel")}
      title={
        <h2>{draft.id ? t("agents.editAgent") : t("agents.createAgent")}</h2>
      }
      busy={busy}
      dirty={dirty}
      onDismiss={onClose}
    >
      <form
        onChange={() => markDirty(true)}
        onSubmit={async (e) => {
          e.preventDefault();
          const values = Object.fromEntries(new FormData(e.currentTarget));
          if (
            await act(
              {
                action: "save",
                profile: {
                  name: String(values.name),
                  specialty: String(values.specialty),
                  instructions: String(values.instructions),
                  trigger_mode: profile.shape.trigger_mode.parse(
                    values.trigger_mode,
                  ),
                  id: draft.id,
                  revision: draft.id ? draft.revision : undefined,
                  mode: profile.shape.mode.parse(
                    draft.id ? draft.mode : values.mode,
                  ),
                  enabled: !!values.enabled,
                },
              },
              t("agents.agentSaved"),
            )
          )
            onClose();
        }}
      >
        <label>
          {t("agents.name")}
          <input
            name="name"
            required
            maxLength={48}
            defaultValue={draft.name}
          />
        </label>
        <label>
          {t("agents.role")}
          <input name="specialty" required defaultValue={draft.specialty} />
        </label>
        <label>
          {t("agents.capability")}
          <select name="mode" defaultValue={draft.mode} disabled={!!draft.id}>
            {["BDD", "Refinement", "Planning", "External"].map((v) => (
              <option key={v} value={v}>
                {modeLabel(v, t)}
              </option>
            ))}
          </select>
        </label>
        <label>
          {t("agents.instructions")}
          <textarea
            name="instructions"
            required
            rows={6}
            defaultValue={draft.instructions}
          />
        </label>
        <label>
          {t("agents.taskTrigger")}
          <select name="trigger_mode" defaultValue={draft.trigger_mode}>
            {["Manual", "Assignment", "Ready queue"].map((v) => (
              <option key={v} value={v}>
                {triggerLabel(v, t)}
              </option>
            ))}
          </select>
        </label>
        <small>{t("agents.triggerHint")}</small>
        <label>
          <input
            name="enabled"
            type="checkbox"
            defaultChecked={draft.enabled ?? true}
          />{" "}
          {t("agents.enabled")}
        </label>
        {feedback}
        <button type="submit" disabled={busy}>
          {t("agents.saveAgent")}
        </button>
      </form>
    </Dialog>
  );
}
