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
    "7460611653b63be5e4c1d49845ae36144cdc42ff333138add5e9e4eba530770c",
    "d0c373bf18acee207e0183828f064b536851c7f7b2400ca590d3fd44c9cbffdd",
    "0901ad7b8ef808fa99896cdc058a20f3f1849718e954e42bc064cae5e1cb72e1",
    "fc9f61ba61f0a5befc39f782933fd89b06c695df0e25566d4e170914e4da33eb",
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
