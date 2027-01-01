import websocket from "@fastify/websocket";
import type { FastifyInstance } from "fastify";
import type postgres from "postgres";
import type { Authorization } from "./access.ts";
import { fail } from "./errors.ts";
export async function registerRealtime(
  app: FastifyInstance,
  db: postgres.Sql,
  { access }: Authorization,
  origin: string,
  route: string,
) {
  await app.register(websocket, { options: { maxPayload: 4096 } });
  const accounts = new WeakMap<object, string>();
  const checks = new Map<string, Set<() => void>>();
  const listeners = new Map<string, Set<() => void>>();
  const { unlisten } = await db.listen(
    "filo_board",
    (id) => {
      if (id.startsWith("access:")) {
        checks.get(id.slice(7))?.forEach((check) => {
          check();
        });
        return;
      }
      listeners.get(id)?.forEach((send) => {
        send();
      });
    },
    () => {
      listeners.forEach((set) => {
        set.forEach((send) => {
          send();
        });
      });
    },
  );
  app.addHook("onClose", async () => {
    await unlisten();
  });
  app.get(
    `${route}/live`,
    {
      websocket: true,
      preValidation: async (req) => {
        if (req.headers.origin !== origin) fail(403, "invalidOrigin");
        const context = await access(req.params, req.cookies.sid);
        accounts.set(req, context.user.id);
      },
    },
    (socket, req) => {
      const { id } = req.params as { id: string };
      const group = listeners.get(id) ?? new Set();
      listeners.set(id, group);
      const send = (message = "refresh") => {
        if (socket.readyState !== 1) return;
        if (socket.bufferedAmount >= 65536) {
          req.log.warn(
            { bufferedBytes: socket.bufferedAmount },
            "Closing slow board connection",
          );
          socket.terminate();
          return;
        }
        socket.send(message);
      };
      let alive = true,
        checking = false;
      socket.on("pong", () => {
        alive = true;
      });
      socket.on("message", () => socket.close(1008));
      socket.on("error", () => socket.terminate());
      const account = accounts.get(req);
      const recheck = () => {
        void access(req.params, req.cookies.sid)
          .then(() => {
            send("catalog");
          })
          .catch(() => socket.close(4001, "Access changed"));
      };
      if (account) {
        const clients = checks.get(account) ?? new Set();
        clients.add(recheck);
        checks.set(account, clients);
      }
      group.add(send);
      req.log.debug({ connections: group.size }, "Board connection opened");
      const timer = setInterval(async () => {
        if (checking || socket.readyState !== 1) return;
        checking = true;
        try {
          if (!alive) {
            socket.terminate();
            return;
          }
          alive = false;
          await access(req.params, req.cookies.sid);
          if (socket.readyState === 1) socket.ping();
        } catch {
          socket.close(4001, "Access changed");
        } finally {
          checking = false;
        }
      }, 30000);
      socket.once("close", (code) => {
        clearInterval(timer);
        if (account) {
          const clients = checks.get(account);
          clients?.delete(recheck);
          if (!clients?.size) checks.delete(account);
        }
        group.delete(send);
        if (!group.size) listeners.delete(id);
        req.log.debug(
          { code, connections: group.size },
          "Board connection closed",
        );
      });
      send("ready");
    },
  );
}
