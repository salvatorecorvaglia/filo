import type { FastifyInstance } from "fastify";
import type postgres from "postgres";
import { sessionAction } from "../../packages/contracts/api.ts";
import { type Authorization, digest } from "./access.ts";
import { fail } from "./errors.ts";
import { encodePassword, verifyPassword } from "./password.ts";
import { audit } from "./security.ts";
export function registerSessions(
  app: FastifyInstance,
  db: postgres.Sql,
  { current }: Authorization,
  origin: string,
) {
  app.get("/api/v1/sessions", async (req) => {
    const user = await current(req.cookies.sid);
    if (!user) fail(401, "signInAgain");
    return db`select session_id as id,device,signed_in_at::text as "signedInAt",expires::text,token=${digest(req.cookies.sid)} as current from sessions where account=${user.id} and expires>now() order by sessions.expires desc`;
  });
  app.post(
    "/api/v1/sessions",
    { config: { rateLimit: { max: 15, timeWindow: 60000 } } },
    async (req, res) => {
      const user = await current(req.cookies.sid);
      if (!user) fail(401, "signInAgain");
      const command = sessionAction.parse(req.body);
      const logout = await db.begin(async (tx) => {
        const [account] =
          await tx`select password from accounts where id=${user.id} for update`;
        const [active] =
          await tx`select session_id from sessions where account=${user.id} and token=${digest(req.cookies.sid)} and expires>clock_timestamp()`;
        if (!active) fail(401, "signInAgain");
        if (command.action === "password") {
          if (!(await verifyPassword(command.current, account.password)))
            fail(400, "currentPasswordIncorrect");
          const encoded = await encodePassword(command.password);
          await tx`update accounts set password=${encoded} where id=${user.id}`;
        }
        if (command.action === "revoke") {
          const deleted =
            await tx`delete from sessions where account=${user.id} and session_id=${command.id} returning session_id`;
          if (!deleted.length) fail(404, "sessionUnavailable");
        } else await tx`delete from sessions where account=${user.id}`;
        await tx`select pg_notify('filo_board',${`access:${user.id}`})`;
        await audit(tx, user.id, `session.${command.action}`);
        return command.action !== "revoke" || active.session_id === command.id;
      });
      if (logout)
        res.clearCookie("sid", {
          path: "/",
          httpOnly: true,
          sameSite: "lax",
          secure: origin.startsWith("https:"),
        });
      return { logout };
    },
  );
}
