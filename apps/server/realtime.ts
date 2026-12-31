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
  const listeners = new Map<string, Set<() => void>>();
  const { unlisten } = await db.listen(
    "filo_board",
    (id) => {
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
        await access(req.params, req.cookies.sid);
      },
    },
    (socket, req) => {
      const { id } = req.params as { id: string };
      const group = listeners.get(id) ?? new Set();
      listeners.set(id, group);
      const send = () => {
        if (socket.readyState !== 1) return;
        if (socket.bufferedAmount >= 65536) {
          req.log.warn(
            { bufferedBytes: socket.bufferedAmount },
            "Closing slow board connection",
          );
          socket.terminate();
          return;
        }
        socket.send("refresh");
      };
      let alive = true,
        checking = false;
      socket.on("pong", () => {
        alive = true;
      });
      socket.on("message", () => socket.close(1008));
      socket.on("error", () => socket.terminate());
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
          socket.close();
        } finally {
          checking = false;
        }
      }, 30000);
      socket.once("close", (code) => {
        clearInterval(timer);
        group.delete(send);
        if (!group.size) listeners.delete(id);
        req.log.debug(
          { code, connections: group.size },
          "Board connection closed",
        );
      });
      send();
    },
  );
}
