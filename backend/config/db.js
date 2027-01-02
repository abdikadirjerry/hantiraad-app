const mongoose = require("mongoose");
const connectDB = async () => {
  if (!process.env.MONGO_URI) {
    throw new Error("MONGO_URI is missing from the environment.");
  }
  mongoose.set("sanitizeFilter", true);
  const connection = await mongoose.connect(
    process.env.MONGO_URI,
    DATABASE_OPTIONS,
  );
  console.log(`MongoDB connected: ${connection.connection.host}`);
  return connection;
};
// Application startup must never deploy model indexes implicitly. Index rollout
// is an operator-controlled operation.
const DATABASE_OPTIONS = Object.freeze({
  serverSelectionTimeoutMS: 10000,
  autoIndex: false,
  monitorCommands: process.env.MANUAL_FINANCE_CAST_DIAGNOSTICS === "true",
  ...(process.env.MANUAL_FINANCE_CAST_DIAGNOSTICS === "true"
    ? { mongodbLogComponentSeverities: { command: "off" } }
    : {}),
});
module.exports = connectDB;
module.exports.DATABASE_OPTIONS = DATABASE_OPTIONS;
