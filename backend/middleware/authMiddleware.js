const jwt = require("jsonwebtoken");
const User = require("../models/User");

const protect = async (req, res, next) => {
  try {
    const authorization = req.headers.authorization;

    if (!authorization || !authorization.startsWith("Bearer ")) {
      return res.status(401).json({
        code: "TOKEN_INVALID",
        message: "Authentication required. Please log in.",
      });
    }

    const token = authorization.slice(7).trim();

    if (!token) {
      return res.status(401).json({
        code: "TOKEN_INVALID",
        message: "Authentication token is missing.",
      });
    }

    const decoded = jwt.verify(token, process.env.JWT_SECRET, {
      algorithms: ["HS256"],
    });

    const user = await User.findById(decoded.id).select("-password");

    if (!user) {
      return res.status(401).json({
        code: "TOKEN_INVALID",
        message: "This account no longer exists. Please log in again.",
      });
    }

    if (!user.isActive) {
      return res.status(403).json({
        code: "TOKEN_INVALID",
        message: "Your account has been deactivated.",
      });
    }

    // Tokens created before tokenVersion was introduced are version 0.
    const currentTokenVersion = user.tokenVersion ?? 0;
    const tokenVersion = decoded.tokenVersion ?? 0;

    if (tokenVersion !== currentTokenVersion) {
      return res.status(401).json({
        code: "TOKEN_INVALID",
        message: "Your session is no longer valid. Please log in again.",
      });
    }

    req.user = user;
    req.token = token;

    return next();
  } catch (error) {
    if (
      error.name === "JsonWebTokenError" ||
      error.name === "TokenExpiredError"
    ) {
      return res.status(401).json({
        code: "TOKEN_INVALID",
        message: "Invalid or expired authentication token.",
      });
    }

    return next(error);
  }
};

const authorize = (...roles) => {
  return (req, res, next) => {
    if (!req.user) {
      return res.status(401).json({
        code: "AUTH_REQUIRED",
        message: "Authentication required.",
      });
    }

    if (!roles.includes(req.user.role)) {
      return res.status(403).json({
        code: "FORBIDDEN",
        message: "You do not have permission to access this resource.",
      });
    }

    // Admins are not subject to Agent approval restrictions.
    // Existing Agents with null/missing status remain compatible.
    if (
      req.user.role === "agent" &&
      roles.includes("agent") &&
      req.user.agentApprovalStatus != null &&
      req.user.agentApprovalStatus !== "approved"
    ) {
      const isRejected = req.user.agentApprovalStatus === "rejected";

      return res.status(403).json({
        code: "AGENT_APPROVAL_REQUIRED",
        agentApprovalStatus: req.user.agentApprovalStatus,
        message: isRejected
          ? "Your Agent application has been rejected. Contact the administrator."
          : "Your Agent account is awaiting administrator approval.",
      });
    }

    return next();
  };
};

module.exports = {
  protect,
  authorize,
};
