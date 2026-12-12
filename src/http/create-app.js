import express from "express";
import cors from "cors";
export function createApp({ name, routes }) {
  const app = express();
  const allowedOrigins = [
    "http://localhost:5173",
    process.env.ADMIN_URL,
  ].filter(Boolean);
  app.use(
    cors({
      origin(origin, callback) {
        callback(null, !origin || allowedOrigins.includes(origin));
      },
      credentials: true,
    }),
  );
  app.use(express.json({ limit: "1mb" }));
  app.get("/health", (req, res) => res.json({ success: true, service: name }));
  app.use("/api", routes);
  app.use((error, req, res, next) => {
    if (res.headersSent) return next(error);
    const prismaStatus = {
      P2002: 409,
      P2003: 409,
      P2025: 404,
      P2034: 409,
    }[error.code];
    const statusCode =
      Number(error.statusCode || error.status || prismaStatus) || 500;
    if (statusCode >= 500) console.error(error);
    res.status(statusCode).json({
      success: false,
      message: error.message || "Internal server error.",
    });
  });
  return app;
}
