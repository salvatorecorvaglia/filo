import { useTranslation } from "react-i18next";
import type {
  Snapshot,
  TaskCommand,
} from "../../../packages/contracts/tasks.ts";
import { HistoryButtons } from "../HistoryButtons.tsx";
import { activityLabel, localeFor } from "../labels.ts";
import type { HistoryPage } from "../useProjectSnapshot.ts";
export function TaskActivity({
  num,
  canComment,
  busy,
  comment,
  setComment,
  send,
  data,
  history,
  change,
  pending,
}: {
  num: number;
  canComment: boolean;
  busy: boolean;
  comment: string;
  setComment: (text: string) => void;
  send: (command: TaskCommand) => Promise<boolean>;
  data: Snapshot;
  history: HistoryPage;
  change: (page: HistoryPage) => void;
  pending: boolean;
}) {
  const { t, i18n } = useTranslation();
  return (
    <>
      <h3>{t("drawer.activity")}</h3>
      {canComment && (
        <form
          onSubmit={async (e) => {
            e.preventDefault();
            if (
              await send({
                type: "comment",
                num,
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
        .filter((a) => a.num === num)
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
  );
}
