import type { FastifyInstance } from "fastify";
import type postgres from "postgres";
import { z } from "zod";

import {
  apiError,
  externalCommand,
  workList,
  workResponse,
} from "../../packages/contracts/api.ts";
import { digest as hash } from "./access.ts";
import { conflict as fail } from "./errors.ts";
import {
  activity,
  available,
  lock,
  notify,
  queue,
  submit,
  taskAt,
} from "./runs.ts";

const json = (schema: z.ZodType) => ({
  "application/json": { schema: z.toJSONSchema(schema) },
});
type Row = postgres.Row;
export function externalAPI(app: FastifyInstance, db: postgres.Sql) {
  app.get("/api/v1/agent/openapi.json", async () => ({
    openapi: "3.1.0",
    info: { title: "Filo external agent", version: "1.0.0" },
    components: {
      securitySchemes: { agentToken: { type: "http", scheme: "bearer" } },
    },
    security: [{ agentToken: [] }],
    paths: {
      "/api/v1/agent/work": {
        get: {
          summary: "List assigned and agent-ready tasks",
          responses: {
            "200": {
              content: json(workList),
              description:
                "Project, agent and eligible tasks including current versions and active run IDs",
            },
          },
        },
        post: {
          summary: "Claim, report progress or submit for review",
          requestBody: {
            required: true,
            content: {
              "application/json": {
                schema: z.toJSONSchema(externalCommand, { io: "input" }),
              },
            },
          },
          responses: {
            "200": {
              content: json(workResponse),
              description:
                "Claim returns id and version. Progress and submit return ok.",
            },
            "409": {
              content: json(apiError),
              description:
                "Refresh the task and check its version or availability.",
            },
          },
        },
      },
    },
  }));

  app.route({
    url: "/api/v1/agent/work",
    method: ["GET", "POST"],
    handler: async (req, res) => {
      res.header("Cache-Control", "no-store");
      const token = req.headers.authorization?.match(
        /^Bearer ([0-9a-f]{64})$/,
      )?.[1];
      if (!token) fail("Agent token required.", 401);
      const [found] =
        await db`select project from agents where enabled and (token_expires is null or token_expires>clock_timestamp()) and token_hash=${hash(token)}`;
      if (!found) fail("Invalid agent token.", 401);
      return db.begin(async (tx) => {
        const p = await lock(tx, found.project);
        const [agent] =
          await tx`select * from agents where enabled and (token_expires is null or token_expires>clock_timestamp()) and token_hash=${hash(token)} and project=${p.id}`;
        if (!agent) fail("Invalid agent token.", 401);
        await available(tx);
        await tx`update agents set token_last_used=now() where id=${agent.id} and (token_last_used is null or token_last_used<now()-interval '1 minute')`;
        if (req.method === "GET") {
          return {
            project: p.id,
            agent: agent.id,
            tasks:
              await tx`select t.num,title,description,status,t.version,r.id as run from tasks t left join runs r on r.project=t.project and r.num=t.num and r.agent=${agent.id} and r.state='working' where t.project=${p.id} and not complete and not archived and not exists(select 1 from runs pending where pending.project=t.project and pending.num=t.num and pending.state='review' and pending.version=t.version) and (t.assignee=${agent.id} or (assignee is null and status='Ready' and lower(labels)~'(^|,)[[:space:]]*agent-ready[[:space:]]*(,|$)')) order by position,num`,
          };
        }
        const a = externalCommand.parse(req.body);
        const [prior] =
          await tx`select response,payload_hash from agent_requests where agent=${agent.id} and request=${a.request}`;
        const fingerprint = hash(JSON.stringify(a));
        if (prior) {
          if (prior.payload_hash !== fingerprint)
            fail("Request ID already used. Refresh before retrying.");
          return prior.response;
        }
        let response: Row = { ok: true };
        if (a.action === "claim") {
          const task = await taskAt(tx, p, a.num, a.version);
          response = await queue(tx, p, agent, agent.id, task, undefined, true);
        } else {
          const [r] =
            await tx`select * from runs where agent=${agent.id} and id=${a.run} and state='working' for update`;
          if (!r) fail("Active run required.", 403);
          const t = await taskAt(tx, p, r.num, r.version);
          if (t.assignee !== agent.id) fail("Ownership changed.", 403);
          if (a.action === "progress") {
            await activity(tx, p.id, t.num, agent.id, a.text);
            await tx`update runs set updated=now() where id=${r.id}`;
            await notify(tx, p.id);
          } else await submit(tx, p, r, a.output);
        }
        await tx`insert into agent_requests(agent,request,response,payload_hash) values(${agent.id},${a.request},${tx.json(response)},${fingerprint})`;
        return response;
      });
    },
  });
}
