import { boardPage, fixture } from "../fixture.mjs";

export async function openBoard(t, browser, prepare = () => {}) {
  const { data, session } = fixture();
  prepare(data);
  const page = await boardPage(browser, data, session, {
    width: 1366,
    height: 850,
  });
  t.after(() => page.close());
  page.setDefaultTimeout(4000);
  const writes = [];
  page.on("request", (r) => {
    if (r.method() === "POST") writes.push(r.postDataJSON());
  });
  await page.goto("http://filo.test");
  await page.locator(".details").first().waitFor();
  return { page, writes };
}

export function multiline(data) {
  const id = crypto.randomUUID();
  data.settings.fields.push({
    id,
    kind: "Text",
    name: "Notes",
    options: "",
    archived: false,
    required: false,
  });
  data.tasks[0].title = "one\ntwo";
  data.tasks[0].extras[id] = "first\nsecond";
}

export function twoCards(data) {
  data.tasks.push({ ...data.tasks[0], title: "Second", num: 2 });
}

// Simulate revocation exactly when the blocked project SELECT returns.
export function queuedWrite() {
  const id = crypto.randomUUID();
  const user = { id: crypto.randomUUID(), role: "Member" };
  let active = true;
  const writes = [];
  async function db(strings) {
    const sql = strings.join(" ");
    if (sql.includes("sessions")) return active ? [user] : [];
    if (sql.includes("memberships")) return [{ role: "Member" }];
    if (sql.includes("from projects") && sql.includes("for update")) {
      active = false;
      return [{ id, counter: 1, revision: 0 }];
    }
    if (sql.includes("from tasks")) return [{ num: 1, version: 1 }];
    if (sql.includes("insert into activity")) writes.push("comment");
    else if (!sql.includes("pg_notify")) throw Error(sql);
    return [];
  }
  db.begin = (run) => run(db);
  return { id, db, writes };
}
