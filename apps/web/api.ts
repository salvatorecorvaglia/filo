import { ZodError } from "zod";
import {
  apiError,
  type Session,
  session,
} from "../../packages/contracts/api.ts";
import { messages } from "../../packages/contracts/errors.ts";
import i18n from "./i18n.ts";
import { stageLabel } from "./labels.ts";

// Legacy responses have only a message.
const serverErrors = new Map(
  Object.entries(messages).map(([id, text]) => [String(text), id]),
);
function translateServerError(message: string) {
  const key = serverErrors.get(message);
  if (key) return i18n.t(`errors.server.${key}`);
  let match = message.match(/^(.+) is at its WIP limit \((\d+)\)\.$/);
  if (match)
    return i18n.t("errors.server.wipLimit", {
      name: stageLabel({ id: match[1], name: match[1] }, i18n.t),
      limit: match[2],
    });
  match = message.match(/^Provide choices for (.*)$/);
  if (match) return i18n.t("errors.server.provideChoices", { name: match[1] });
  match = message.match(/^(.+) is required\.$/);
  if (match) return i18n.t("errors.server.fieldRequired", { name: match[1] });
  match = message.match(/^Invalid value for (.*)$/);
  if (match) return i18n.t("errors.server.invalidValueFor", { name: match[1] });
  return message;
}

export const errorMessage = (e: unknown) =>
  e instanceof ZodError
    ? i18n.t("errors.unexpectedData")
    : e instanceof Error
      ? translateServerError(e.message)
      : String(e);

export class ApiError extends Error {
  readonly code: string;
  readonly status: number;
  constructor(status: number, message: string, code: string) {
    super(message);
    this.status = status;
    this.code = code;
  }
}
let invalidated = false;
let generation = 0;
const listeners = new Set<() => void>();
export const sessionBlocked = () => invalidated;
export function observeSession(listener: () => void) {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}
function setBlocked(value: boolean) {
  invalidated = value;
  generation++;
  for (const listener of listeners) listener();
}
export async function recoverSession(previous: Session | undefined) {
  const attempt = generation;
  const next = session.parse(
    await request("session", undefined, AbortSignal.timeout(15000)),
  );
  if (attempt !== generation) return;
  if (
    !previous?.user ||
    !next.user ||
    previous.user.id !== next.user.id ||
    previous.user.role !== next.user.role ||
    previous.projects.some(
      (p) => !next.projects.some((n) => n.id === p.id && n.role === p.role),
    )
  ) {
    location.reload();
    return;
  }
  setBlocked(false);
  window.dispatchEvent(new Event("focus"));
}
const sessions =
  typeof window !== "undefined" && typeof BroadcastChannel !== "undefined"
    ? new BroadcastChannel("filo-session")
    : null;
export function invalidate() {
  if (invalidated) {
    generation++;
    return;
  }
  setBlocked(true);
  location.reload();
}
sessions?.addEventListener("message", invalidate);
export function notifySessionChange() {
  sessions?.postMessage("changed");
}
export async function api(
  path: string,
  data?: object,
  signal?: AbortSignal,
  operation?: string,
): Promise<unknown> {
  if (invalidated) throw Error(i18n.t("errors.server.signInAgain"));
  const timeout = AbortSignal.timeout(data ? 30000 : 15000);
  const bounded = signal ? AbortSignal.any([signal, timeout]) : timeout;
  try {
    const started = generation;
    const result = await request(path, data, bounded, operation);
    if (started !== generation)
      throw Error(i18n.t("errors.server.signInAgain"));
    return result;
  } catch (e) {
    if (bounded.reason?.name === "TimeoutError")
      throw Error(i18n.t(data ? "errors.writeTimeout" : "errors.readTimeout"));
    throw e;
  }
}
async function request(
  path: string,
  data: object | undefined,
  signal: AbortSignal,
  operation?: string,
) {
  const response = await fetch(
    `/api/v1/${path}`,
    data
      ? {
          method: "POST",
          signal,
          headers: {
            "Content-Type": "application/json",
            ...(operation ? { "Idempotency-Key": operation } : {}),
          },
          body: JSON.stringify(data),
        }
      : { signal },
  );
  if (
    (response.status === 401 ||
      (response.status === 403 && !data && /^projects\/[^/?]+\?/.test(path))) &&
    !path.startsWith("auth/") &&
    path !== "session"
  )
    invalidate();
  let result: unknown;
  try {
    result = await response.json();
  } catch (e) {
    if (signal?.aborted) throw e;
    throw new ApiError(
      response.status,
      i18n.t("errors.unexpectedResponse"),
      "INVALID_RESPONSE",
    );
  }
  if (!response.ok) throw responseError(response.status, result);
  return result;
}
function responseError(status: number, result: unknown) {
  const parsed = apiError.safeParse(result);
  if (
    parsed.success &&
    parsed.data.id &&
    Object.hasOwn(messages, parsed.data.id)
  ) {
    const { id, params, code } = parsed.data;
    const name =
      id === "wipLimit" && params
        ? stageLabel({ id: params.name, name: params.name }, i18n.t)
        : params?.name;
    return new ApiError(
      status,
      i18n.t(`errors.server.${id}`, { ...params, name }),
      code,
    );
  }
  const details = result && typeof result === "object" ? result : {};
  const message =
    "message" in details && typeof details.message === "string"
      ? translateServerError(details.message)
      : i18n.t("errors.requestFailed");
  const code =
    "code" in details && typeof details.code === "string"
      ? details.code
      : "REQUEST_ERROR";
  return new ApiError(status, message, code);
}
