import { randomBytes } from "node:crypto";
import type { FastifyInstance } from "fastify";
import type postgres from "postgres";
import { invitation } from "../../packages/contracts/api.ts";
import { type Authorization, digest, lockManagement } from "./access.ts";
import { fail } from "./errors.ts";
import { audit } from "./security.ts";
export function registerInvitations(
  app: FastifyInstance,
  db: postgres.Sql,
  auth: Authorization,
  origin: string,
) {
  app.post("/api/v1/invites", async (req) => {
    const user = await auth.current(req.cookies.sid);
    if (!user) fail(403, "administratorRequired");
    const { project, role } = invitation.parse(req.body);
    const context = await auth.access({ id: project }, req);
    if (!context.manage) fail(403, "administratorRequired");
    if (role === "Admin" && user.role !== "Owner") fail(403, "ownerRequired");
    if (!(await db`select 1 from projects where id=${project}`).length)
      fail(404, "unknownProject");
    const token = randomBytes(32).toString("hex");
    await db.begin(async (tx) => {
      await lockManagement(tx, project, user, digest(req.cookies.sid));
      const [invite] =
        await tx`insert into invites(token,project,role) values(${digest(token)},${project},${role}) returning invite_id`;
      await audit(tx, user.id, `invite.${role}`, project, invite.invite_id);
    });
    return { link: `${origin}/#invite=${token}` };
  });
}
