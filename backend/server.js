require("dotenv").config();

const net = require("node:net");
const express = require("express");
const cors = require("cors");
const helmet = require("helmet");
const rateLimit = require("express-rate-limit");
const multer = require("multer");
const mongoose = require("mongoose");
const {
  getManualFinanceDiagnosticContext,
  installManualFinanceCommandMonitoring,
} = require("./utils/manualFinanceDiagnosticContext");

const connectDB = require("./config/db");

const {
  startCloudinaryCleanupWorker,
  stopCloudinaryCleanupWorker,
} = require("./services/cloudinaryCleanupWorker");

const authRoutes = require("./routes/authRoutes");
const propertyRoutes = require("./routes/propertyRoutes");
const inquiryRoutes = require("./routes/inquiryRoutes");
const favoriteRoutes = require("./routes/favoriteRoutes");
const agentAccountRoutes = require("./routes/agentAccountRoutes");
const agencyRoutes = require("./routes/agencyRoutes");
const verificationRoutes = require("./routes/verificationRoutes");
const manualFinanceRoutes = require("./routes/manualFinanceRoutes");

const app = express();

// Safely configure Express trust proxy from environment.
// Default false prevents trusting spoofed X-Forwarded-For headers when not
// running behind a reverse proxy. Permissive `true` is rejected so IP-based
// rate limiting cannot be bypassed.
const TRUST_PROXY_KEYWORDS = new Set(["loopback", "linklocal", "uniquelocal"]);

const normalizeProxyToken = (token) => {
  const lower = token.toLowerCase();

  if (TRUST_PROXY_KEYWORDS.has(lower)) {
    return lower;
  }

  const slashIndex = token.indexOf("/");
  const hasCidr = slashIndex !== -1;

  if (hasCidr && token.indexOf("/", slashIndex + 1) !== -1) {
    return null;
  }

  const ip = hasCidr ? token.slice(0, slashIndex) : token;
  const ipVersion = net.isIP(ip);

  if (ipVersion === 0) {
    return null;
  }

  if (hasCidr) {
    const prefix = token.slice(slashIndex + 1);

    if (!/^\d+$/.test(prefix)) {
      return null;
    }

    const prefixLength = Number.parseInt(prefix, 10);
    const maxPrefix = ipVersion === 4 ? 32 : 128;

    if (prefixLength < 0 || prefixLength > maxPrefix) {
      return null;
    }
  }

  return token;
};

const parseTrustProxy = (rawValue) => {
  if (rawValue === undefined || rawValue === null) return false;

  const trimmed = String(rawValue).trim();

  if (trimmed === "" || trimmed.toLowerCase() === "false" || trimmed === "0") {
    return false;
  }

  if (trimmed.toLowerCase() === "true") {
    throw new Error(
      "TRUST_PROXY=true is unsafe for rate limiting. Set a hop count (e.g. 1) or trusted proxy IPs/subnets (e.g. loopback).",
    );
  }

  if (/^\d+$/.test(trimmed)) {
    const hops = Number.parseInt(trimmed, 10);

    if (hops < 1 || hops > 10) {
      throw new Error("TRUST_PROXY hop count must be between 1 and 10.");
    }

    return hops;
  }

  const rawTokens = trimmed.split(",").map((entry) => entry.trim());

  if (rawTokens.length === 0 || rawTokens.some((entry) => entry.length === 0)) {
    throw new Error(
      "Invalid TRUST_PROXY value. Use false, 0, a hop count (1-10), or trusted IP/CIDR/subnet values.",
    );
  }

  const normalizedTokens = rawTokens.map(normalizeProxyToken);

  if (normalizedTokens.some((token) => token === null)) {
    throw new Error(
      "Invalid TRUST_PROXY value. Use false, 0, a hop count (1-10), or trusted IP/CIDR/subnet values.",
    );
  }

  return normalizedTokens.length === 1 ? normalizedTokens[0] : normalizedTokens;
};

const trustProxySetting = parseTrustProxy(process.env.TRUST_PROXY);
app.set("trust proxy", trustProxySetting);

const allowedOrigins = (process.env.CLIENT_URLS || "http://localhost:5173")
  .split(",")
  .map((origin) => origin.trim())
  .filter(Boolean);

// Security headers
app.use(helmet());

// CORS
app.use(
  cors({
    origin(origin, callback) {
      // Allow requests without an Origin header, such as server-to-server
      // requests and local command-line API testing.
      if (!origin || allowedOrigins.includes(origin)) {
        return callback(null, true);
      }

      const error = new Error("Origin not allowed by CORS.");
      error.status = 403;
      return callback(error);
    },
    credentials: true,
    exposedHeaders: ["X-Total-Count", "X-Current-Page", "X-Total-Pages"],
  }),
);

// Request body limits
app.use(express.json({ limit: "10kb" }));
app.use(express.urlencoded({ extended: true, limit: "10kb" }));

// Health check (mounted before rate limiting so uptime monitors are not throttled).
// Reports database connectivity only.
app.get("/api/health", (req, res) => {
  const databaseConnected = mongoose.connection.readyState === 1;

  return res.status(databaseConnected ? 200 : 503).json({
    success: databaseConnected,
    message: databaseConnected
      ? "HantiRaad API is running."
      : "Database connection is unavailable.",
    database: databaseConnected ? "connected" : "disconnected",
  });
});

// General API rate limiting
const apiLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: process.env.NODE_ENV === "test" ? 10000 : 150,
  standardHeaders: "draft-8",
  legacyHeaders: false,
  message: {
    message: "Too many requests. Please try again later.",
  },
});

app.use("/api", apiLimiter);

// API routes
app.use("/api/auth", authRoutes);
app.use("/api/properties", propertyRoutes);
app.use("/api/inquiries", inquiryRoutes);
app.use("/api/favorites", favoriteRoutes);
app.use("/api/agent", agentAccountRoutes);
app.use("/api/agency", agencyRoutes);
app.use("/api", verificationRoutes);
app.use("/api/admin/finance", manualFinanceRoutes);

// Unknown API routes
app.use("/api", (req, res) => {
  return res.status(404).json({
    message: "API endpoint not found.",
  });
});

// Central error handler
const handleError = (error, req, res, next) => {
  if (res.headersSent) {
    return next(error);
  }

  if (error instanceof multer.MulterError) {
    return res.status(400).json({
      message:
        error.code === "LIMIT_FILE_SIZE"
          ? "An uploaded file exceeds the allowed size."
          : "File upload failed.",
    });
  }

  if (error.name === "ValidationError") {
    return res.status(400).json({
      message: "Validation failed.",
      errors: Object.values(error.errors).map((item) => item.message),
    });
  }

  if (error.name === "CastError") {
    if (process.env.MANUAL_FINANCE_CAST_DIAGNOSTICS === "true") {
      const safeField = (value) =>
        typeof value === "string" && value.length > 0
          ? value.slice(0, 128)
          : "unknown";
      const context = getManualFinanceDiagnosticContext(error);
      const modelName =
        context?.modelName || error.modelName || error.model?.modelName;
      const metadata = {
        code: "MONGOOSE_CAST_ERROR",
        path: safeField(error.path),
        kind: safeField(error.kind),
        modelName: safeField(modelName),
      };
      if (context?.operation) metadata.operation = safeField(context.operation);
      console.error("MONGOOSE_CAST_ERROR", metadata);
    }
    return res.status(400).json({
      message: "Invalid resource identifier or value.",
    });
  }

  if (error.code === 11000) {
    return res.status(409).json({
      message: "A record with this value already exists.",
    });
  }

  if (error.message === "Origin not allowed by CORS.") {
    return res.status(403).json({
      message: "This origin is not allowed to access the API.",
    });
  }

  if (error instanceof SyntaxError && error.status === 400) {
    return res.status(400).json({
      message: "Invalid JSON request body.",
    });
  }

  const status = Number(error.status || error.statusCode) || 500;

  if (status >= 500) {
    console.error("SERVER ERROR:", error);
  }

  const response = {
    code: status >= 500 ? "SERVER_ERROR" : "VALIDATION_ERROR",
    message:
      process.env.NODE_ENV === "production"
        ? "An unexpected server error occurred."
        : error.message || "Internal server error.",
  };

  if (error.cleanupWarning) {
    response.cleanupWarning = error.cleanupWarning;
  }

  return res.status(status).json(response);
};

app.use(handleError);

const startServer = async () => {
  try {
    if (!process.env.JWT_SECRET || process.env.JWT_SECRET.length < 32) {
      throw new Error("JWT_SECRET must contain at least 32 characters.");
    }

    await connectDB();
    installManualFinanceCommandMonitoring(mongoose.connection.getClient());

    startCloudinaryCleanupWorker();

    const PORT = Number(process.env.PORT) || 5000;

    const server = app.listen(PORT, () => {
      console.log(`HantiRaad API running on port ${PORT}`);
      console.log(`Allowed frontend origins: ${allowedOrigins.join(", ")}`);
    });

    const shutdown = (signal) => {
      console.log(`${signal} received. Closing server...`);

      stopCloudinaryCleanupWorker();

      server.close(async () => {
        try {
          await mongoose.connection.close();
          console.log("Server and database connection closed.");
          process.exit(0);
        } catch (error) {
          console.error("Error during graceful shutdown:", error);
          process.exit(1);
        }
      });
    };

    process.once("SIGINT", () => shutdown("SIGINT"));
    process.once("SIGTERM", () => shutdown("SIGTERM"));

    return server;
  } catch (error) {
    console.error("SERVER STARTUP FAILED:", error.message);
    process.exit(1);
  }
};

if (require.main === module) {
  startServer();
}

module.exports = {
  app,
  startServer,
  parseTrustProxy,
  handleError,
};
