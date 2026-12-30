import { ZodError } from "zod";
export const errorMessage = (e: unknown) =>
  e instanceof ZodError
    ? "The server returned incomplete or unexpected data. Please refresh."
    : e instanceof Error
      ? e.message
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
export async function api(
  path: string,
  data?: object,
  signal?: AbortSignal,
): Promise<unknown> {
  const response = await fetch(
    `/api/v1/${path}`,
    data
      ? {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(data),
        }
      : { signal },
  );
  if (
    response.status === 401 &&
    !path.startsWith("auth/") &&
    path !== "session"
  )
    location.reload();
  let result: unknown;
  try {
    result = await response.json();
  } catch (e) {
    if (signal?.aborted) throw e;
    throw new ApiError(
      response.status,
      "Unexpected response from the server.",
      "INVALID_RESPONSE",
    );
  }
  if (!response.ok) {
    const details = result && typeof result === "object" ? result : {};
    const message =
      "message" in details && typeof details.message === "string"
        ? details.message
        : "Request failed";
    const code =
      "code" in details && typeof details.code === "string"
        ? details.code
        : "REQUEST_ERROR";
    throw new ApiError(response.status, message, code);
  }
  return result;
}
