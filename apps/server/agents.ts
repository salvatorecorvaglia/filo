import { randomBytes } from "node:crypto";
import type postgres from "postgres";
import { agentRequest } from "../../packages/contracts/api.ts";
import { digest as hash, type ProjectAccess } from "./access.ts";
import { config, providerAllowed } from "./config.ts";
import { conflict as fail } from "./errors.ts";
import { chat, encrypt } from "./provider.ts";
import { controllers, decide, lock, notify, queue, taskAt } from "./runs.ts";
import { audit } from "./security.ts";
export async function agentCommand(
  db: postgres.Sql,
  { id, user, admin, lead }: ProjectAccess,
  body: unknown,
) {
  const a = agentRequest.parse(body);
  if (a.action === "configure" && !providerAllowed(a.settings.endpoint))
    fail("Use HTTPS or configure HTTP_PROVIDER_ORIGINS.", 400);

  if (["configure", "test", "pause"].includes(a.action) && !admin)
    fail("Administrator required.", 403);
  if (a.action === "test") {
    const [p] = await db`select * from providers where project=${id}`;
    if (!p) fail("Save a provider first.");
    try {
      await chat(p, "Respond with OK.", { test: true });
    } catch {
      fail("Provider test failed. Check URL, model and credentials.", 502);
    }
    return { ok: true };
  }
  return db.begin(async (tx) => {
    const p = await lock(tx, id);
    if (!lead && ["save", "token", "plan"].includes(a.action))
      fail("Project lead required.", 403);
    if (a.action === "configure") {
      await audit(tx, user.id, "provider.configure", id);
      const { key, removeKey, ...values } = a.settings;
      if (
        (
          await tx`select 1 from runs where project=${id} and state in ('working','queued')`
        ).length
      )
        fail("Finish or cancel active runs first.");
      if (removeKey && key) fail("Choose either replacement or removal.", 400);
      const [old] =
        await tx`select endpoint,secret from providers where project=${id}`;
      if (old?.secret && old.endpoint !== values.endpoint && !key && !removeKey)
        fail("Replace or remove the saved key when changing the endpoint.");
      const secret = removeKey
        ? null
        : key
          ? encrypt(key)
          : (old?.secret ?? null);
      await tx`delete from providers where project=${id}`;
      await tx`insert into providers ${tx({ ...values, project: id, secret })}`;
    } else if (a.action === "pause") {
      await audit(tx, user.id, a.paused ? "agents.pause" : "agents.resume", id);
      await tx`update organization set paused=${a.paused}`;
      if (a.paused) {
        await tx`update runs set state='cancelled',lease=null,updated=now() where state in ('queued','working')`;
        for (const c of controllers.values()) c.abort();
      }
      await tx`select pg_notify('filo_board',id::text) from projects`;
    } else if (a.action === "save") {
      const { id: agent, ...values } = a.profile;
      if (agent) {
        const [old] =
          await tx`select mode from agents where id=${agent} and project=${id}`;
        if (!old || old.mode !== values.mode) fail("Agent type is fixed.");
        if (
          (
            await tx`select 1 from runs where agent=${agent} and state in ('queued','working')`
          ).length
        )
          fail("Cancel active work before editing.");
        await audit(tx, user.id, "agent.update", id, agent);
        await tx`update agents set ${tx(values)} where id=${agent}`;
        await tx`update accounts set name=${`✦ ${values.name}`} where id=${agent}`;
        if (!values.enabled)
          await tx`update agents set token_hash=null,token_expires=null,token_last_used=null where id=${agent}`;
      } else {
        const [account] =
          await tx`insert into accounts(email,name,password,role) values(${`agent:${randomBytes(16).toString("hex")}`},${`✦ ${values.name}`},'disabled','Member') returning id`;
        await tx`insert into memberships values(${account.id},${id},'Member')`;
        await audit(tx, user.id, "agent.create", id, account.id);
        await tx`insert into agents ${tx({ ...values, id: account.id, project: id })}`;
      }
    } else if (a.action === "token") {
      const token = randomBytes(32).toString("hex");
      const updated =
        await tx`update agents set token_hash=${a.revoke ? null : hash(token)},token_last_used=null,token_expires=now()+make_interval(days=>${a.revoke ? null : config.tokenDays || null}::int) where id=${a.agent} and project=${id} and enabled and mode='External' returning id`;
      if (!updated.length) fail("External agent unavailable.");
      await audit(
        tx,
        user.id,
        a.revoke ? "token.revoke" : "token.issue",
        id,
        a.agent,
      );
      await notify(tx, id);
      return { token: a.revoke ? null : token };
    } else if (a.action === "run" || a.action === "plan") {
      const [agent] =
        await tx`select * from agents where id=${a.agent} and project=${id} and mode!='External'`;
      if (!agent) fail("Unknown agent.");
      if (a.action === "plan")
        return queue(tx, p, agent, user.id, undefined, a.sprint);
      return queue(
        tx,
        p,
        agent,
        user.id,
        await taskAt(tx, p, a.num, a.version),
        undefined,
        a.claim,
      );
    } else {
      const [r] =
        await tx`select * from runs where id=${a.run} and project=${id} for update`;
      if (!r || (r.sprint && !lead)) fail("Cannot review this proposal.", 403);
      if (a.version !== undefined && a.version !== r.version)
        fail("Proposal changed. Refresh before reviewing.");
      await decide(tx, p, r, user.id, a.action, a.selection, a.createChildren);
    }
    await notify(tx, id);
    return { ok: true };
  });
}
