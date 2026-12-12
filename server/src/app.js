import cookieParser from "cookie-parser";
import cors from "cors";
import express from "express";
import { env } from "./config/env.js";
import { errorHandler } from "./middleware/error-handler.js";
import { requireSameOrigin } from "./middleware/require-same-origin.js";
import { emitRealtime } from "./realtime/socket.js";
import authRoutes from "./routes/auth.routes.js";
import billsRoutes from "./routes/bills.routes.js";
import catalogRoutes from "./routes/catalog.routes.js";
import dashboardRoutes from "./routes/dashboard.routes.js";
import financeRoutes from "./routes/finance.routes.js";
import gamingRoutes from "./routes/gaming.routes.js";
import ordersRoutes from "./routes/orders.routes.js";
import publicRoutes from "./routes/public.routes.js";
import reportsRoutes from "./routes/reports.routes.js";
import settingsRoutes from "./routes/settings.routes.js";
import tablesRoutes from "./routes/tables.routes.js";
import usersRoutes from "./routes/users.routes.js";

export const app = express();

app.disable("x-powered-by");
app.use(
  cors({
    origin: env.CLIENT_ORIGIN,
    credentials: true,
    methods: ["GET", "POST", "PUT", "PATCH", "DELETE", "OPTIONS"],
  }),
);
app.use(express.json({ limit: "100kb" }));
app.use(cookieParser());
app.use(requireSameOrigin);

// Broadcast a generic change signal for every successful mutation so connected
// staff clients can refresh their views without a manual page reload.
app.use((req, res, next) => {
  if (
    req.method !== "GET" &&
    req.method !== "HEAD" &&
    req.method !== "OPTIONS"
  ) {
    res.on("finish", () => {
      if (res.statusCode < 400) {
        emitRealtime("data:changed", { method: req.method, path: req.path });
      }
    });
  }
  next();
});

app.get("/api/health", (req, res) => res.json({ status: "ok" }));
app.use("/api/public", publicRoutes);
app.use("/api/auth", authRoutes);
app.use("/api/dashboard", dashboardRoutes);
app.use("/api/users", usersRoutes);
app.use("/api/catalog", catalogRoutes);
app.use("/api/tables", tablesRoutes);
app.use("/api/gaming", gamingRoutes);
app.use("/api/orders", ordersRoutes);
app.use("/api/bills", billsRoutes);
app.use("/api/finance", financeRoutes);
app.use("/api/reports", reportsRoutes);
app.use("/api/settings", settingsRoutes);
app.use((req, res) => res.status(404).json({ error: "Route not found" }));
app.use(errorHandler);
