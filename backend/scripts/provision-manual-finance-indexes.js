require("dotenv").config();

const mongoose = require("mongoose");
const connectDB = require("../config/db");
const { MODELS, verifyModelIndexes } = require("../utils/manualFinanceIndexes");

async function main() {
  await connectDB();
  for (const model of MODELS) {
    await model.createIndexes();
    const indexes = await verifyModelIndexes(model);
    console.log(
      `Verified ${indexes.length} indexes on ${model.collection.collectionName}.`,
    );
  }
}

main()
  .catch((error) => {
    console.error(`Manual finance index provisioning failed: ${error.message}`);
    process.exitCode = 1;
  })
  .finally(async () => {
    if (mongoose.connection.readyState !== 0) await mongoose.disconnect();
  });
