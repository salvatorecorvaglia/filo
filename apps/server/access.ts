import { createHash } from "node:crypto";
import type postgres from "postgres";
import { z } from "zod";
import { fail } from "./errors.ts";
export const digest = (token = "") =>
  createHash("sha256").update(token).digest("hex");
export const admin = (role: string) => role === "Owner" || role === "Admin";

type Account = {
  id: string;
  name: string;
  email: string;
  role: "Owner" | "Admin" | "Member";
};
export function authorization(db: postgres.Sql) {
  const reads = new WeakMap<object, Promise<Account | undefined>>();
  type Session = string | { method: string; cookies: { sid?: string } };
  function current(session?: Session) {
    if (!session || typeof session === "string") return lookup(session);
    if (session.method !== "GET") return lookup(session.cookies.sid);
    const result = reads.get(session) ?? lookup(session.cookies.sid);
    reads.set(session, result);
    return result;
  }
  async function lookup(token?: string): Promise<Account | undefined> {
    const [user] = await db<
      Account[]
    >`select id,name,email,role from accounts join sessions on account=id where token=${digest(token)} and expires>now()`;
    return user;
  }
  async function access(params: unknown, token?: Session, write = false) {
    const user = await current(token);
    if (!user) fail(401, "signInAgain");
    const { id } = z.object({ id: z.uuid() }).parse(params);
    const administrator = admin(user.role);
    let lead = administrator;
    let role = "Lead";
    if (!administrator) {
      const [member] =
        await db`select role from memberships where project=${id} and account=${user.id}`;
      if (!member || (write && member.role === "Viewer"))
        fail(403, "accessDenied");
      role = member.role;
      lead = role === "Lead";
    }
    return { id, user, admin: administrator, lead, role };
  }

  return { access, current };
}
export type Authorization = ReturnType<typeof authorization>;
export type ProjectAccess = Awaited<ReturnType<Authorization["access"]>>;

// Recheck permissions after acquiring the project lock, in case the request
// waited behind a membership change.
export async function checkWriter(
  tx: postgres.TransactionSql,
  id: string,
  user: Account,
  lead = false,
) {
  if (admin(user.role)) return;
  const [member] =
    await tx`select role from memberships where project=${id} and account=${user.id}`;
  if (!member || member.role === "Viewer" || (lead && member.role !== "Lead"))
    fail(403, "accessDenied");
}
