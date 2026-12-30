import type { FastifyInstance } from "fastify";
import { z } from "zod";

const codes: Record<number, string> = {
  400: "INVALID_INPUT",
  401: "UNAUTHENTICATED",
  403: "FORBIDDEN",
  404: "NOT_FOUND",
  409: "CONFLICT",
  429: "RATE_LIMITED",
  502: "PROVIDER_ERROR",
};
export function fail(statusCode: number, message: string): never {
  throw Object.assign(new Error(message), { statusCode });
}
export function conflict(message: string, statusCode = 409): never {
  return fail(statusCode, message);
}
export function reject(message: string, statusCode = 400): never {
  return fail(statusCode, message);
}
export function registerErrors(app: FastifyInstance) {
  app.setErrorHandler((e, req, res) => {
    if (e instanceof z.ZodError)
      return res
        .code(400)
        .send({ code: "INVALID_INPUT", message: e.issues[0].message });
    const failure = e as {
      code?: string;
      statusCode?: number;
      message?: string;
      name?: string;
    };
    if (failure.code === "23505")
      return res.code(409).send({
        code: "CONFLICT",
        message: "Already registered or configured.",
      });
    if (!failure.statusCode)
      req.log.error(
        { code: failure.code, type: failure.name },
        "Request failed",
      );
    const status = failure.statusCode || 500;
    res.code(status).send({
      code:
        codes[status] ?? (status >= 500 ? "INTERNAL_ERROR" : "REQUEST_ERROR"),
      message: failure.statusCode ? failure.message : "Server error",
    });
  });
}
