const mongoose = require("mongoose");
const connectDB = async () => {
  if (!process.env.MONGO_URI) {
    throw new Error("MONGO_URI is missing from the environment.");
  }
  mongoose.set("sanitizeFilter", true);
  const connection = await mongoose.connect(process.env.MONGO_URI, DATABASE_OPTIONS);
  console.log(`MongoDB connected: ${connection.connection.host}`);
  return connection;
};