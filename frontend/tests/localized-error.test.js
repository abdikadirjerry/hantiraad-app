import { test } from "node:test";
import assert from "node:assert/strict";

import translations from "../src/translations/translations.js";
import {
  getApiErrorKey,
  getApiErrorMessage,
} from "../src/utils/localizedError.js";

const makeT = (language) => (key) =>
  key
    .split(".")
    .reduce((current, part) => current?.[part], translations[language]) ?? key;

const apiError = (code, message, extra = {}) => ({
  response: { data: { code, message, ...extra } },
});

test("maps stable backend codes to Somali and English messages", () => {
  const rateLimited = apiError("RATE_LIMITED", "Too many inquiries submitted.");
  assert.equal(getApiErrorMessage(rateLimited, makeT("so"), "FB"), makeT("so")("errors.rateLimited"));
  assert.equal(getApiErrorMessage(rateLimited, makeT("en"), "FB"), makeT("en")("errors.rateLimited"));
  assert.notEqual(makeT("so")("errors.rateLimited"), makeT("en")("errors.rateLimited"));

  const notFound = apiError("PROPERTY_NOT_FOUND", "Property not found.");
  assert.equal(getApiErrorKey(notFound), "errors.propertyNotFound");
  assert.equal(getApiErrorMessage(notFound, makeT("so"), "FB"), "Hantida lama helin.");
  assert.equal(getApiErrorMessage(notFound, makeT("en"), "FB"), "Property not found.");
});

test("maps authentication and registration validation codes to the intended messages", () => {
  assert.equal(getApiErrorKey(apiError("INVALID_CREDENTIALS", "Invalid email or password.")), "errors.invalidCredentials");
  assert.equal(getApiErrorKey(apiError("TOKEN_INVALID", "Invalid or expired authentication token.")), "errors.tokenInvalid");
  assert.equal(getApiErrorKey(apiError("ACCOUNT_DEACTIVATED", "Your account has been deactivated.")), "errors.accountDeactivated");
  assert.equal(getApiErrorKey(apiError("EMAIL_ALREADY_EXISTS", "An account with this email already exists.")), "errors.emailAlreadyExists");
  assert.equal(getApiErrorKey(apiError("INVALID_EMAIL", "Please provide a valid email address.")), "errors.invalidEmail");
  assert.equal(getApiErrorKey(apiError("PASSWORD_UNCHANGED", "New password must be different.")), "errors.passwordUnchanged");
  assert.equal(getApiErrorKey(apiError("CURRENT_PASSWORD_INVALID", "Current password is incorrect.")), "errors.currentPasswordInvalid");
  assert.match(getApiErrorMessage(apiError("EMAIL_ALREADY_EXISTS", "duplicate"), makeT("en"), "fallback"), /already exists/i);
  assert.equal(
    getApiErrorMessage(apiError("CURRENT_PASSWORD_INVALID", "Current password is incorrect."), makeT("en"), "fallback"),
    "The current password you entered is incorrect.",
  );
  assert.equal(
    getApiErrorMessage(apiError("CURRENT_PASSWORD_INVALID", "Current password is incorrect."), makeT("so"), "fallback"),
    "Password-ka hadda aad gelisay waa khalad.",
  );
});

test("retired subscription errors no longer have user-facing translations", () => {
  const noPaidPeriod = apiError("NO_ACTIVE_PAID_PERIOD", "There is no active paid period.");
  const cancellationScheduled = apiError("CANCELLATION_SCHEDULED", "Cancellation is already scheduled.");
  assert.equal(getApiErrorKey(noPaidPeriod), null);
  assert.equal(getApiErrorKey(cancellationScheduled), null);
  assert.equal(getApiErrorMessage(noPaidPeriod, makeT("en"), "fallback"), "fallback");
});

test("maps legacy English backend messages when no code is present", () => {
  const legacy = { response: { data: { message: "Invalid email or password." } } };
  assert.equal(getApiErrorKey(legacy), "errors.invalidCredentials");
  assert.match(getApiErrorMessage(legacy, makeT("so"), "FB"), /khalad/i);

  const phone = { response: { data: { message: "Please provide a valid phone number." } } };
  assert.equal(getApiErrorKey(phone), "errors.invalidPhone");
});

test("distinguishes pending vs rejected agent approval errors", () => {
  const pending = apiError("AGENT_APPROVAL_REQUIRED", "awaiting", {
    agentApprovalStatus: "pending",
  });
  const rejected = apiError("AGENT_APPROVAL_REQUIRED", "rejected", {
    agentApprovalStatus: "rejected",
  });
  assert.equal(getApiErrorKey(pending), "errors.agentApprovalPending");
  assert.equal(getApiErrorKey(rejected), "errors.agentApprovalRejected");
});

test("maps property availability lifecycle errors to Somali and English messages", () => {
  const pending = apiError(
    "PROPERTY_AVAILABILITY_APPROVAL_REQUIRED",
    "Only approved properties can have their availability changed.",
  );
  const invalidTransition = apiError(
    "PROPERTY_AVAILABILITY_TRANSITION_INVALID",
    "This availability transition is not allowed.",
  );
  const soldTerminal = apiError(
    "PROPERTY_AVAILABILITY_SOLD_TERMINAL",
    "Sold properties cannot be reopened by an agent.",
  );

  assert.equal(
    getApiErrorMessage(pending, makeT("en"), "fallback"),
    "Wait for admin approval before changing this property's availability.",
  );
  assert.match(getApiErrorMessage(invalidTransition, makeT("so"), "fallback"), /waafaqsana/);
  assert.equal(
    getApiErrorMessage(soldTerminal, makeT("en"), "fallback"),
    "An agent cannot reopen a sold property.",
  );
});

test("falls back safely for unknown errors and missing translations", () => {
  const unknown = apiError("SOMETHING_ELSE", "Database exploded at /srv/secret");
  assert.equal(getApiErrorMessage(unknown, makeT("en"), "FB-EN"), "FB-EN");

  const missingKeyT = (key) => key; // mimics LanguageContext missing-key behavior
  assert.equal(
    getApiErrorMessage(apiError("RATE_LIMITED", "x"), missingKeyT, "FB"),
    "FB",
  );

  const thrown = new Error("Customer authentication required.");
  thrown.code = "FAVORITE_AUTH_REQUIRED";
  assert.equal(getApiErrorKey(thrown), "errors.favoriteAuthRequired");
});
