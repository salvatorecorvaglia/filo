import { createCipheriv, createDecipheriv, randomBytes } from "node:crypto";
import type postgres from "postgres";
import { z } from "zod";
import { config, providerAllowed } from "./config.ts";
export function fail(message: string, statusCode = 409): never {
  throw Object.assign(Error(message), { statusCode });
}
export const provider = z.strictObject({
  endpoint: z
    .url({ protocol: /^https?$/ })
    .refine((value) => {
      if (!URL.canParse(value)) return false;
      const u = new URL(value);
      return !u.username && !u.password && !u.search && !u.hash;
    }, "Use a base URL without credentials or query parameters")
    .refine(
      (v) => providerAllowed(v),
      "Use HTTPS or configure HTTP_PROVIDER_ORIGINS.",
    ),
  model: z.string().trim().min(1).max(160),
  removeKey: z.boolean().default(false),
  key: z.string().max(4096).default(""),
  timeout: z.int().min(3).max(180),
  workers: z.int().min(1).max(8),
  retries: z.int().min(0).max(3),
});
function key() {
  const secret = config.masterKey ?? "";
  if (!/^[a-f0-9]{64}$/i.test(secret))
    fail(
      "Set FILO_MASTER_KEY to 32 random bytes in hex before using provider keys.",
    );
  return Buffer.from(secret, "hex");
}
export function encrypt(value: string) {
  if (!value) return null;
  const iv = randomBytes(12);
  const cipher = createCipheriv("aes-256-gcm", key(), iv);
  return Buffer.concat([
    iv,
    cipher.update(value, "utf8"),
    cipher.final(),
    cipher.getAuthTag(),
  ]).toString("base64");
}
function decrypt(secret: string) {
  const buf = Buffer.from(secret, "base64");
  const cipher = createDecipheriv("aes-256-gcm", key(), buf.subarray(0, 12));
  cipher.setAuthTag(buf.subarray(-16));
  return Buffer.concat([
    cipher.update(buf.subarray(12, -16)),
    cipher.final(),
  ]).toString("utf8");
}
export async function chat(
  p: postgres.Row,
  system: string,
  context: unknown,
  signal?: AbortSignal,
) {
  if (!providerAllowed(p.endpoint))
    fail("Provider origin requires HTTPS or explicit authorization.");
  const headers: Record<string, string> = {
    "Content-Type": "application/json",
  };
  if (p.secret) headers.Authorization = `Bearer ${decrypt(p.secret)}`;
  const timeout = AbortSignal.timeout(p.timeout * 1000);
  const response = await fetch(
    `${p.endpoint.replace(/\/+$/, "")}/chat/completions`,
    {
      method: "POST",
      redirect: "error",
      headers,
      signal: signal ? AbortSignal.any([signal, timeout]) : timeout,
      body: JSON.stringify({
        model: p.model,
        messages: [
          { role: "system", content: system },
          { role: "user", content: JSON.stringify(context) },
        ],
        max_tokens: 2400,
      }),
    },
  );
  if (!response.ok) {
    await response.body?.cancel();
    throw Error(`Provider HTTP ${response.status}`);
  }
  const reader = response.body?.getReader();
  if (!reader) throw Error("Missing response body");
  let size = 0;
  const chunks = [];
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    size += value.length;
    if (size > 512000) {
      await reader.cancel();
      throw Error("Oversize response");
    }
    chunks.push(value);
  }
  const data = JSON.parse(Buffer.concat(chunks).toString());
  const value = z.string().min(1).parse(data.choices?.[0]?.message?.content);
  return {
    value,
    tokens:
      z.int().nonnegative().safeParse(data.usage?.total_tokens).data ?? null,
  };
}
