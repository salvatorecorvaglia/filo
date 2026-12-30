import type { TFunction } from "i18next";
import {
  ArrowRight,
  Blocks,
  Check,
  Copy,
  Download,
  GitBranch,
  Layers,
  Search,
  ShieldCheck,
  Upload,
} from "lucide-react";
import { useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { preview as previewSchema } from "../../packages/contracts/api.ts";
import { catalog } from "../../packages/contracts/catalog.ts";
import {
  type Command,
  checkPack,
  duplicate,
  groups,
  manifest,
  type Pack,
  type Preview,
  projectPack,
} from "../../packages/contracts/extensions.ts";
import type { Snapshot } from "../../packages/contracts/tasks.ts";
import { api, errorMessage } from "./api.ts";
import { Dialog } from "./Dialog.tsx";
import { categoryLabel, specialtyLabel, triggerLabel } from "./labels.ts";
import "./extensions.css";

const icons = {
  Workflow: GitBranch,
  Team: Layers,
  Quality: ShieldCheck,
  Agents: Blocks,
};
function localizeChange(change: string, t: TFunction) {
  const separator = change.indexOf(" · ");
  if (separator < 0) return change;
  const label = change.slice(0, separator);
  const name = change.slice(separator + 3);
  const fixed: Record<string, string> = {
    "Reuse existing": "server.changes.reuse",
    "Restore field": "server.changes.restoreField",
    "Keep edited or in use": "server.changes.keep",
    "Archive field": "server.changes.archiveField",
    "Save agent preset": "server.changes.saveAgent",
    "Remove agent preset": "server.changes.removeAgent",
  };
  if (fixed[label]) return t(fixed[label], { name });
  const section = label.match(
    /^(Add to|Already in|Remove from) (columns|fields|layouts|templates)$/,
  );
  if (section) {
    const key =
      section[1] === "Add to"
        ? "add"
        : section[1] === "Already in"
          ? "already"
          : "remove";
    return t(`server.changes.${key}`, {
      section: t(`server.sections.${section[2]}`),
      name,
    });
  }
  return change;
}
function localizeConflict(conflict: string, t: TFunction) {
  const exact: Record<string, string> = {
    "The package has no presets.": "server.conflicts.noPresets",
    "Preset identifiers must be unique.": "server.conflicts.identifiers",
    "Reserved catalog identifier. Duplicate this package first.":
      "server.conflicts.reserved",
    "Already installed. Remove it first or duplicate it.":
      "server.conflicts.alreadyInstalled",
    "Project configuration limits exceeded.": "server.conflicts.limits",
    "Project changed. Preview again.": "server.conflicts.projectChanged",
  };
  if (exact[conflict]) return t(exact[conflict]);
  let match = conflict.match(/^Duplicate names in (\w+)\.$/);
  if (match)
    return t("server.conflicts.duplicate", {
      section: t(`server.sections.${match[1]}`, { defaultValue: match[1] }),
    });
  match = conflict.match(/^Unknown transition in (.*)$/);
  if (match) return t("server.conflicts.unknownTransition", { name: match[1] });
  match = conflict.match(/^Missing options for (.*)$/);
  if (match) return t("server.conflicts.missingOptions", { name: match[1] });
  match = conflict.match(/^Unknown stage in (.*)$/);
  if (match) return t("server.conflicts.unknownStage", { name: match[1] });
  match = conflict.match(/^Unknown field or stage in (.*)$/);
  if (match) return t("server.conflicts.unknownField", { name: match[1] });
  return conflict;
}
function download(p: Pack) {
  const url = URL.createObjectURL(
    new Blob([JSON.stringify(p, null, 2)], { type: "application/json" }),
  );
  const link = document.createElement("a");
  link.href = url;
  link.download = `${p.slug}-${p.version}.json`;
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 2000);
}
export function Extensions({
  data,
  path,
  project,
  lead,
  refresh,
}: {
  data: Snapshot;
  path: string;
  project: string;
  lead: boolean;
  refresh: () => Promise<void>;
}) {
  const { t } = useTranslation();
  const [tab, go] = useState("Browse");
  const [query, search] = useState("");
  const [pack, select] = useState<Pack>();
  const [installed, manage] = useState(false);
  const [report, show] = useState<Preview>();
  const [error, warn] = useState("");
  const [message, note] = useState("");
  const [busy, wait] = useState(false);
  const file = useRef<HTMLInputElement>(null);
  const endpoint = `${path}/extensions`;
  const list = tab === "Installed" ? data.installed : catalog;
  const packName = (p: Pack) =>
    catalog.some((c) => c.slug === p.slug)
      ? t(`catalog.${p.slug}.name`, { defaultValue: p.name })
      : p.name;
  const packDescription = (p: Pack) =>
    catalog.some((c) => c.slug === p.slug)
      ? t(`catalog.${p.slug}.description`, { defaultValue: p.description })
      : p.description;
  const tabLabel = (key: string) =>
    key === "Browse"
      ? t("extensions.browse")
      : key === "Installed"
        ? t("extensions.installed")
        : categoryLabel(key, t);
  const visible = list.filter(
    (p) =>
      (tab === "Browse" || tab === "Installed" || tab === p.category) &&
      [packName(p), packDescription(p), categoryLabel(p.category, t)]
        .join(" ")
        .toLowerCase()
        .includes(query.trim().toLowerCase()),
  );
  const command = (p: Pack, remove: boolean): Command =>
    remove
      ? { action: "remove", slug: p.slug }
      : { action: "install", pack: p };
  const sequence = useRef(0);
  async function open(p: Pack, remove = false) {
    select(p);
    manage(remove);
    show(undefined);
    warn("");
    note("");
    if (!lead) return;
    const token = ++sequence.current;
    try {
      const preview = await api(endpoint, {
        preview: true,
        command: command(p, remove),
        revision: data.revision,
      });
      if (token === sequence.current) show(previewSchema.parse(preview));
    } catch (e) {
      if (token === sequence.current) warn(errorMessage(e));
    }
  }
  function close() {
    sequence.current++;
    select(undefined);
    warn("");
  }
  async function apply() {
    if (!pack || !report) return;
    wait(true);
    warn("");
    try {
      await api(endpoint, {
        preview: false,
        command: command(pack, installed),
        revision: report.revision,
        changes: report.changes,
      });
      await refresh();
      note(
        t(
          installed
            ? "extensions.removedMessage"
            : "extensions.installedMessage",
          {
            name: packName(pack),
          },
        ),
      );
      close();
    } catch (e) {
      warn(errorMessage(e));
    } finally {
      wait(false);
    }
  }
  async function load(f: File) {
    note("");
    warn("");
    try {
      if (f.size > 400000) throw Error(t("errors.fileTooLarge"));
      const parsed = manifest.safeParse(JSON.parse(await f.text()));
      if (!parsed.success) {
        const issue = parsed.error.issues[0];
        throw Error(
          t("errors.invalidExtension", {
            path: issue.path.join("."),
            message: issue.message,
          }),
        );
      }
      await open(parsed.data);
    } catch (e) {
      warn(
        e instanceof SyntaxError ? t("errors.invalidJson") : errorMessage(e),
      );
    }
  }
  function exportProject() {
    const portable = projectPack(data.settings, project);
    const issues = checkPack(portable);
    if (issues.length)
      warn(issues.map((issue) => localizeConflict(issue, t)).join(" "));
    else {
      warn("");
      download(portable);
    }
  }
  const alert = error && <p role="alert">{error}</p>;
  return (
    <div className="library">
      <div className="libhead">
        <div>
          <h1>{t("extensions.title")}</h1>
          <span>{t("extensions.subtitle", { project })}</span>
        </div>
        {lead && (
          <>
            <input
              ref={file}
              hidden
              type="file"
              accept=".json,application/json"
              onChange={(e) => {
                const f = e.target.files?.[0];
                if (f) void load(f);
                e.target.value = "";
              }}
            />
            <button type="button" onClick={exportProject}>
              <Download />
              {t("extensions.exportProject")}
            </button>
            <button
              type="button"
              className="solid"
              onClick={() => file.current?.click()}
            >
              <Upload />
              {t("extensions.importJson")}
            </button>
          </>
        )}
      </div>
      <div className="libtools">
        <nav>
          {["Browse", "Workflow", "Team", "Quality", "Agents", "Installed"].map(
            (key) => (
              <button
                type="button"
                key={key}
                aria-pressed={tab === key}
                onClick={() => go(key)}
              >
                {tabLabel(key)}
                {key === "Installed" ? ` (${data.installed.length})` : ""}
              </button>
            ),
          )}
        </nav>
        <label>
          <Search />
          <input
            aria-label={t("extensions.searchAria")}
            placeholder={t("extensions.searchPlaceholder")}
            value={query}
            onChange={(e) => search(e.target.value)}
          />
        </label>
      </div>
      {!pack && alert}
      {message && <div role="status">{message}</div>}
      {!lead && <div>{t("extensions.leadOnly")}</div>}
      <div className="packs">
        {visible.map((p) => {
          const current = data.installed.find((x) => x.slug === p.slug);
          const Icon = icons[p.category];
          return (
            <button
              type="button"
              className="pack"
              key={p.slug}
              onClick={() => open(current ?? p, !!current)}
            >
              <span className="librow">
                <i className={p.category}>
                  <Icon />
                </i>
                {categoryLabel(p.category, t)}
                {current && (
                  <small>
                    <Check />
                    {t("extensions.installedBadge")}
                  </small>
                )}
              </span>
              <b>{packName(p)}</b>
              <span>{packDescription(p)}</span>
              <span className="librow">
                v{p.version}
                <small>
                  {current ? t("extensions.details") : t("extensions.preview")}
                  <ArrowRight />
                </small>
              </span>
            </button>
          );
        })}
      </div>
      {!visible.length && (
        <div className="empty">
          {query ? t("extensions.noMatching") : t("extensions.noInstalled")}
        </div>
      )}
      <footer>
        {t("extensions.footer")}{" "}
        <a href="/api/v1/extensions/schema" target="_blank" rel="noreferrer">
          {t("extensions.schema")}
        </a>
      </footer>
      {pack && (
        <Dialog
          label={t("extensions.detailsLabel")}
          header="librow"
          title={
            <>
              {categoryLabel(pack.category, t)} · v{pack.version}
            </>
          }
          busy={busy}
          onDismiss={close}
        >
          <h2>{packName(pack)}</h2>
          <span>{packDescription(pack)}</span>
          <div className="librow">
            <button type="button" onClick={() => download(pack)}>
              <Download />
              {t("extensions.exportJson")}
            </button>
          </div>
          {lead && (
            <form
              className="librow"
              key={pack.slug}
              onSubmit={(e) => {
                e.preventDefault();
                const title = String(
                  new FormData(e.currentTarget).get("name"),
                ).trim();
                if (title) void open(duplicate(pack, title));
              }}
            >
              <input
                name="name"
                aria-label={t("extensions.copyNameAria")}
                defaultValue={t("extensions.copyDefault", {
                  name: pack.name,
                }).slice(0, 64)}
                maxLength={64}
                required
              />
              <button type="submit" disabled={busy}>
                <Copy />
                {t("extensions.duplicate")}
              </button>
            </form>
          )}
          {pack.agents.map((a, i) => (
            <div className="agentPreset" key={i}>
              <b>{t("extensions.preset", { name: a.name })}</b>
              <div>
                {specialtyLabel(a.role, t)} · {triggerLabel(a.trigger, t)}
              </div>
              {a.instructions}
            </div>
          ))}
          <details>
            <summary>
              {t("extensions.packageContents", {
                count:
                  groups.reduce((n, k) => n + pack[k].length, 0) +
                  pack.agents.length,
              })}
            </summary>
            <pre>{JSON.stringify(pack, null, 2)}</pre>
          </details>
          {lead && (
            <>
              <h3>
                {installed
                  ? t("extensions.removalPreview")
                  : t("extensions.installationPreview")}
              </h3>
              {report?.changes.map((c, i) => (
                <div className="change" key={i}>
                  {localizeChange(c, t)}
                </div>
              ))}
              {!installed &&
                pack.fields
                  .filter((f) => f.required)
                  .map((f) => (
                    <div key={f.id}>
                      {t("extensions.requiredOnTask", { name: f.name })}
                    </div>
                  ))}
              {report?.conflicts.map((c, i) => (
                <p role="alert" key={i}>
                  {localizeConflict(c, t)}
                </p>
              ))}
              {alert}
              {report && report.revision !== data.revision && (
                <p role="alert">{t("extensions.projectChanged")}</p>
              )}
              <div className="librow">
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => open(pack, installed)}
                >
                  {t("extensions.refreshPreview")}
                </button>
                <button
                  type="button"
                  className={installed ? "remove" : "solid"}
                  disabled={
                    busy ||
                    !report ||
                    report.revision !== data.revision ||
                    !!report.conflicts.length
                  }
                  onClick={apply}
                >
                  {installed
                    ? t("extensions.removeExtension")
                    : t("extensions.installExtension")}
                </button>
              </div>
            </>
          )}
        </Dialog>
      )}
    </div>
  );
}
