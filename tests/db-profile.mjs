// Test process only. Keep aggregate timings, never SQL text or parameters.
import { subscribe } from "node:diagnostics_channel";

const peaks = { leased: 0, waiting: 0 };
const queries = new Map();
subscribe("postgres:pool", ({ stats }) => {
  for (const field of Object.keys(peaks))
    peaks[field] = Math.max(peaks[field], stats[field]);
});
subscribe("tracing:postgres:query:asyncEnd", ({ query, sent, complete }) => {
  if (!query || sent == null || complete == null) return;
  const kind = /from projects .*for update/i.test(query)
    ? "projectLock"
    : /select comment_count/i.test(query)
      ? "tasks"
      : /from activity a/i.test(query)
        ? "activity"
        : "other";
  const durations = queries.get(kind) ?? [];
  durations.push(complete - sent);
  queries.set(kind, durations);
});
process.on("exit", () => {
  const profile = {
    ...peaks,
    rssMiB: Math.round(process.memoryUsage.rss() / 1048576),
  };
  for (const [kind, times] of queries) {
    times.sort((a, b) => a - b);
    profile[kind] = {
      count: times.length,
      p95Ms: +times[Math.ceil(times.length * 0.95) - 1].toFixed(2),
      maxMs: +times.at(-1).toFixed(2),
    };
  }
  console.log("Database profile", JSON.stringify(profile));
});
