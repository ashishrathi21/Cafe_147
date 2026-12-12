import { Server } from "socket.io";
import { env } from "../config/env.js";
import { findActiveUser } from "../services/auth.service.js";
import { verifyAuthToken } from "../utils/jwt.js";

const STAFF_ROOM = "staff";

let io = null;

function parseCookies(header = "") {
  const cookies = {};
  for (const part of String(header).split(";")) {
    const separator = part.indexOf("=");
    if (separator === -1) continue;
    const key = part.slice(0, separator).trim();
    if (!key) continue;
    try {
      cookies[key] = decodeURIComponent(part.slice(separator + 1).trim());
    } catch {
      cookies[key] = part.slice(separator + 1).trim();
    }
  }
  return cookies;
}

export function initRealtime(httpServer) {
  io = new Server(httpServer, {
    cors: { origin: env.CLIENT_ORIGIN, credentials: true },
    path: "/socket.io",
  });

  io.use(async (socket, next) => {
    try {
      const cookies = parseCookies(socket.handshake.headers.cookie);
      const token = cookies[env.COOKIE_NAME];
      if (!token) {
        next(new Error("Authentication required"));
        return;
      }
      const claims = verifyAuthToken(token);
      const user = await findActiveUser(claims.sub);
      socket.data.user = { id: user.id, name: user.name, role: user.role };
      next();
    } catch {
      next(new Error("Authentication required"));
    }
  });

  io.on("connection", (socket) => {
    socket.join(STAFF_ROOM);
  });

  return io;
}

export function emitRealtime(event, payload) {
  if (!io) return;
  io.to(STAFF_ROOM).emit(event, payload);
}

export function closeRealtime() {
  return new Promise((resolve) => {
    if (!io) {
      resolve();
      return;
    }
    io.close(() => {
      io = null;
      resolve();
    });
  });
}
