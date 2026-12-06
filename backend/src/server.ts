import { createApp } from "./app";
import { env } from "./config/env";
import { prisma } from "./config/prisma";

const app = createApp();

async function bootstrap() {
  try {
    await prisma.$queryRaw`SELECT 1`;
    const database = new URL(env.DATABASE_URL).pathname.replace(/^\//, "") || "unknown";
    console.log(`PostgreSQL connected: ${database}`);
  } catch (error) {
    console.error("PostgreSQL connection failed:", error);
    process.exit(1);
  }

  app.listen(env.PORT, () => {
    console.log(`TrackingSaldo API listening on http://localhost:${env.PORT}`);
  });
}

void bootstrap();
