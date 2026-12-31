import type { FastifyInstance } from "fastify";
import { z } from "zod";
import {
  type ErrorId,
  type ErrorParams,
  messages,
} from "../../packages/contracts/errors.ts";

const codes: Record<number, string> = {
  400: "INVALID_INPUT",
  401: "UNAUTHENTICATED",
  403: "FORBIDDEN",
  404: "NOT_FOUND",
  409: "CONFLICT",
  429: "RATE_LIMITED",
  502: "PROVIDER_ERROR",
};
class DomainError extends Error {
  readonly statusCode: number;
  readonly id: ErrorId;
  readonly params?: ErrorParams;
  constructor(statusCode: number, id: ErrorId, params?: ErrorParams) {
    super(
      messages[id].replace(/{{(name|limit)}}/g, (_, key: keyof ErrorParams) =>
        String(params?.[key]),
      ),
    );
    this.statusCode = statusCode;
    this.id = id;
    this.params = params;
  }
}
export function fail<K extends ErrorId>(
  status: number,
  id: K,
  ...args: (typeof messages)[K] extends `${string}{{limit}}${string}`
    ? [params: Required<ErrorParams>]
    : (typeof messages)[K] extends `${string}{{name}}${string}`
      ? [params: ErrorParams]
      : []
): never {
  throw new DomainError(status, id, args[0]);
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
        id: "alreadyRegistered",
        message: messages.alreadyRegistered,
      });
    if (!failure.statusCode)
      req.log.error(
        { code: failure.code, type: failure.name },
        "Request failed",
      );
    const status = failure.statusCode || 500;
    return res.code(status).send({
      code:
        codes[status] ?? (status >= 500 ? "INTERNAL_ERROR" : "REQUEST_ERROR"),
      ...(e instanceof DomainError ? { id: e.id, params: e.params } : {}),
      message: failure.statusCode ? failure.message : messages.serverError,
    });
  });
}
