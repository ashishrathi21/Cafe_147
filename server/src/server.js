import { createServer } from "node:http";
import { app } from "./app.js";
import { prisma } from "./config/database.js";
import { env } from "./config/env.js";
import { initRealtime, closeRealtime } from "./realtime/socket.js";

const httpServer = createServer(app);
initRealtime(httpServer);

const server = httpServer.listen(env.PORT, () => {
  console.log(`Cafe 147 API listening on port ${env.PORT}`);
});

server.on("error", (error) => {
  console.error("Cafe 147 HTTP server error:", error);
  process.exitCode = 1;
  if (server.listening) void shutdown("HTTP server error");
});

let shutdownPromise;

function closeHttpServer() {
  if (!server.listening) return Promise.resolve();
  return new Promise((resolve, reject) => {
    server.close((error) => {
      if (error) reject(error);
      else resolve();
    });
  });
}

function shutdown(signal) {
  if (shutdownPromise) return shutdownPromise;
  console.log(`${signal} received; closing server`);

  shutdownPromise = (async () => {
    try {
      await closeRealtime();
      await closeHttpServer();
    } catch (error) {
      console.error("Failed to close Cafe 147 HTTP server:", error);
      process.exitCode = 1;
    }

    try {
      await prisma.$disconnect();
    } catch (error) {
      console.error("Failed to disconnect Prisma:", error);
      process.exitCode = 1;
    }
  })();

  return shutdownPromise;
}

process.on("SIGINT", () => {
  void shutdown("SIGINT");
});
process.on("SIGTERM", () => {
  void shutdown("SIGTERM");
});
