
const mongoose = require("mongoose");
const fs = require("fs");
const path = require("path");
const { EJSON } = require("bson");

require("dotenv").config();

const EXPECTED_PROPERTIES = [
  "6b11a50058637bc202bb10c0",
  "6b11b1d06a393d8711b5fc7c",
  "6b11b2696a393d8711b5fc7d",
  "6b11b8806a393d8711b5fc7e",
];

const APPLY_CHANGES = process.argv.includes("--apply");

async function migrateAvailability() {
  let connected = false;

  try {
    if (!process.env.MONGO_URI) {
      throw new Error("MONGO_URI is missing from environment variables.");
    }

    await mongoose.connect(process.env.MONGO_URI, { autoIndex: false });
    connected = true;

    const collection = mongoose.connection.collection("properties");

    const objectIds = EXPECTED_PROPERTIES.map(
      (id) => new mongoose.Types.ObjectId(id),
    );

    const properties = await collection
      .find({ _id: { $in: objectIds } })
      .toArray();

    console.log("\n===== PROPERTY AVAILABILITY MIGRATION =====");
    console.log("Mode:", APPLY_CHANGES ? "APPLY" : "DRY RUN");
    console.log("Expected records:", EXPECTED_PROPERTIES.length);
    console.log("Found records:", properties.length);

    if (properties.length !== EXPECTED_PROPERTIES.length) {
      throw new Error(
        "Migration stopped: expected property records were not all found.",
      );
    }

    const foundIds = new Set(
      properties.map((property) => property._id.toString()),
    );

    for (const id of EXPECTED_PROPERTIES) {
      if (!foundIds.has(id)) {
        throw new Error(`Migration stopped: missing property ${id}`);
      }
    }

    // Verify every record before changing anything.
    for (const property of properties) {
      const hasAvailability = Object.prototype.hasOwnProperty.call(
        property,
        "availability",
      );

      if (property.status !== "approved") {
        throw new Error(
          `Migration stopped: ${property._id} is not approved.`,
        );
      }

      if (hasAvailability) {
        throw new Error(
          `Migration stopped: ${property._id} already has availability. Review it manually.`,
        );
      }

      if (
        property.propertyCategory === "land" &&
        property.listingType !== "sale"
      ) {
        throw new Error(
          `Migration stopped: land property ${property._id} has an invalid listing type.`,
        );
      }

      console.log({
        id: property._id.toString(),
        title: property.title,
        previousStatus: property.status,
        previousAvailability: "MISSING",
        newAvailability: "available",
      });
    }

    if (!APPLY_CHANGES) {
      console.log("\nDRY RUN PASSED.");
      console.log("No database records were modified.");
      console.log("Run with --apply to perform the migration.");
      return;
    }

    // Save a complete backup outside the Git repository.
    const backupDirectory = path.join(
      require("os").homedir(),
      "hantiraad-backups",
    );

    fs.mkdirSync(backupDirectory, { recursive: true });

    const timestamp = new Date()
      .toISOString()
      .replace(/[:.]/g, "-");

    const backupPath = path.join(
      backupDirectory,
      `properties-before-availability-${timestamp}.ejson`,
    );

    const backupContent = EJSON.stringify(properties, null, 2);

    // wx prevents accidentally overwriting an existing backup.
    fs.writeFileSync(backupPath, backupContent, {
      encoding: "utf8",
      flag: "wx",
    });

    console.log("\nBackup created successfully:");
    console.log(backupPath);

    // Only update the four expected approved records
    // whose availability field is genuinely missing.
    const result = await collection.updateMany(
      {
        _id: { $in: objectIds },
        status: "approved",
        availability: { $exists: false },
      },
      {
        $set: {
          availability: "available",
        },
      },
    );

    console.log("\nMatched records:", result.matchedCount);
    console.log("Modified records:", result.modifiedCount);

    if (
      result.matchedCount !== EXPECTED_PROPERTIES.length ||
      result.modifiedCount !== EXPECTED_PROPERTIES.length
    ) {
      throw new Error(
        "Migration verification failed. Keep the backup and inspect the database before proceeding.",
      );
    }

    const updatedProperties = await collection
      .find({ _id: { $in: objectIds } })
      .toArray();

    const allAvailable = updatedProperties.every(
      (property) =>
        property.status === "approved" &&
        property.availability === "available",
    );

    if (!allAvailable) {
      throw new Error(
        "Post-migration verification failed. Keep the backup and inspect the database.",
      );
    }

    console.log("\nMIGRATION SUCCESSFUL.");
    console.log("All four properties are approved and available.");
    console.log("Existing property information was preserved.");
    console.log("Backup:", backupPath);
  } catch (error) {
    console.error("\nMIGRATION ERROR:");
    console.error(error.message);
    process.exitCode = 1;
  } finally {
    if (connected) {
      await mongoose.disconnect();
    }
  }
}

migrateAvailability();
