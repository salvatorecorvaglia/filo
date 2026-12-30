import { type ReactNode, useState } from "react";
import { allowed } from "../../packages/contracts/config.ts";
import { priorities, type Task } from "../../packages/contracts/tasks.ts";
import { AgentWork } from "./AgentWork.tsx";
import { ExtraFields } from "./Customize.tsx";
import { canDiscard, Dialog } from "./Dialog.tsx";
import type { Props as AgentProps } from "./useAgentActions.tsx";
export function TaskDrawer({
  draft,
  agentProps,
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
  agentProps: AgentProps;
  send: (payload: object) => Promise<boolean>;
  alert: ReactNode;
  syncAlert: ReactNode;
  edit: (t?: Task) => void;
  warn: (message: string) => void;
  loadedTask: number;
  syncError: string;
  busy: boolean;
}) {
  const { data, viewer } = agentProps;
  const config = data.settings;
  const [dirty, markDirty] = useState(false);
  const [comment, setComment] = useState("");
  const latest = data.tasks.find((t) => t.num === draft?.num);
  return (
    <Dialog
      label="Task details"
      title={<b>{draft.num ? `${data.code}-${draft.num}` : "New task"}</b>}
      busy={busy}
      dirty={dirty || !!comment}
      onDismiss={() => edit(undefined)}
    >
      <form
        onChange={() => markDirty(true)}
        key={`${draft.num}-${draft.version}`}
        onSubmit={async (e) => {
          e.preventDefault();
          if (!canDiscard(!!comment)) return;
          const form = new FormData(e.currentTarget);
          const values = Object.fromEntries(form);
          const extras = Object.fromEntries(
            config.fields
              .filter((f) => !f.archived)
              .map((f) => [
                f.id,
                f.kind === "Multi-select"
                  ? form.getAll(f.id)
                  : (form.get(f.id) ?? ""),
              ]),
          );
          const fields = {
            ...values,
            extras,
            points: values.points ? Number(values.points) : null,
            assignee: values.assignee || null,
            due: values.due || null,
            archived: draft.archived,
          };
          if (
            await send({
              type: draft.num ? "edit" : "create",
              fields,
              num: draft.num,
              version: draft.version,
            })
          )
            edit(undefined);
        }}
      >
        <fieldset disabled={viewer || busy}>
          <label>
            Title
            <input
              autoFocus
              required
              maxLength={180}
              defaultValue={draft.title}
              name="title"
            />
          </label>
          <div className="pair">
            {(["status", "priority"] as const).map((field) => (
              <label key={field}>
                {field === "status" ? "Status" : "Priority"}
                <select name={field} defaultValue={draft[field]}>
                  {field === "status"
                    ? config.columns.map((c) => (
                        <option
                          key={c.id}
                          value={c.id}
                          disabled={
                            !!draft.num && !allowed(config, draft.status, c.id)
                          }
                        >
                          {c.name}
                        </option>
                      ))
                    : priorities.map((v) => <option key={v}>{v}</option>)}
                </select>
              </label>
            ))}
          </div>
          <ExtraFields data={data} task={draft} />
          <label>
            Story points
            <input
              name="points"
              type="number"
              min="0"
              max="999"
              placeholder="Unestimated"
              defaultValue={draft.points ?? ""}
            />
          </label>
          <label>
            Description
            <textarea
              name="description"
              rows={4}
              maxLength={4000}
              defaultValue={draft.description}
            />
          </label>
          <div className="pair">
            <label>
              Assignee
              <select name="assignee" defaultValue={draft.assignee ?? ""}>
                <option value="">Unassigned</option>
                {data.people
                  .filter(
                    (p) =>
                      p.id === draft.assignee ||
                      !data.agents.some(
                        (a) =>
                          a.id === p.id &&
                          (!a.enabled || a.mode === "Planning"),
                      ),
                  )
                  .map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.name}
                    </option>
                  ))}
              </select>
            </label>
            <label>
              Due date
              <input type="date" name="due" defaultValue={draft.due ?? ""} />
            </label>
          </div>
          <label>
            Labels
            <input
              name="labels"
              placeholder="Design, Research"
              maxLength={120}
              defaultValue={draft.labels}
            />
          </label>
          {!viewer && (
            <div className="row">
              <button type="submit">
                {draft.num ? "Save changes" : "Create task"}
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
                  {draft.archived ? "Restore" : "Archive"}
                </button>
              )}
            </div>
          )}
        </fieldset>
      </form>
      {syncAlert}
      {alert}
      {latest && latest.version !== draft.version && (
        <button
          type="button"
          onClick={() => {
            if (!canDiscard(dirty)) return;
            markDirty(false);
            edit(latest);
            warn("");
          }}
        >
          Changed elsewhere · Load latest and discard edits
        </button>
      )}
      {!!draft.num && (
        <>
          {!syncError && loadedTask !== draft.num && (
            <div role="status">Loading task details…</div>
          )}
          {latest && (
            <AgentWork
              {...agentProps}
              reviewReady={!syncError && loadedTask === draft.num}
              task={latest}
            />
          )}
          {data.tasks
            .filter((t) => t.parent === draft.num)
            .map((t) => (
              <div key={t.num}>
                ↳ {data.code}-{t.num} · {t.title}
              </div>
            ))}
          <h3>Activity</h3>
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
                aria-label="Comment"
                name="text"
                required
                maxLength={2000}
                placeholder="Write a comment or start with @Ada …"
              />
              <button type="submit" disabled={busy}>
                Comment
              </button>
            </form>
          )}
          {data.activity
            .filter((a) => a.num === draft.num)
            .map((a) => (
              <div key={a.id} className="event">
                <b>{a.name}</b>{" "}
                <small>{new Date(a.created).toLocaleString()}</small>
                <div>{a.body}</div>
              </div>
            ))}
        </>
      )}
    </Dialog>
  );
}
