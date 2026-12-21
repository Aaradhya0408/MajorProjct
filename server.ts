import "dotenv/config";
import fs from "node:fs";
import path from "node:path";
import express from "express";
import { createApiApp } from "./server/app.ts";
import { initializeDatabase } from "./server/db/init.ts";
import { logger } from "./server/lib/logger.ts";

async function startServer() {
  await initializeDatabase();

  const app = createApiApp();
  const isProduction = process.env.NODE_ENV === "production";
  const port = isProduction ? Number(process.env.PORT) || 3000 : 3000;

  if (!isProduction) {
    const { createServer: createViteServer } = await import("vite");
    const vite = await createViteServer({
      server: {
        middlewareMode: true,
        hmr: process.env.DISABLE_HMR !== "true",
      },
      appType: "spa",
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(process.cwd(), "dist");
    const indexPath = path.join(distDir, "index.html");
    app.use(express.static(distDir, { index: false }));
    app.get("*", (_req, res) => {
      if (fs.existsSync(indexPath)) {
        res.sendFile(indexPath);
      } else {
        res.status(404).send("Build artifacts not found. Run npm run build first.");
      }
    });
  }

  app.listen(port, "0.0.0.0", () => {
    logger.info({ port, mode: isProduction ? "production" : "development" }, "Tech Sponsor Network server listening");
  });
}

startServer().catch((err) => {
  console.error("Failed to start server:", err);
  process.exit(1);
});
