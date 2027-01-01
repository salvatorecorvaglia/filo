import { z } from "zod";
import { tabStore } from "../storage.ts";

// Never write task or comment content to browser storage. In non-secure
// contexts without SubtleCrypto, retain retries only in this page's memory.
const memory = new Map<string, string>();
const record = z.object({ key: z.uuid(), expires: z.number() });
export async function beginOperation(
  user: string,
  endpoint: string,
  payload: object,
) {
  const input = JSON.stringify([user, endpoint, payload]);
  const subtle = crypto.subtle;
  const index = subtle
    ? "operation:" +
      Array.from(
        new Uint8Array(
          await subtle.digest("SHA-256", new TextEncoder().encode(input)),
        ),
        (b) => b.toString(16).padStart(2, "0"),
      ).join("")
    : input;

  const read = () => (subtle ? tabStore.getItem(index) : memory.get(index));
  const raw = read();
  if (raw) {
    try {
      const saved = record.parse(JSON.parse(raw));
      if (saved.expires > Date.now()) return operation(saved.key, raw);
    } catch {
      /* Ignore invalid local state. */
    }
  }
  const key = operationId();
  const value = JSON.stringify({ key, expires: Date.now() + 86400000 });
  if (subtle) tabStore.setItem(index, value);
  else memory.set(index, value);
  return operation(key, value);
  function operation(key: string, value: string) {
    return {
      key,
      finish() {
        if (read() !== value) return;
        if (subtle) tabStore.removeItem(index);
        else memory.delete(index);
      },
    };
  }
}

// getRandomValues also works on HTTP development hosts without randomUUID.
function operationId() {
  const bytes = crypto.getRandomValues(new Uint8Array(16));
  bytes[6] = (bytes[6] & 15) | 64;
  bytes[8] = (bytes[8] & 63) | 128;
  return Array.from(
    bytes,
    (byte, i) =>
      ([4, 6, 8, 10].includes(i) ? "-" : "") +
      byte.toString(16).padStart(2, "0"),
  ).join("");
}
