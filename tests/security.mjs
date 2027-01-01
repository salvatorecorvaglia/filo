import assert from "node:assert/strict";
import postgres from "postgres";
import { cleanup } from "../apps/server/security.ts";

assert.match(process.env.PGDATABASE, /^test_\d+$/);
const origin = "https://filo.test";
async function request(path, body, cookie = "", status = 200) {
  const response = await fetch(`http://127.0.0.1:3000/api/v1/${path}`, {
    method: body ? "POST" : "GET",
    headers: {
      origin,
      "user-agent":
        "Mozilla/5.0 (Android 13) Chrome/121.0 Mobile private-marker",
      cookie,
      "content-type": "application/json",
      "x-forwarded-for": "192.0.2.1",
    },
    body: JSON.stringify(body),
  });
  assert.equal(response.status, status, path);
  assert.equal(response.headers.get("cache-control"), "no-store");
  assert.ok(response.headers.has("strict-transport-security"));
  assert.equal(response.headers.get("x-content-type-options"), "nosniff");
  assert.equal(response.headers.get("referrer-policy"), "no-referrer");
  assert.match(
    response.headers.get("content-security-policy"),
    /frame-ancestors 'none'/,
  );
  const sid = response.headers.get("set-cookie");
  if (sid) {
    assert.match(sid, /HttpOnly/i);
    assert.match(sid, /SameSite=Lax/i);
    assert.match(sid, /Secure/i);
  }
  return { data: await response.json(), cookie: sid?.split(";")[0] };
}
const credentials = {
  email: "viewer@example.org",
  password: "example-password",
};
const first = await request("auth/login", credentials);
const second = await request("auth/login", credentials);
const sessions = (await request("sessions", undefined, first.cookie)).data;
const own = sessions.find((s) => s.current);
assert.equal(own.device, "Chrome · Android");
assert.ok(Date.parse(own.signedInAt) < Date.parse(own.expires));
assert.ok(!JSON.stringify(sessions).includes("private-marker"));
assert.ok(sessions.some((s) => !s.current));
const secondId = (
  await request("sessions", undefined, second.cookie)
).data.find((s) => s.current).id;
await request("sessions", { action: "revoke", id: secondId }, first.cookie);
await request("sessions", undefined, second.cookie, 401);
const password = "example-new-password";
await request(
  "sessions",
  { action: "password", current: "incorrect-password", password },
  first.cookie,
  400,
);
await request(
  "sessions",
  { action: "password", current: credentials.password, password },
  first.cookie,
);
await request("sessions", undefined, first.cookie, 401);
await request("auth/login", credentials, "", 401);
await request("auth/login", { ...credentials, password });
const db = postgres({ max: 1 });
try {
  await db`insert into sessions(token,account,expires) select 'expired',id,now()-interval '1 day' from accounts where email=${credentials.email}`;
  await db`insert into invites(token,project,role,expires) select 'expired',id,'Member',now()-interval '1 day' from projects limit 1`;
  await cleanup(db);
  assert.equal(
    (
      await db`select token from sessions where token='expired' union all select token from invites where token='expired'`
    ).length,
    0,
  );
} finally {
  await db.end();
}
console.log("Session, HTTPS, expiration and cleanup checks passed");
