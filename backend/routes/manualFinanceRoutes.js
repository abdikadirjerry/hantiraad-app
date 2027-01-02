const crypto = require("node:crypto");
const express = require("express");
const mongoose = require("mongoose");

const ManualPayment = require("../models/ManualPayment");
const ManualPaymentAuditEvent = require("../models/ManualPaymentAuditEvent");
const ManualFinanceLedgerState = require("../models/ManualFinanceLedgerState");
const {
  assertRequiredManualFinanceIndexes,
} = require("../utils/manualFinanceIndexes");
const { exactTotalPages } = require("../utils/exactPagination");
const {
  beginManualFinanceReservationTrace,
  finishReservationTrace,
  instrumentReservationQuery,
  reportQueryConstruction,
  reportQueryExecution,
  reportReservationOperandTypes,
  withManualFinanceLedgerDiagnosticContext,
} = require("../utils/manualFinanceDiagnosticContext");
const { protect, authorize } = require("../middleware/authMiddleware");

const router = express.Router();
router.use(protect, authorize("admin"));

const CATEGORIES = ["commission", "service_fee", "subscription"];
const MAX_PAYMENT_CENTS = 10_000_000_000_000n;
const MAX_LEDGER_CENTS = 999999999999999999999999999999n;
const ZERO = mongoose.Types.Decimal128.fromString("0");

const routeError = (status, code, message) =>
  Object.assign(new Error(message), { status, code });
const decimal = (value) =>
  mongoose.Types.Decimal128.fromString(value.toString());
const asString = (value) => (value == null ? "0" : value.toString());
const safePayment = (payment) => {
  if (!payment) return null;
  const item =
    typeof payment.toObject === "function" ? payment.toObject() : payment;
  return {
    ...item,
    amountCents: asString(item.amountCents),
    requestHash: undefined,
  };
};

const parseAmountCents = (value) => {
  if (
    typeof value !== "string" ||
    !/^(0|[1-9]\d{0,11})(?:\.\d{1,2})?$/.test(value)
  )
    return null;
  const [whole, fraction = ""] = value.split(".");
  const cents = BigInt(whole) * 100n + BigInt(fraction.padEnd(2, "0"));
  return cents > 0n && cents <= MAX_PAYMENT_CENTS ? cents : null;
};

const parseDate = (value, endOfDay = false) => {
  if (typeof value !== "string" || !value) return null;
  const isDateOnly = /^\d{4}-\d{2}-\d{2}$/.test(value);
  const date = isDateOnly
    ? new Date(`${value}T${endOfDay ? "23:59:59.999" : "00:00:00.000"}Z`)
    : new Date(value);
  if (
    isDateOnly &&
    (!Number.isFinite(date.getTime()) ||
      date.toISOString().slice(0, 10) !== value)
  )
    return null;
  return Number.isNaN(date.getTime()) ? null : date;
};

const parseDateRange = (query) => {
  const from = query.from ? parseDate(query.from) : null;
  const to = query.to ? parseDate(query.to, true) : null;
  if ((query.from && !from) || (query.to && !to) || (from && to && from > to)) {
    throw routeError(400, "VALIDATION_ERROR", "Invalid date range.");
  }
  const paymentDate = {};
  if (from) paymentDate.$gte = from;
  if (to) paymentDate.$lte = to;
  return Object.keys(paymentDate).length ? { paymentDate } : {};
};

const requestHash = (payload) =>
  crypto.createHash("sha256").update(JSON.stringify(payload)).digest("hex");
const validKey = (value) =>
  typeof value === "string" && /^[A-Za-z0-9._:-]{8,128}$/.test(value);
const escapeRegex = (value) => value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

const getExistingByKey = async (key, hash) => {
  const existing = await ManualPayment.findOne({ idempotencyKey: key })
    .select("+requestHash")
    .lean();
  if (!existing) return null;
  if (existing.requestHash !== hash)
    throw routeError(
      409,
      "IDEMPOTENCY_KEY_REUSED",
      "This request key was used with different data.",
    );
  return safePayment(existing);
};

const isRetryableTransactionError = (error) =>
  error?.code === 11000 ||
  error?.hasErrorLabel?.("TransientTransactionError") ||
  error?.hasErrorLabel?.("UnknownTransactionCommitResult") ||
  error?.code === 112;

const createPaymentTransaction = async ({ key, hash, fields, actorId }) => {
  for (let attempt = 0; attempt < 3; attempt += 1) {
    const session = await mongoose.startSession();
    let created = null;
    let replayed = false;
    try {
      await session.withTransaction(async () => {
        created = null;
        replayed = false;
        const replay = await ManualPayment.findOne({ idempotencyKey: key })
          .select("+requestHash")
          .session(session);
        if (replay) {
          if (replay.requestHash !== hash)
            throw routeError(
              409,
              "IDEMPOTENCY_KEY_REUSED",
              "This request key was used with different data.",
            );
          created = replay;
          replayed = true;
          return;
        }

        await withManualFinanceLedgerDiagnosticContext("ledger-upsert", () =>
          ManualFinanceLedgerState.findOneAndUpdate(
            { key: "global" },
            { $setOnInsert: { key: "global", totalCents: ZERO } },
            {
              upsert: true,
              returnDocument: "after",
              session,
              setDefaultsOnInsert: true,
            },
          ),
        );
        const maximumBeforeAdd = decimal(
          MAX_LEDGER_CENTS - BigInt(fields.amountCents),
        );
        let reservationTrace = null;
        let reservation;
        let queryExecutionStarted = false;
        try {
          reservationTrace = beginManualFinanceReservationTrace({
            model: ManualFinanceLedgerState,
            session,
          });
          reservation = await withManualFinanceLedgerDiagnosticContext(
            "ledger-reservation",
            () => {
              let query;
              try {
                const increment = decimal(fields.amountCents);
                reportReservationOperandTypes(
                  reservationTrace,
                  maximumBeforeAdd,
                  increment,
                );
                query = ManualFinanceLedgerState.updateOne(
                  {
                    key: "global",
                    totalCents: mongoose.trusted({ $lte: maximumBeforeAdd }),
                  },
                  { $inc: { totalCents: increment } },
                  { session },
                );
              } catch (error) {
                reportQueryConstruction(reservationTrace, "failed");
                throw error;
              }
              reportQueryConstruction(reservationTrace, "passed");
              const instrumentedQuery = instrumentReservationQuery(
                reservationTrace,
                query,
              );
              reportQueryExecution(reservationTrace, "started");
              queryExecutionStarted = true;
              return instrumentedQuery;
            },
          );
          reportQueryExecution(reservationTrace, "resolved");
        } catch (error) {
          if (queryExecutionStarted)
            reportQueryExecution(reservationTrace, "rejected");
          throw error;
        } finally {
          finishReservationTrace(reservationTrace);
        }
        if (reservation.modifiedCount !== 1) {
          throw routeError(
            409,
            "FINANCE_LEDGER_LIMIT_REACHED",
            "The exact finance ledger limit has been reached.",
          );
        }

        const reference = `HR-MP-${crypto.randomUUID().toUpperCase()}`;
        const [payment] = await ManualPayment.create(
          [
            {
              ...fields,
              amountCents: decimal(fields.amountCents),
              reference,
              status: "pending",
              recordedBy: actorId,
              idempotencyKey: key,
              requestHash: hash,
            },
          ],
          { session },
        );
        await ManualPaymentAuditEvent.create(
          [
            {
              paymentId: payment._id,
              action: "created",
              actorUserId: actorId,
              fromStatus: null,
              toStatus: "pending",
              reason: "",
            },
          ],
          { session },
        );
        created = payment;
      });
      return { payment: safePayment(created), replay: replayed };
    } catch (error) {
      if (error.status) throw error;
      if (!isRetryableTransactionError(error)) throw error;
      const existing = await getExistingByKey(key, hash);
      if (existing) return { payment: existing, replay: true };
      if (attempt === 2)
        throw routeError(
          409,
          "FINANCE_WRITE_CONFLICT",
          "The finance write conflicted. Please retry the request.",
        );
    } finally {
      await session.endSession();
    }
  }
  throw routeError(
    409,
    "FINANCE_WRITE_CONFLICT",
    "The finance write conflicted. Please retry the request.",
  );
};

router.post("/payments", async (req, res, next) => {
  const key = req.get("Idempotency-Key");
  try {
    await assertRequiredManualFinanceIndexes();
    if (!validKey(key))
      throw routeError(
        400,
        "VALIDATION_ERROR",
        "Provide a valid Idempotency-Key header.",
      );
    const body = req.body || {};
    const amountCents = parseAmountCents(body.amount);
    if (!CATEGORIES.includes(body.category))
      throw routeError(400, "VALIDATION_ERROR", "Invalid payment category.");
    if (amountCents == null)
      throw routeError(
        400,
        "VALIDATION_ERROR",
        "Enter a positive USD amount with at most two decimal places within the allowed limit.",
      );
    if (
      typeof body.description !== "string" ||
      body.description.trim().length < 3 ||
      body.description.trim().length > 500
    ) {
      throw routeError(
        400,
        "VALIDATION_ERROR",
        "Description must contain 3 to 500 characters.",
      );
    }
    if (
      body.externalReference !== undefined &&
      (typeof body.externalReference !== "string" ||
        body.externalReference.trim().length > 120)
    ) {
      throw routeError(
        400,
        "VALIDATION_ERROR",
        "External reference must be 120 characters or fewer.",
      );
    }
    const paymentDate =
      body.paymentDate === undefined ? new Date() : parseDate(body.paymentDate);
    if (!paymentDate)
      throw routeError(400, "VALIDATION_ERROR", "Invalid payment date.");
    const fields = {
      category: body.category,
      amountCents: amountCents.toString(),
      currency: "USD",
      description: body.description.trim(),
      externalReference: body.externalReference?.trim() || "",
      paymentDate,
    };
    const normalizedPayload = {
      category: fields.category,
      amountCents: fields.amountCents,
      currency: fields.currency,
      description: fields.description,
      externalReference: fields.externalReference,
      paymentDate:
        body.paymentDate === undefined ? null : paymentDate.toISOString(),
    };
    const hash = requestHash(normalizedPayload);
    const existing = await getExistingByKey(key, hash);
    if (existing)
      return res.status(200).json({ payment: existing, replay: true });
    req.manualFinanceHash = hash;
    const result = await createPaymentTransaction({
      key,
      hash,
      fields,
      actorId: req.user._id,
    });
    return res.status(result.replay ? 200 : 201).json(result);
  } catch (error) {
    if (error.code === 11000) {
      try {
        const existing = req.manualFinanceHash
          ? await getExistingByKey(key, req.manualFinanceHash)
          : null;
        if (existing)
          return res.status(200).json({ payment: existing, replay: true });
      } catch (lookupError) {
        return next(lookupError);
      }
    }
    return next(error);
  }
});

router.get("/payments", async (req, res, next) => {
  try {
    const page = Number(req.query.page ?? 1);
    const limit = Number(req.query.limit ?? 20);
    if (
      !Number.isSafeInteger(page) ||
      page < 1 ||
      !Number.isSafeInteger(limit) ||
      limit < 1 ||
      limit > 100
    ) {
      throw routeError(
        400,
        "VALIDATION_ERROR",
        "Page must be positive and limit must be between 1 and 100.",
      );
    }
    const filter = parseDateRange(req.query);
    if (req.query.category && !CATEGORIES.includes(req.query.category))
      throw routeError(400, "VALIDATION_ERROR", "Invalid payment category.");
    if (
      req.query.status &&
      !["pending", "verified", "rejected"].includes(req.query.status)
    )
      throw routeError(400, "VALIDATION_ERROR", "Invalid payment status.");
    if (req.query.category) filter.category = req.query.category;
    if (req.query.status) filter.status = req.query.status;
    const search =
      typeof req.query.search === "string" ? req.query.search.trim() : "";
    if (search.length > 100)
      throw routeError(
        400,
        "VALIDATION_ERROR",
        "Search must be 100 characters or fewer.",
      );
    if (search) {
      const pattern = new RegExp(escapeRegex(search), "i");
      filter.$or = [
        { reference: pattern },
        { externalReference: pattern },
        { description: pattern },
      ];
    }
    const paymentQueryFilter = filter.paymentDate
      ? { ...filter, paymentDate: mongoose.trusted(filter.paymentDate) }
      : filter;
    const [payments, countRows] = await Promise.all([
      ManualPayment.find(paymentQueryFilter)
        .populate("recordedBy", "name")
        .populate("verifiedBy", "name")
        .populate("rejectedBy", "name")
        .sort({ paymentDate: -1, createdAt: -1, _id: -1 })
        .skip((page - 1) * limit)
        .limit(limit)
        .lean(),
      ManualPayment.aggregate([
        { $match: filter },
        { $group: { _id: null, total: { $sum: decimal("1") } } },
      ]),
    ]);
    const total = asString(countRows[0]?.total);
    return res.json({
      payments: payments.map(safePayment),
      pagination: {
        page,
        limit,
        total,
        totalPages: exactTotalPages(total, limit),
      },
    });
  } catch (error) {
    return next(error);
  }
});

router.get("/payments/:id/audit", async (req, res, next) => {
  try {
    if (!mongoose.isValidObjectId(req.params.id))
      throw routeError(400, "VALIDATION_ERROR", "Invalid payment ID.");
    const exists = await ManualPayment.exists({ _id: req.params.id });
    if (!exists)
      throw routeError(404, "PAYMENT_NOT_FOUND", "Payment not found.");
    const events = await ManualPaymentAuditEvent.find({
      paymentId: req.params.id,
    })
      .populate("actorUserId", "name")
      .sort({ createdAt: 1 })
      .lean();
    return res.json({ events });
  } catch (error) {
    return next(error);
  }
});

router.get("/summary", async (req, res, next) => {
  try {
    const dateFilter = parseDateRange(req.query);
    const [statusRows, revenueRows] = await Promise.all([
      ManualPayment.aggregate([
        { $match: dateFilter },
        {
          $group: {
            _id: "$status",
            count: { $sum: decimal("1") },
            amountCents: { $sum: "$amountCents" },
          },
        },
      ]),
      ManualPayment.aggregate([
        { $match: { ...dateFilter, status: "verified" } },
        { $group: { _id: "$category", amountCents: { $sum: "$amountCents" } } },
      ]),
    ]);
    const statuses = Object.fromEntries(
      statusRows.map((row) => [
        row._id,
        { count: asString(row.count), amountCents: asString(row.amountCents) },
      ]),
    );
    const revenueByCategory = Object.fromEntries(
      revenueRows.map((row) => [row._id, asString(row.amountCents)]),
    );
    const commissionCents = BigInt(revenueByCategory.commission || "0");
    const serviceFeeCents = BigInt(revenueByCategory.service_fee || "0");
    const subscriptionCents = BigInt(revenueByCategory.subscription || "0");
    return res.json({
      currency: "USD",
      revenue: {
        totalCents: (
          commissionCents +
          serviceFeeCents +
          subscriptionCents
        ).toString(),
        subscriptionCents: subscriptionCents.toString(),
        commissionCents: commissionCents.toString(),
        serviceFeeCents: serviceFeeCents.toString(),
      },
      statuses: Object.fromEntries(
        ["pending", "verified", "rejected"].map((status) => [
          status,
          statuses[status] || { count: "0", amountCents: "0" },
        ]),
      ),
    });
  } catch (error) {
    return next(error);
  }
});

const transition = (action) => async (req, res, next) => {
  let session = null;
  try {
    session = await mongoose.startSession();
    await assertRequiredManualFinanceIndexes();
    if (!mongoose.isValidObjectId(req.params.id))
      throw routeError(400, "VALIDATION_ERROR", "Invalid payment ID.");
    const reason = req.body?.reason;
    if (
      action === "rejected" &&
      (typeof reason !== "string" ||
        reason.trim().length < 3 ||
        reason.trim().length > 1000)
    ) {
      throw routeError(
        400,
        "VALIDATION_ERROR",
        "Rejection reason must contain 3 to 1000 characters.",
      );
    }
    let output;
    await session.withTransaction(async () => {
      const payment = await ManualPayment.findOne({
        _id: req.params.id,
        status: "pending",
      }).session(session);
      if (!payment) {
        const exists = await ManualPayment.exists({
          _id: req.params.id,
        }).session(session);
        throw exists
          ? routeError(
              409,
              "PAYMENT_ALREADY_REVIEWED",
              "Payment has already been reviewed.",
            )
          : routeError(404, "PAYMENT_NOT_FOUND", "Payment not found.");
      }
      const now = new Date();
      if (action === "verified") {
        payment.status = "verified";
        payment.verifiedBy = req.user._id;
        payment.verifiedAt = now;
        payment.rejectedBy = null;
        payment.rejectedAt = null;
        payment.rejectionReason = "";
      } else {
        payment.status = "rejected";
        payment.rejectedBy = req.user._id;
        payment.rejectedAt = now;
        payment.rejectionReason = reason.trim();
        payment.verifiedBy = null;
        payment.verifiedAt = null;
      }
      await payment.save({ session, validateBeforeSave: true });
      const [event] = await ManualPaymentAuditEvent.create(
        [
          {
            paymentId: payment._id,
            action,
            actorUserId: req.user._id,
            fromStatus: "pending",
            toStatus: action,
            reason: action === "rejected" ? reason.trim() : "",
          },
        ],
        { session },
      );
      output = { payment: safePayment(payment), event };
    });
    return res.json(output);
  } catch (error) {
    if (
      error.hasErrorLabel?.("TransientTransactionError") ||
      error.code === 112
    ) {
      try {
        const payment = await ManualPayment.findById(req.params.id).lean();
        if (payment && payment.status !== "pending")
          throw routeError(
            409,
            "PAYMENT_ALREADY_REVIEWED",
            "Payment has already been reviewed.",
          );
      } catch (lookupError) {
        if (lookupError.status) return next(lookupError);
      }
      return next(
        routeError(
          409,
          "FINANCE_WRITE_CONFLICT",
          "The finance write conflicted. Please retry the request.",
        ),
      );
    }
    return next(error);
  } finally {
    if (session) await session.endSession();
  }
};

router.patch("/payments/:id/verify", transition("verified"));
router.patch("/payments/:id/reject", transition("rejected"));

router.use((error, req, res, next) => {
  if (error.status)
    return res
      .status(error.status)
      .json({ code: error.code, message: error.message });
  if (error.code === 11000 && error.keyPattern?.paymentId)
    return res
      .status(409)
      .json({
        code: "PAYMENT_ALREADY_REVIEWED",
        message: "Payment has already been reviewed.",
      });
  return next(error);
});

module.exports = router;
