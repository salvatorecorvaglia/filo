import {
  type ReactNode,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import { useTranslation } from "react-i18next";
import { allowed } from "../../packages/contracts/config.ts";
import type { Snapshot, TaskCommand } from "../../packages/contracts/tasks.ts";
import { priorities, type Task } from "../../packages/contracts/tasks.ts";
import { Dialog, useConfirm } from "./Dialog.tsx";
import { ExtraFields } from "./ExtraFields.tsx";
import { LabelInput } from "./LabelInput.tsx";
import { priorityLabel, stageLabel } from "./labels.ts";
import { availableLabels } from "./tasks/labels.ts";
import { TaskActivity } from "./tasks/TaskActivity.tsx";
import { taskFormCommand } from "./tasks/taskForm.ts";
import type { HistoryPage } from "./useProjectSnapshot.ts";
export function TaskDrawer({
  draft,
  quick,
  data,
  viewer,
  canComment,
  taskIndex,
  history,
  change,
  pending,
  send,
  alert,
  syncAlert,
  edit,
  warn,
  loadedTask,
  syncError,
  busy,
}: {
  draft: Task;
  quick: boolean;
  data: Snapshot;
  viewer: boolean;
  canComment: boolean;
  taskIndex: Map<number, Task>;
  history: HistoryPage;
  change: (page: HistoryPage) => void;
  pending: boolean;
  send: (payload: TaskCommand) => Promise<boolean>;
  alert: ReactNode;
  syncAlert: ReactNode;
  edit: (t?: Task) => void;
  warn: (message: string) => void;
  loadedTask: number;
  syncError: string;
  busy: boolean;
}) {
  const { t } = useTranslation();
  const { ask, confirmDiscard, dialog: confirmDialog } = useConfirm();
  const [base, setBase] = useState(data);
  const stale = !!draft.num && base.revision !== data.revision;
  const editor = stale ? base : data;
  const config = editor.settings;
  const options = useMemo(() => availableLabels(data.tasks), [data.tasks]);
  const touched = useRef(new Set<string>());
  const [dirty, markDirty] = useState(false);
  const titleInput = useRef<HTMLInputElement>(null);
  const [collapsed, shrink] = useState(quick);
  const compact =
    collapsed && !config.fields.some((f) => !f.archived && f.required);
  useLayoutEffect(() => {
    if (collapsed && !compact) {
      shrink(false);
      if (dirty)
        titleInput.current?.form
          ?.querySelector<HTMLElement>("[required]:invalid")
          ?.focus();
    }
  }, [compact, collapsed, dirty]);
  const [created, added] = useState(0);

  useLayoutEffect(() => {
    if (created) titleInput.current?.focus();
  }, [created]);

  const [comment, setComment] = useState("");
  const latest = taskIndex.get(draft.num);
  const description =
    draft.description ??
    (latest?.version === draft.version ? latest.description : undefined);
  const waiting = description === undefined;
  const wasWaiting = useRef(waiting);
  useLayoutEffect(() => {
    const input = titleInput.current;
    if (
      wasWaiting.current &&
      !waiting &&
      input &&
      document.activeElement ===
        input.closest("dialog")?.querySelector(".toolbar button")
    )
      input.focus();
    wasWaiting.current = waiting;
  }, [waiting]);
  return (
    <>
      <Dialog
        label={t("drawer.label")}
        title={
          <b>{draft.num ? `${data.code}-${draft.num}` : t("drawer.newTask")}</b>
        }
        busy={busy}
        dirty={dirty || !!comment}
        onDismiss={() => edit(undefined)}
      >
        {syncAlert}
        {stale && (
          <div role="alert">
            {t("errors.server.settingsChangedReload")}{" "}
            <button
              type="button"
              disabled={busy || !latest}
              onClick={async () => {
                if (!latest || !(await confirmDiscard(dirty))) return;
                setBase(data);
                edit(latest);
                touched.current.clear();
                markDirty(false);
                warn("");
              }}
            >
              {t("customize.resetDraft")}
            </button>
          </div>
        )}
        {alert}
        {created > 0 && (
          <p role="status">{t("ui.created", { count: created })}</p>
        )}
        {!!draft.num && !syncError && loadedTask !== draft.num && (
          <p className="result-notice" role="status">
            {t("drawer.loadingDetails")}
          </p>
        )}
        <form
          onKeyDown={(event) => {
            if (
              (event.metaKey || event.ctrlKey) &&
              event.key === "Enter" &&
              !event.nativeEvent.isComposing &&
              !viewer &&
              !busy &&
              !waiting
            ) {
              event.preventDefault();
              if (!event.repeat) event.currentTarget.requestSubmit();
            }
          }}
          aria-busy={waiting && !syncError}
          onChange={(event) => {
            const field = event.target;
            if (
              field instanceof HTMLInputElement ||
              field instanceof HTMLTextAreaElement ||
              field instanceof HTMLSelectElement
            )
              touched.current.add(field.name || "labels");
            markDirty(true);
          }}
          key={`${draft.num ? editor.revision : 0}-${draft.num}-${draft.version}-${created}`}
          onSubmit={async (e) => {
            e.preventDefault();
            if (waiting || stale) return;
            if (
              comment &&
              !(await ask({
                title: t("drawer.discardCommentTitle"),
                message: t("drawer.discardComment"),
                confirmLabel: t("drawer.discardCommentConfirm"),
                tone: "danger",
              }))
            )
              return;
            const form = new FormData(e.currentTarget);
            const another = form.has("another");
            const command = taskFormCommand(
              form,
              draft,
              description,
              config,
              editor.revision,
              touched.current,
            );
            if (command && !(await send(command))) return;
            if (command?.type === "create" && another) {
              touched.current.clear();
              markDirty(false);
              added((count) => count + 1);
            } else edit(undefined);
          }}
        >
          <fieldset disabled={viewer || busy || waiting || stale}>
            <label>
              {t("drawer.title")}
              <input
                data-initial-focus
                ref={titleInput}
                required
                maxLength={180}
                defaultValue={created ? "" : draft.title}
                name="title"
              />
            </label>
            {compact && (
              <button type="button" onClick={() => shrink(false)}>
                {t("ui.more")}
              </button>
            )}
            <div hidden={compact}>
              <label>
                {t("drawer.description")}
                <textarea
                  name="description"
                  rows={draft.num ? 4 : 2}
                  maxLength={4000}
                  key={String(waiting)}
                  defaultValue={description ?? ""}
                />
              </label>
              <div className="pair task-properties">
                {(["status", "priority"] as const).map((field) => (
                  <label key={field}>
                    {field === "status"
                      ? t("drawer.status")
                      : t("drawer.priority")}
                    <select name={field} defaultValue={draft[field]}>
                      {field === "status"
                        ? config.columns.map((c) => (
                            <option
                              key={c.id}
                              value={c.id}
                              disabled={
                                !!draft.num &&
                                !allowed(config, draft.status, c.id)
                              }
                            >
                              {stageLabel(c, t)}
                            </option>
                          ))
                        : priorities.map((v) => (
                            <option key={v} value={v}>
                              {priorityLabel(v, t)}
                            </option>
                          ))}
                    </select>
                  </label>
                ))}
                <label>
                  {t("drawer.storyPoints")}
                  <input
                    name="points"
                    type="number"
                    min="0"
                    max="999"
                    placeholder={t("drawer.unestimated")}
                    defaultValue={draft.points ?? ""}
                  />
                </label>
              </div>
              <ExtraFields data={editor} task={draft} />
              <div className="pair">
                <label>
                  {t("drawer.assignee")}
                  <select name="assignee" defaultValue={draft.assignee ?? ""}>
                    <option value="">{t("drawer.unassigned")}</option>
                    {editor.people.map((p) => (
                      <option key={p.id} value={p.id}>
                        {p.name}
                      </option>
                    ))}
                  </select>
                </label>
                <label>
                  {t("drawer.dueDate")}
                  <input
                    type="date"
                    name="due"
                    defaultValue={draft.due ?? ""}
                  />
                </label>
              </div>
              <LabelInput
                initial={draft.labels}
                options={options}
                dirty={() => {
                  touched.current.add("labels");
                  markDirty(true);
                }}
              />
            </div>
            {!viewer && (
              <div className="row task-actions">
                {!draft.num && (
                  <label className="create-another">
                    <input
                      name="another"
                      type="checkbox"
                      defaultChecked={created > 0}
                    />
                    {t("ui.another")}
                  </label>
                )}
                {!draft.num && (
                  <button
                    type="button"
                    onClick={async () => {
                      if (await confirmDiscard(dirty)) edit(undefined);
                    }}
                  >
                    {t("drawer.cancel")}
                  </button>
                )}
                <button
                  type="submit"
                  aria-keyshortcuts="Control+Enter Meta+Enter"
                >
                  {draft.num ? t("drawer.saveChanges") : t("drawer.createTask")}
                </button>
                {!!draft.num && (
                  <button
                    type="button"
                    className="archive"
                    onClick={async () => {
                      if (!(await confirmDiscard(dirty || !!comment))) return;
                      if (
                        await send({
                          type: "edit",
                          num: draft.num,
                          version: draft.version,
                          fields: { archived: !draft.archived },
                        })
                      )
                        edit(undefined);
                    }}
                  >
                    {draft.archived ? t("drawer.restore") : t("drawer.archive")}
                  </button>
                )}
              </div>
            )}
          </fieldset>
        </form>
        {!stale && latest && latest.version !== draft.version && (
          <div role="alert">
            <button
              type="button"
              onClick={async () => {
                if (!(await confirmDiscard(dirty))) return;
                touched.current.clear();
                markDirty(false);
                edit(latest);
                warn("");
              }}
            >
              {t("drawer.changedElsewhere")}
            </button>
          </div>
        )}
        {!!draft.num && (
          <TaskActivity
            num={draft.num}
            {...{
              canComment,
              busy,
              comment,
              setComment,
              send,
              data,
              history,
              change,
              pending,
            }}
          />
        )}
      </Dialog>
      {confirmDialog}
    </>
  );
}
