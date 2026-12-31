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
import { canDiscard, Dialog } from "./Dialog.tsx";
import { ExtraFields } from "./ExtraFields.tsx";
import { HistoryButtons } from "./HistoryButtons.tsx";
import { LabelInput } from "./LabelInput.tsx";
import {
  activityLabel,
  localeFor,
  priorityLabel,
  stageLabel,
} from "./labels.ts";
import { splitLabels } from "./TaskFilters.tsx";
import type { HistoryPage } from "./useProjectSnapshot.ts";
export function TaskDrawer({
  draft,
  quick,
  data,
  viewer,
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
  const { t, i18n } = useTranslation();
  const [base, setBase] = useState(data);
  const stale = !!draft.num && base.revision !== data.revision;
  const editor = stale ? base : data;
  const config = editor.settings;
  const options = useMemo(
    () =>
      [
        ...new Set(data.tasks.flatMap((task) => splitLabels(task.labels))),
      ].sort(),
    [data.tasks],
  );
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
  return (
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
            onClick={() => {
              if (!latest || !canDiscard(dirty)) return;
              setBase(data);
              edit(latest);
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
        onChange={() => markDirty(true)}
        key={`${draft.num ? editor.revision : 0}-${draft.num}-${draft.version}-${created}`}
        onSubmit={async (e) => {
          e.preventDefault();
          if (waiting || stale) return;
          if (comment && !window.confirm(t("drawer.discardComment"))) return;
          const form = new FormData(e.currentTarget);
          const another = form.has("another");
          const values = Object.fromEntries(form);
          const extras = Object.fromEntries(
            config.fields
              .filter((f) => !f.archived)
              .map((f) => [
                f.id,
                f.kind === "Multi-select"
                  ? form.getAll(f.id).map(String)
                  : String(form.get(f.id) ?? ""),
              ]),
          );
          const fields = {
            title: String(values.title),
            description: String(values.description),
            status: String(values.status),
            labels: String(values.labels),
            priority:
              priorities.find((p) => p === values.priority) ?? draft.priority,
            extras,
            points: values.points ? Number(values.points) : null,
            assignee: values.assignee ? String(values.assignee) : null,
            due: values.due ? String(values.due) : null,
            archived: draft.archived,
          };

          if (draft.num) {
            for (const [id, value] of Object.entries(extras)) {
              const previous =
                draft.extras[id] ?? (Array.isArray(value) ? [] : "");
              if (JSON.stringify(previous) === JSON.stringify(value))
                delete extras[id];
            }
            const original = {
              ...draft,
              description,
              points: draft.points ?? null,
              labels: splitLabels(draft.labels).join(","),
            };
            const patch = Object.fromEntries(
              Object.entries(fields).filter(([key, value]) =>
                key === "extras"
                  ? Object.keys(extras).length > 0
                  : original[key as keyof typeof original] !== value,
              ),
            );
            if (!Object.keys(patch).length) {
              edit(undefined);
              return;
            }
            if (
              await send({
                type: "edit",
                fields: patch,
                revision: editor.revision,
                num: draft.num,
                version: draft.version,
              })
            )
              edit(undefined);
            return;
          }
          if (await send({ type: "create", fields })) {
            if (another) {
              markDirty(false);
              added((count) => count + 1);
            } else edit(undefined);
          }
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
                <input type="date" name="due" defaultValue={draft.due ?? ""} />
              </label>
            </div>
            <LabelInput
              initial={draft.labels}
              options={options}
              dirty={() => markDirty(true)}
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
                  onClick={() => {
                    if (canDiscard(dirty)) edit(undefined);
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
                    if (
                      canDiscard(dirty || !!comment) &&
                      (await send({
                        type: "edit",
                        num: draft.num,
                        version: draft.version,
                        fields: { archived: !draft.archived },
                      }))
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
        <button
          type="button"
          onClick={() => {
            if (!canDiscard(dirty)) return;
            markDirty(false);
            edit(latest);
            warn("");
          }}
        >
          {t("drawer.changedElsewhere")}
        </button>
      )}
      {!!draft.num && (
        <>
          <h3>{t("drawer.activity")}</h3>
          {!viewer && (
            <form
              onSubmit={async (e) => {
                e.preventDefault();
                if (
                  await send({
                    type: "comment",
                    num: draft.num,
                    text: comment,
                  })
                )
                  setComment("");
              }}
            >
              <textarea
                value={comment}
                readOnly={busy}
                onChange={(e) => setComment(e.target.value)}
                aria-label={t("drawer.commentAria")}
                name="text"
                required
                maxLength={2000}
                placeholder={t("drawer.commentPlaceholder")}
              />
              <button type="submit" disabled={busy}>
                {t("drawer.comment")}
              </button>
            </form>
          )}
          <HistoryButtons
            data={data}
            history={history}
            change={change}
            pending={pending}
          />
          {data.activity
            .filter((a) => a.num === draft.num)
            .map((a) => (
              <div key={a.id} className="event">
                <b>{a.name}</b>{" "}
                <small>
                  {new Date(a.created).toLocaleString(
                    localeFor(i18n.resolvedLanguage ?? "it"),
                  )}
                </small>
                <div>
                  {a.kind === "comment" ? a.body : activityLabel(a.body, t)}
                </div>
              </div>
            ))}
        </>
      )}
    </Dialog>
  );
}
