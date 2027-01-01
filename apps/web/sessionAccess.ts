import type { Session } from "../../packages/contracts/api.ts";

type Project = NonNullable<Session["projects"]>[number];

// Recovery must preserve every previous grant. A live refresh only needs
// the active project, so unrelated membership updates can keep drafts open.
export function retainsAccess(
  previous: Session | undefined,
  next: Session,
  required: readonly Project[],
) {
  if (
    !previous?.user ||
    !next.user ||
    previous.user.id !== next.user.id ||
    previous.user.role !== next.user.role
  )
    return false;
  const roles = new Map(next.projects.map((p) => [p.id, p.role]));
  return required.every((p) => roles.get(p.id) === p.role);
}
