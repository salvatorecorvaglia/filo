import type { FastifyInstance, FastifyRequest } from "fastify";
import type postgres from "postgres";
import { accessChange } from "../../packages/contracts/api.ts";
import { type Authorization, lockManagement } from "./access.ts";
import { fail } from "./errors.ts";
import { audit } from "./security.ts";

export function registerManagement(
  app: FastifyInstance,
  db: postgres.Sql,
  auth: Authorization,
  route: string,
) {
  async function manager(req: FastifyRequest) {
    const context = await auth.access(req.params, req);
    if (!context.manage) fail(403, "administratorRequired");
    return context;
  }
  app.get(route, async (req) => {
    const { id, user } = await manager(req);
    const members =
      await db`select a.id,a.name,a.email,m.role from memberships m join accounts a on a.id=m.account where m.project=${id} and a.role='Member' order by a.name,a.id`;
    const invites =
      await db`select invite_id as id,role,expires::text from invites where project=${id} and expires>now() and (role!='Admin' or ${user.role === "Owner"}) order by invites.expires`;
    return { members, invites };
  });
  app.post(route, async (req) => {
    const { id, user, sessionHash } = await manager(req);
    const change = accessChange.parse(req.body);
    await db.begin(async (tx) => {
      await lockManagement(tx, id, user, sessionHash);
      if (change.action === "revoke") {
        const [invite] =
          await tx`delete from invites where project=${id} and invite_id=${change.id} and expires>now() and (role!='Admin' or ${user.role === "Owner"}) returning role`;
        if (!invite) fail(404, "invalidInvitation");
        await audit(
          tx,
          user.id,
          `invite.revoked.${invite.role}`,
          id,
          change.id,
        );
        return;
      }
      const match = tx`project=${id} and account=${change.id} and role=${change.previous} and exists(select from accounts where id=${change.id} and role='Member')`;
      const changed =
        change.role === null
          ? await tx`delete from memberships where ${match} returning account`
          : await tx`update memberships set role=${change.role} where ${match} returning account`;
      if (!changed.length) fail(409, "membershipChanged");
      if (
        !change.role ||
        change.role === "Viewer" ||
        change.role === "Commenter"
      )
        await tx`update tasks set assignee=null,version=version+1 where project=${id} and assignee=${change.id}`;
      await audit(
        tx,
        user.id,
        `member.${change.previous}.${change.role ?? "removed"}`,
        id,
        change.id,
      );
      await tx`select pg_notify('filo_board',${`access:${change.id}`})`;
      await tx`select pg_notify('filo_board',${id})`;
    });
    return { ok: true };
  });
}
