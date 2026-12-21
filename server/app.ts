import cookieParser from "cookie-parser";
import cors from "cors";
import express, { type Express } from "express";
import { pinoHttp } from "pino-http";
import { getConfiguredAppBaseUrl, getSessionSecret } from "./lib/config.ts";
import { logger } from "./lib/logger.ts";
import { csrfProtection } from "./lib/request-guards.ts";
import router from "./routes/index.ts";

export function createApiApp(): Express {
  const app: Express = express();

  app.set("trust proxy", 1);
  app.disable("x-powered-by");

  app.use(
    pinoHttp({
      logger,
      autoLogging: {
        ignore: (req) => !req.url?.startsWith("/api"),
      },
      serializers: {
        req(req) {
          return {
            id: req.id,
            method: req.method,
            url: req.url?.split("?")[0],
          };
        },
        res(res) {
          return {
            statusCode: res.statusCode,
          };
        },
      },
    }),
  );

  app.use((_req, res, next) => {
    res.setHeader("X-Content-Type-Options", "nosniff");
    res.setHeader("Referrer-Policy", "no-referrer");
    res.setHeader("Permissions-Policy", "camera=(), microphone=(), geolocation=()");
    next();
  });

  app.use(
    cors((req, callback) => {
      const origin = req.get("origin");
      if (!origin) {
        callback(null, { origin: false });
        return;
      }
      try {
        const parsedOrigin = new URL(origin);
        const configuredBase = getConfiguredAppBaseUrl();
        const allowedHosts = new Set<string>();
        if (configuredBase) {
          allowedHosts.add(new URL(configuredBase).host.toLowerCase());
        }
        const forwardedHost = req.get("x-forwarded-host")?.split(",")[0]?.trim();
        const rawHost = req.get("host")?.trim();
        if (forwardedHost) allowedHosts.add(forwardedHost.toLowerCase());
        if (rawHost) allowedHosts.add(rawHost.toLowerCase());

        const allowed =
          allowedHosts.has(parsedOrigin.host.toLowerCase()) ||
          parsedOrigin.hostname === "localhost" ||
          parsedOrigin.hostname === "127.0.0.1";
        callback(null, {
          origin: allowed,
          credentials: true,
          exposedHeaders: ["X-Session-Token"],
        });
      } catch {
        callback(null, { origin: false });
      }
    }),
  );

  // Storage PUT endpoint parses raw binary; JSON/urlencoded follow for all other /api routes
  app.use(express.json({ limit: "64kb", inflate: false }));
  app.use(
    express.urlencoded({
      extended: true,
      limit: "16kb",
      parameterLimit: 100,
      inflate: false,
    }),
  );
  app.use(cookieParser(getSessionSecret()));
  app.use(csrfProtection);

  app.use("/api", (_req, res, next) => {
    res.setHeader("Cache-Control", "no-store");
    next();
  });
  app.use("/api", router);

  app.use("/api", (_req, res) => {
    res.status(404).json({ error: "The requested resource was not found." });
  });

  app.use(
    (
      err: unknown,
      req: express.Request,
      res: express.Response,
      _next: express.NextFunction,
    ) => {
      const status =
        typeof err === "object" &&
        err !== null &&
        "status" in err &&
        typeof err.status === "number" &&
        err.status >= 400 &&
        err.status < 500
          ? err.status
          : 500;
      const errorName =
        err instanceof Error && err.name.length <= 80 ? err.name : "RequestError";
      req.log?.error({ errorName, status, err }, "Request failed");
      if (!res.headersSent) {
        res.status(status).json({
          error:
            status === 413
              ? "The request is too large."
              : status < 500
                ? "The request could not be processed."
                : "Something went wrong. Please try again.",
        });
      }
    },
  );

  return app;
}
