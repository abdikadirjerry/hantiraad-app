const mongoose = require("mongoose");

const CloudinaryCleanup = require("../models/CloudinaryCleanup");
const Property = require("../models/Property");
const { cloudinary } = require("../config/cloudinary");

const POLL_INTERVAL_MS = 30 * 1000;
const LOCK_DURATION_MS = 2 * 60 * 1000;
const MAX_RETRY_DELAY_MS = 60 * 60 * 1000;

let workerTimer = null;
let workerRunning = false;
let workerStopping = false;

const getRetryDelay = (attempts) => {
  const delay = 30 * 1000 * 2 ** Math.min(attempts, 7);

  return Math.min(delay, MAX_RETRY_DELAY_MS);
};

const deleteSingleAsset = async (publicId, resourceType = "image") => {
  const result = await cloudinary.uploader.destroy(publicId, {
    resource_type: resourceType,
    ...(resourceType === "raw" || resourceType === "video"
      ? { type: "authenticated" }
      : {}),
    invalidate: true,
  });

  if (!["ok", "not found"].includes(result?.result)) {
    throw new Error(
      `Unexpected Cloudinary response for ${publicId}: ${
        result?.result || "unknown"
      }`,
    );
  }
};

const getJobDescription = (job) =>
  job.propertyId
    ? `property ${job.propertyId}`
    : `orphan cleanup job ${job._id}`;

// Process one cleanup job. Failed IDs remain in MongoDB for retry.
const processCleanupJob = async (job) => {
  // Property deletion jobs must wait until the property is gone.
  // Edit cleanup and orphan cleanup jobs do not need this check.
  if (job.deleteOnlyIfPropertyMissing) {
    if (!job.propertyId) {
      throw new Error(
        "Deletion cleanup job is missing its required property ID.",
      );
    }

    const propertyExists = await Property.exists({
      _id: job.propertyId,
    });

    if (propertyExists) {
      job.lockedUntil = null;
      job.lastError =
        "Cleanup postponed because the property still exists in MongoDB.";
      job.nextAttemptAt = new Date(Date.now() + POLL_INTERVAL_MS);

      await job.save();

      return {
        status: "postponed",
        remaining: job.publicIds.length,
      };
    }
  }

  const failedIds = [];
  const failureMessages = [];

  for (const publicId of job.publicIds) {
    try {
      await deleteSingleAsset(publicId, job.resourceType || "image");
    } catch (error) {
      failedIds.push(publicId);

      failureMessages.push(
        `${publicId}: ${error.message || "Cloudinary deletion failed."}`,
      );
    }
  }

  if (failedIds.length === 0) {
    await CloudinaryCleanup.deleteOne({
      _id: job._id,
    });

    console.log(`Cloudinary cleanup completed for ${getJobDescription(job)}.`);

    return {
      status: "completed",
      remaining: 0,
    };
  }

  job.publicIds = failedIds;
  job.attempts += 1;
  job.lockedUntil = null;
  job.lastError = failureMessages.join("; ").slice(0, 2000);
  job.nextAttemptAt = new Date(Date.now() + getRetryDelay(job.attempts));

  await job.save();

  console.error(
    `Cloudinary cleanup partially failed for ${getJobDescription(job)}.`,
    failureMessages,
  );

  return {
    status: "partial",
    remaining: failedIds.length,
  };
};

// Atomically claim one due job to avoid two worker runs processing it.
const claimCleanupJob = async () => {
  const now = new Date();

  return CloudinaryCleanup.findOneAndUpdate(
    {
      nextAttemptAt: mongoose.trusted({
        $lte: now,
      }),

      $or: [
        {
          lockedUntil: null,
        },
        {
          lockedUntil: mongoose.trusted({
            $exists: false,
          }),
        },
        {
          lockedUntil: mongoose.trusted({
            $lte: now,
          }),
        },
      ],
    },
    {
      $set: {
        lockedUntil: new Date(Date.now() + LOCK_DURATION_MS),
      },
    },
    {
      returnDocument: "after",
      sort: {
        nextAttemptAt: 1,
        createdAt: 1,
      },
      sanitizeFilter: true,
    },
  );
};

const runCleanupWorker = async () => {
  if (workerRunning || workerStopping) {
    return;
  }

  workerRunning = true;

  try {
    // Process jobs one by one to limit Cloudinary request pressure.
    while (!workerStopping) {
      const job = await claimCleanupJob();

      if (!job) {
        break;
      }

      try {
        await processCleanupJob(job);
      } catch (error) {
        console.error(
          `Cloudinary cleanup worker error for job ${job._id}:`,
          error,
        );

        // Release the lock and schedule a retry.
        try {
          await CloudinaryCleanup.updateOne(
            {
              _id: job._id,
            },
            {
              $inc: {
                attempts: 1,
              },

              $set: {
                lockedUntil: null,

                lastError: (error.message || "Unknown worker error").slice(
                  0,
                  2000,
                ),

                nextAttemptAt: new Date(
                  Date.now() + getRetryDelay(job.attempts + 1),
                ),
              },
            },
          );
        } catch (updateError) {
          console.error(
            `Could not reschedule cleanup job ${job._id}:`,
            updateError,
          );
        }
      }
    }
  } catch (error) {
    console.error("Cloudinary cleanup worker failed:", error);
  } finally {
    workerRunning = false;
  }
};

const startCloudinaryCleanupWorker = () => {
  if (workerTimer) {
    return;
  }

  workerStopping = false;

  console.log("Cloudinary cleanup worker started.");

  // Process existing jobs immediately after startup.
  void runCleanupWorker();

  workerTimer = setInterval(() => {
    void runCleanupWorker();
  }, POLL_INTERVAL_MS);

  // Do not keep the Node.js process alive only for this timer.
  workerTimer.unref?.();
};

const stopCloudinaryCleanupWorker = () => {
  workerStopping = true;

  if (workerTimer) {
    clearInterval(workerTimer);
    workerTimer = null;
  }
};

module.exports = {
  startCloudinaryCleanupWorker,
  stopCloudinaryCleanupWorker,
  runCleanupWorker,
  claimCleanupJob,
  processCleanupJob,
};
