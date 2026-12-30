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
  X,
} from "lucide-react";
import { useEffect, useRef, useState } from "react";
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
import "./extensions.css";

const icons = {
  Workflow: GitBranch,
  Team: Layers,
  Quality: ShieldCheck,
  Agents: Blocks,
};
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
  const [tab, go] = useState("Browse");
  const [query, search] = useState("");
  const [pack, select] = useState<Pack>();
  const [installed, manage] = useState(false);
  const [report, show] = useState<Preview>();
  const [error, warn] = useState("");
  const [message, note] = useState("");
  const [busy, wait] = useState(false);
  const dialog = useRef<HTMLDialogElement>(null);
  const file = useRef<HTMLInputElement>(null);
  const endpoint = `${path}/extensions`;
  const list = tab === "Installed" ? data.installed : catalog;
  const visible = list.filter(
    (p) =>
      (tab === "Browse" || tab === "Installed" || tab === p.category) &&
      [p.name, p.description, p.category]
        .join(" ")
        .toLowerCase()
        .includes(query.trim().toLowerCase()),
  );
  const command = (p: Pack, remove: boolean): Command =>
    remove
      ? { action: "remove", slug: p.slug }
      : { action: "install", pack: p };
  const sequence = useRef(0);
  useEffect(() => {
    if (pack) dialog.current?.showModal();
  }, [pack]);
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
      note(pack.name + (installed ? " removed." : " installed."));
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
      if (f.size > 400000)
        throw Error("Choose a JSON file smaller than 400 KB.");
      const parsed = manifest.safeParse(JSON.parse(await f.text()));
      if (!parsed.success) {
        const issue = parsed.error.issues[0];
        throw Error(
          `Invalid extension · ${issue.path.join(".")} ${issue.message}`,
        );
      }
      await open(parsed.data);
    } catch (e) {
      warn(
        e instanceof SyntaxError
          ? "The file is not valid JSON."
          : errorMessage(e),
      );
    }
  }
  function exportProject() {
    const portable = projectPack(data.settings, project);
    const issues = checkPack(portable);
    if (issues.length) warn(issues.join(" "));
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
          <h1>Extensions</h1>
          <span>Reusable presets for {project}</span>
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
              Export project presets
            </button>
            <button
              type="button"
              className="solid"
              onClick={() => file.current?.click()}
            >
              <Upload />
              Import JSON
            </button>
          </>
        )}
      </div>
      <div className="libtools">
        <nav>
          {["Browse", "Workflow", "Team", "Quality", "Agents", "Installed"].map(
            (t) => (
              <button
                type="button"
                key={t}
                aria-pressed={tab === t}
                onClick={() => go(t)}
              >
                {t}
                {t === "Installed" ? ` (${data.installed.length})` : ""}
              </button>
            ),
          )}
        </nav>
        <label>
          <Search />
          <input
            aria-label="Search extensions"
            placeholder="Search extensions"
            value={query}
            onChange={(e) => search(e.target.value)}
          />
        </label>
      </div>
      {!pack && alert}
      {message && <div role="status">{message}</div>}
      {!lead && <div>Project leads can install and remove extensions.</div>}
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
                {p.category}
                {current && (
                  <small>
                    <Check />
                    Installed
                  </small>
                )}
              </span>
              <b>{p.name}</b>
              <span>{p.description}</span>
              <span className="librow">
                v{p.version}
                <small>
                  {current ? "Details" : "Preview"}
                  <ArrowRight />
                </small>
              </span>
            </button>
          );
        })}
      </div>
      {!visible.length && (
        <div className="empty">
          {query
            ? "No matching extensions."
            : "No extensions installed in this project."}
        </div>
      )}
      <footer>
        All presets are local JSON. Create teammates from installed presets in
        Agents.{" "}
        <a href="/api/v1/extensions/schema" target="_blank" rel="noreferrer">
          JSON Schema
        </a>
      </footer>
      {pack && (
        <dialog
          aria-label="Extensions details"
          ref={dialog}
          onCancel={(e) => {
            e.preventDefault();
            if (!busy) close();
          }}
        >
          <div className="librow">
            {pack.category} · v{pack.version}
            <button
              type="button"
              aria-label="Close"
              disabled={busy}
              onClick={close}
            >
              <X />
            </button>
          </div>
          <h2>{pack.name}</h2>
          <span>{pack.description}</span>
          <div className="librow">
            <button type="button" onClick={() => download(pack)}>
              <Download />
              Export JSON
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
                aria-label="Copy name"
                defaultValue={`${pack.name} copy`.slice(0, 64)}
                maxLength={64}
                required
              />
              <button type="submit" disabled={busy}>
                <Copy />
                Duplicate
              </button>
            </form>
          )}
          {pack.agents.map((a, i) => (
            <div className="agentPreset" key={i}>
              <b>{a.name} · Preset</b>
              <div>
                {a.role} · {a.trigger}
              </div>
              {a.instructions}
            </div>
          ))}
          <details>
            <summary>
              Package contents ·{" "}
              {groups.reduce((n, k) => n + pack[k].length, pack.agents.length)}{" "}
              presets
            </summary>
            <pre>{JSON.stringify(pack, null, 2)}</pre>
          </details>
          {lead && (
            <>
              <h3>{installed ? "Removal preview" : "Installation preview"}</h3>
              {report?.changes.map((c, i) => (
                <div className="change" key={i}>
                  {c}
                </div>
              ))}
              {!installed &&
                pack.fields
                  .filter((f) => f.required)
                  .map((f) => (
                    <div key={f.id}>
                      Required on task creation, edit and move · {f.name}
                    </div>
                  ))}
              {report?.conflicts.map((c, i) => (
                <p role="alert" key={i}>
                  {c}
                </p>
              ))}
              {alert}
              {report && report.revision !== data.revision && (
                <p role="alert">Project changed. Refresh the preview.</p>
              )}
              <div className="librow">
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => open(pack, installed)}
                >
                  Refresh preview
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
                  {installed ? "Remove extension" : "Install extension"}
                </button>
              </div>
            </>
          )}
        </dialog>
      )}
    </div>
  );
}
