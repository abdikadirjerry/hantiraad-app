const mongoose = require("mongoose");

const PHONE_ALLOWED_PATTERN = /^[+0-9()\s-]+$/;
const OBJECT_ID_PATTERN = /^[0-9a-fA-F]{24}$/;
const MAX_PASSWORD_BYTES = 72;

const isValidPhone = (phone) => {
  if (typeof phone !== "string") return false;

  const trimmedPhone = phone.trim();

  if (!trimmedPhone || trimmedPhone.length > 20) return false;
  if (!PHONE_ALLOWED_PATTERN.test(trimmedPhone)) return false;

  const digits = trimmedPhone.replace(/\D/g, "");

  return digits.length >= 7 && digits.length <= 15;
};

const isValidObjectId = (value) =>
  typeof value === "string" &&
  OBJECT_ID_PATTERN.test(value) &&
  mongoose.Types.ObjectId.isValid(value);

const parseStrictInt = (value, fallback = null) => {
  if (value === undefined || value === null || value === "") {
    return fallback;
  }

  if (typeof value !== "string" && typeof value !== "number") {
    return null;
  }

  const normalized = String(value).trim();

  if (!/^\d+$/.test(normalized)) return null;

  const parsed = Number(normalized);

  return Number.isSafeInteger(parsed) ? parsed : null;
};

const isValidCalendarDatePart = (datePart) => {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(datePart)) return false;

  const [year, month, day] = datePart.split("-").map(Number);

  if (year < 1000 || month < 1 || month > 12 || day < 1) return false;

  const daysInMonth = new Date(Date.UTC(year, month, 0)).getUTCDate();

  return day <= daysInMonth;
};

const parseStrictIsoDate = (value, endOfDay = false) => {
  if (typeof value !== "string") return null;

  const trimmed = value.trim();

  if (!trimmed) return null;

  if (/^\d{4}-\d{2}-\d{2}$/.test(trimmed)) {
    if (!isValidCalendarDatePart(trimmed)) return null;

    const time = endOfDay ? "23:59:59.999" : "00:00:00.000";
    const date = new Date(`${trimmed}T${time}Z`);

    return Number.isNaN(date.getTime()) ? null : date;
  }

  const isoPattern =
    /^(\d{4}-\d{2}-\d{2})T\d{2}:\d{2}:\d{2}(?:\.\d{1,3})?(?:Z|[+-]\d{2}:\d{2})$/;
  const match = trimmed.match(isoPattern);

  if (!match || !isValidCalendarDatePart(match[1])) return null;

  const date = new Date(trimmed);

  return Number.isNaN(date.getTime()) ? null : date;
};

const isValidImageUrl = (value) => {
  if (typeof value !== "string") return false;

  const trimmed = value.trim();

  if (!trimmed || trimmed.length > 2048) return false;

  try {
    const url = new URL(trimmed);

    return url.protocol === "https:" && Boolean(url.hostname);
  } catch {
    return false;
  }
};

const isWithinBcryptByteLimit = (password) =>
  typeof password === "string" &&
  Buffer.byteLength(password, "utf8") <= MAX_PASSWORD_BYTES;

module.exports = {
  MAX_PASSWORD_BYTES,
  isValidPhone,
  isValidObjectId,
  parseStrictInt,
  parseStrictIsoDate,
  isValidImageUrl,
  isWithinBcryptByteLimit,
};
