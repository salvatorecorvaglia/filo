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
  async function current(token?: string): Promise<Account | undefined> {
    const [user] = await db<
      Account[]
    >`select id,name,email,role from accounts join sessions on account=id where token=${digest(token)} and expires>now()`;
    return user;
  }
  async function access(params: unknown, token?: string, write = false) {
    const user = await current(token);
    if (!user) fail(401, "Sign in again");
    const { id } = z.object({ id: z.uuid() }).parse(params);
    const administrator = admin(user.role);
    let lead = administrator;
    if (!administrator) {
      const [member] =
        await db`select role from memberships where project=${id} and account=${user.id}`;
      if (!member || (write && member.role === "Viewer"))
        fail(403, "Access denied");
      lead = member.role === "Lead";
    }
    return { id, user, admin: administrator, lead };
  }

  return { access, current };
}
export type Authorization = ReturnType<typeof authorization>;
export type ProjectAccess = Awaited<ReturnType<Authorization["access"]>>;
