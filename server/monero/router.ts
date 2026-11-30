import express, { type RequestHandler } from "express";
import { z } from "zod";
import { MoneroError } from "./rpc";
import type { MoneroService } from "./service";

export const moneroLocalHost: RequestHandler = (req, res, next) => {
  const host = `127.0.0.1:${req.socket.localPort}`;
  if (
    req.headers.host !== host ||
    !["127.0.0.1", "::ffff:127.0.0.1"].includes(req.socket.remoteAddress ?? "")
  ) {
    res
      .status(403)
      .json({ error: "Open this companion directly on 127.0.0.1" });
    return;
  }
  next();
};
/** Mounted only by the loopback companion, never the public app or serverless entry. */
export function moneroRouter(service: MoneroService) {
  const router = express.Router();
  router.use(moneroLocalHost);
  router.use((req, res, next) => {
    res.setHeader("Cache-Control", "no-store");
    res.setHeader("Referrer-Policy", "no-referrer");
    if (
      req.method !== "POST" ||
      req.headers.origin !== `http://127.0.0.1:${req.socket.localPort}` ||
      req.get("x-hylsia-monero") !== "1" ||
      !req.is("application/json") ||
      (req.get("sec-fetch-site") && req.get("sec-fetch-site") !== "same-origin")
    ) {
      res
        .status(403)
        .json({ error: "Use the local Monero workspace on this origin" });
      return;
    }
    next();
  });
  router.use(express.json({ limit: "4kb", strict: true }));
  const empty = z.object({}).strict();
  const routes: Record<
    string,
    (token: string, body: unknown) => Promise<unknown> | unknown
  > = {
    connect: (_token, body) => {
      empty.parse(body);
      return service.connect();
    },
    disconnect: (token, body) => {
      empty.parse(body);
      return service.disconnect(token);
    },
    snapshot: (token, body) => {
      empty.parse(body);
      return service.snapshot(token);
    },
    receive: (token, body) => {
      empty.parse(body);
      return service.receive(token);
    },
    history: (token, body) => {
      empty.parse(body);
      return service.history(token);
    },
    prepare: (token, body) => service.prepare(token, body),
    cancel: (token, body) => service.cancel(token, body),
    confirm: (token, body) => service.send(token, body),
    rebroadcast: (token, body) => service.send(token, body, true),
    reconcile: (token, body) => service.reconcile(token, body),
  };
  for (const [name, handler] of Object.entries(routes)) {
    router.post(`/${name}`, async (req, res) => {
      const token = req.get("x-hylsia-monero-session") ?? "";
      if (name !== "connect" && !/^[a-f0-9]{64}$/.test(token)) {
        res
          .status(401)
          .json({ error: "Connect the local Monero wallet first" });
        return;
      }
      try {
        res.json(
          await service.exclusive(() =>
            Promise.resolve(handler(token, req.body))
          )
        );
      } catch (error) {
        res
          .status(
            error instanceof MoneroError
              ? error.status
              : error instanceof z.ZodError
                ? 400
                : 503
          )
          .json({
            error:
              error instanceof MoneroError
                ? error.message
                : "Invalid Monero request or unavailable wallet response",
          });
      }
    });
  }
  router.use((_req, res) =>
    res.status(404).json({ error: "Unknown Monero operation" })
  );
  router.use(
    (
      err: unknown,
      _req: express.Request,
      res: express.Response,
      _next: express.NextFunction
    ) => {
      res.status(400).json({ error: "Invalid Monero request body" });
    }
  );
  return router;
}
