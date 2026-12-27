import cookieParser from "cookie-parser";
import cors from "cors";
import express from "express";
import helmet from "helmet";
import { allowedOrigins } from "./config/env";
import { errorHandler, notFoundHandler } from "./middlewares/error-handler";
import { noStore } from "./middlewares/no-store";
import { requireAuth } from "./middlewares/require-auth";
import { authRoutes } from "./routes/auth.routes";
import { catalogRoutes } from "./routes/catalog.routes";
import { reportRoutes } from "./routes/report.routes";
import { projectRoutes } from "./routes/project.routes";
import { saldoRoutes } from "./routes/saldo.routes";
import { transactionRoutes } from "./routes/transaction.routes";

export function createApp() {
  const app = express();

  // The host terminates TLS upstream; rate limits must see the real client IP.
  app.set("trust proxy", 1);

  app.use(helmet());
  app.use(
    cors({
      origin: (origin, callback) => {
        // Requests without an Origin header (health checks, server-to-server) are allowed.
        callback(null, !origin || allowedOrigins.includes(origin) ? true : false);
      },
      credentials: true,
    }),
  );
  app.use(express.json({ limit: "1mb" }));
  app.use(cookieParser());
  app.use("/api", noStore);

  app.get("/api/health", (_req, res) => {
    res.json({ success: true, data: { status: "ok", time: new Date().toISOString() } });
  });
  app.use("/api/auth", authRoutes);

  // All data endpoints require a valid database-backed session.
  app.use("/api/saldos", requireAuth, saldoRoutes);
  app.use("/api/projects", requireAuth, projectRoutes);
  app.use("/api/projects/:projectId/catalogs", requireAuth, catalogRoutes);
  app.use("/api/transactions", requireAuth, transactionRoutes);
  app.use("/api/reports", requireAuth, reportRoutes);

  app.use(notFoundHandler);
  app.use(errorHandler);
  return app;
}
