import { setTimeout as delay } from "node:timers/promises";

for (let attempt = 1; ; attempt++) {
  try {
    const response = await fetch("http://127.0.0.1:3000/ready", {
      signal: AbortSignal.timeout(1000),
    });
    if (response.ok && (await response.json()).ok) break;
  } catch (error) {
    if (attempt === 40) throw error;
  }
  if (attempt === 40) throw Error("Filo readiness timed out");
  await delay(250);
}
