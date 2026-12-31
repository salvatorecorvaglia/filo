import { argon2, randomBytes, timingSafeEqual } from "node:crypto";

function hash(message: string, nonce: Buffer) {
  return new Promise<Buffer>((ok, reject) =>
    argon2(
      "argon2id",
      {
        message,
        nonce,
        memory: 19456,
        passes: 2,
        parallelism: 1,
        tagLength: 32,
      },
      (e, b) => (e ? reject(e) : ok(b)),
    ),
  );
}

export async function encodePassword(password: string) {
  const salt = randomBytes(16);
  return `${salt.toString("hex")}:${(await hash(password, salt)).toString("hex")}`;
}
export async function verifyPassword(password: string, encoded?: string) {
  // Always perform the same work for absent accounts.
  const [salt, value] = (encoded || "00000000000000000000000000000000:").split(
    ":",
  );
  const actual = await hash(password, Buffer.from(salt, "hex"));
  const expected = Buffer.from(value ?? "", "hex");
  return actual.length === expected.length && timingSafeEqual(actual, expected);
}
