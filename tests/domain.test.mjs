import assert from "node:assert/strict";
import test from "node:test";
import { configOf } from "../apps/server/customize.ts";
import { registerErrors } from "../apps/server/errors.ts";
import { checkTransition } from "../apps/server/workflow.ts";
import en from "../apps/web/locales/en.ts";
import it from "../apps/web/locales/it.ts";
import { apiError } from "../packages/contracts/api.ts";
import { defaults } from "../packages/contracts/config.ts";
import { messages } from "../packages/contracts/errors.ts";

test("workflow limits leave stored settings unchanged and errors preserve v1 text", async () => {
  const settings = defaults();
  const config = configOf({ settings, doing: 2, review: 1 });
  assert.deepEqual(settings, defaults());
  let handle;
  registerErrors({
    setErrorHandler(handler) {
      handle = handler;
    },
  });
  const tx = async () => [{ total: 2 }];
  await assert.rejects(
    checkTransition(tx, "project", config, undefined, "In progress", false),
    (err) => {
      let status;
      const result = handle(
        err,
        {},
        {
          code(value) {
            status = value;
            return this;
          },
          send(body) {
            return body;
          },
        },
      );
      assert.equal(status, 409);
      assert.deepEqual(apiError.parse(result), {
        code: "CONFLICT",
        message: "In progress is at its WIP limit (2).",
        id: "wipLimit",
        params: { name: "In progress", limit: 2 },
      });
      return true;
    },
  );
  assert.deepEqual(apiError.parse({ code: "CONFLICT", message: "legacy" }), {
    code: "CONFLICT",
    message: "legacy",
  });
});
test("both locales cover every domain error and its parameters", () => {
  for (const [id, message] of Object.entries(messages)) {
    for (const locale of [it, en]) {
      const translated = locale.errors.server[id];
      assert.ok(translated, id);
      for (const token of message.match(/{{\w+}}/g) ?? [])
        assert.ok(translated.includes(token), id);
    }
  }
});

test("Italian and English expose the same UI strings and interpolation parameters", () => {
  function parameters(value) {
    if (typeof value === "string")
      return (value.match(/\{\{[^}]+\}\}/g) ?? []).sort();
    return Object.fromEntries(
      Object.entries(value).map(([key, item]) => [key, parameters(item)]),
    );
  }
  assert.deepEqual(parameters(it), parameters(en));
});

import { validateValues } from "../apps/server/customize.ts";

test("numeric custom fields accept finite decimal input and preserve omitted legacy values", async () => {
  const id = crypto.randomUUID();
  const config = defaults();
  config.fields.push({
    id,
    name: "Estimate",
    kind: "Number",
    required: false,
    archived: false,
    options: "",
  });
  const validate = (value) =>
    validateValues(null, "A", config, value, { [id]: "0x10" });
  for (const n of ["-1.25", ".5", "2e+3", "0"])
    assert.equal((await validate({ [id]: n }))[id], n);
  for (const n of ["0x10", "+2", "1.", "1e400", " 2 "])
    await assert.rejects(validate({ [id]: n }), { statusCode: 400 });
  assert.deepEqual(await validate({}), { [id]: "0x10" });
  assert.deepEqual(await validate({ [id]: "" }), {});
});
test("duplicate records report specific conflicts without exposing constraint names", () => {
  let handle;
  registerErrors({
    setErrorHandler(handler) {
      handle = handler;
    },
  });
  for (const [constraint_name, id] of Object.entries({
    accounts_email_key: "emailTaken",
    projects_name_key: "projectNameTaken",
    projects_code_key: "projectCodeTaken",
    organization_pkey: "workspaceExists",
    other: "alreadyRegistered",
  })) {
    const result = handle(
      { code: "23505", constraint_name },
      {},
      {
        code(status) {
          assert.equal(status, 409);
          return this;
        },
        send(v) {
          return v;
        },
      },
    );
    assert.deepEqual(result, { id, code: "CONFLICT", message: messages[id] });
  }
});

test("changed member fields batch lookups and report the unavailable field", async () => {
  const config = defaults();
  const first = crypto.randomUUID(),
    second = crypto.randomUUID(),
    person = crypto.randomUUID(),
    missing = crypto.randomUUID();
  config.fields = [
    { id: first, name: "Reporter", kind: "Member" },
    { id: second, name: "Reviewer", kind: "Member" },
  ];
  let reads = 0;
  const tx = ([sql]) => {
    if (!sql.startsWith("select id,name")) return {};
    reads++;
    return [{ id: person }];
  };
  const values = { [first]: person.toUpperCase(), [second]: person };
  assert.deepEqual(await validateValues(tx, "A", config, values), {
    [first]: person,
    [second]: person,
  });
  assert.equal(reads, 1);
  await assert.rejects(
    validateValues(tx, "A", config, { ...values, [second]: missing }),
    { id: "invalidValueFor", params: { name: "Reviewer" } },
  );
  assert.equal(reads, 2);
});

test("database timeouts return a localized retryable error without SQL details", () => {
  let handle;
  registerErrors({
    setErrorHandler(handler) {
      handle = handler;
    },
  });
  for (const code of ["55P03", "57014"]) {
    const result = handle(
      { code, message: "private query" },
      {},
      {
        code(status) {
          assert.equal(status, 503);
          return this;
        },
        send(body) {
          return body;
        },
      },
    );
    assert.deepEqual(apiError.parse(result), {
      code: "DATABASE_BUSY",
      id: "databaseBusy",
      message: messages.databaseBusy,
    });
  }
});
