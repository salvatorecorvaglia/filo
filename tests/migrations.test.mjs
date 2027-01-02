import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { readdir, readFile } from "node:fs/promises";
import test from "node:test";
import { version } from "../apps/server/migrations.ts";

test("SQL migrations are contiguous and historical files are unchanged", async () => {
  const dir = "packages/database";
  const files = (await readdir(dir)).filter((f) => f.endsWith(".sql")).sort();
  assert.deepEqual(
    files,
    Array.from(
      { length: version },
      (_, i) => `${String(i + 1).padStart(3, "0")}.sql`,
    ),
  );
  const hashes = [
    "c39cfe5a01719bcd20435856eeb5e6b4c12f442af3f6dc577fdca174486e5e49",
    "e307eb90744405becb89212979f018c7c0592a596ce05931917daf1438243009",
    "084fa9844c0e9715f8e996c99645f593eeb3012af75bf53ffe1bbe377824e363",
    "3ee58cd75fab8d92c737a636a1a64b2555657f22e98baf423f5d5f92e3db7591",
    "bfa50dec16d96fe42309ab4618ac86923f7e4278679201c50be0ebc01163f260",
    "f3189667eaab11d7aa971299ceaa75773f29ef40185ce908f39936535bbc984e",
    "9800c2ff09fa6b9a42a03cbde081b0bd11edaf611ae31a0e51a6518b012527ba",
    "c642944844c7f253a45eba7f78350a4d3b66ab3cf1d6f992a16df21043e77620",
    "91c558e859c9664be7aea341b453f1206d94f66dcb58ea7769f87efb5abdec27",
    "208d2cabdff11a14f3374f44a67a3f07ec5c6b871529f96dc2818dc56a33cb59",
    "a932b2b5406292a892f87fabb3aadceca1c54c9611e9f333dd6450bb4e618e00",
    "c4b4fefb2f821baeddec00f8235a2b0107ad6ec83757a0afd02942b60103c32e",
  ];
  for (const [i, hash] of hashes.entries())
    assert.equal(
      createHash("sha256")
        .update(await readFile(`${dir}/${files[i]}`))
        .digest("hex"),
      hash,
      files[i],
    );
});
