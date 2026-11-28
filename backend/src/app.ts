import cookieParser from "cookie-parser";
import cors from "cors";
import express from "express";
import helmet from "helmet";
import { allowedOrigins } from "./config/env";
import { errorHandler, notFoundHandler } from "./middlewares/error-handler";
import { catalogRoutes } from "./routes/catalog.routes";
import { reportRoutes } from "./routes/report.routes";
import { projectRoutes } from "./routes/project.routes";
import { transactionRoutes } from "./routes/transaction.routes";

export function createApp() {
  const app = express();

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

  app.get("/api/health", (_req, res) => {
    res.json({ success: true, data: { status: "ok", time: new Date().toISOString() } });
  });

  app.use("/api/projects", projectRoutes);
  app.use("/api/projects/:projectId/catalogs", catalogRoutes);
  app.use("/api/transactions", transactionRoutes);
  app.use("/api/reports", reportRoutes);

  app.use(notFoundHandler);
  app.use(errorHandler);
  return app;
}
