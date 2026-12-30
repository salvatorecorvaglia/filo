import postgres from "postgres";
import { migrate } from "./migrations.ts";

const db = postgres({ max: 1 });
try {
  const recovery = process.env.FILO_RECOVERY === "1";
  if (!recovery && !process.env.APP_DB_PASSWORD)
    throw Error("Missing APP_DB_PASSWORD");
  await migrate(db, process.env.APP_DB_PASSWORD, recovery);
  console.log("Filo migrations complete");
} finally {
  await db.end();
}
