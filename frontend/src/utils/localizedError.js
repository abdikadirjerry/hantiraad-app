// Maps API error codes (preferred) and legacy English backend messages
// to localized dictionary keys so users never see raw backend text in
// the wrong language. Unknown errors fall back to a localized generic
// message supplied by the caller."""

const CODE_TO_KEY = {
  VALIDATION_ERROR: "errors.validation",
  INVALID_ID: "errors.invalidId",
  INVALID_PROPERTY_ID: "errors.invalidPropertyId",
  INVALID_INQUIRY_ID: "errors.invalidInquiryId",
  PROPERTY_NOT_FOUND: "errors.propertyNotFound",
  NOT_FOUND: "errors.notFound",
  INVALID_PHONE: "errors.invalidPhone",
  INVALID_EMAIL: "errors.invalidEmail",
  EMAIL_ALREADY_EXISTS: "errors.emailAlreadyExists",
  PASSWORD_UNCHANGED: "errors.passwordUnchanged",
  CURRENT_PASSWORD_INVALID: "errors.currentPasswordInvalid",
  RATE_LIMITED: "errors.rateLimited",
  AUTH_REQUIRED: "errors.authRequired",
  TOKEN_INVALID: "errors.tokenInvalid",
  FORBIDDEN: "errors.forbidden",
  CONFLICT: "errors.conflict",
  SERVER_ERROR: "errors.serverError",
  PROPERTY_NOT_APPROVED: "errors.propertyNotApproved",
  PROPERTY_AVAILABILITY_APPROVAL_REQUIRED: "errors.propertyAvailabilityApprovalRequired",
  PROPERTY_AVAILABILITY_TRANSITION_INVALID: "errors.propertyAvailabilityTransitionInvalid",
  PROPERTY_AVAILABILITY_SOLD_TERMINAL: "errors.propertyAvailabilitySoldTerminal",
  PROPERTY_UNAVAILABLE: "errors.propertyUnavailable",
  INQUIRY_UNAVAILABLE: "errors.propertyUnavailable",
  ACCOUNT_DEACTIVATED: "errors.accountDeactivated",
  ACCOUNT_CONTEXT_REQUIRED: "errors.accountContextRequired",
  INVALID_ACCOUNT_ID: "errors.invalidAccountId",
  ACCOUNT_FORBIDDEN: "errors.accountForbidden",
  ACCOUNT_INACTIVE: "errors.accountInactive",
  ACCOUNT_PERMISSION_DENIED: "errors.accountPermissionDenied",
  INVITEE_NOT_FOUND: "errors.inviteeNotFound",
  INVITEE_INELIGIBLE: "errors.inviteeIneligible",
  AGENCY_ALREADY_JOINED: "errors.agencyAlreadyJoined",
  OWNER_REQUIRED: "errors.ownerRequired",
  CONTACT_REASSIGNMENT_REQUIRED: "errors.contactReassignmentRequired",
  INVITATION_EXISTS: "errors.invitationExists",
  MEMBERSHIP_CONFLICT: "errors.membershipConflict",
  INVITATION_EXPIRED: "errors.invitationExpired",
  INVITATION_FORBIDDEN: "errors.invitationForbidden",
  INVALID_CONTACT: "errors.invalidContact",
  AGENCY_REQUIRED: "errors.agencyRequired",
  INVALID_CREDENTIALS: "errors.invalidCredentials",
  FAVORITE_ID_MISSING: "errors.favoriteIdMissing",
  FAVORITE_AUTH_REQUIRED: "errors.favoriteAuthRequired",
  IDEMPOTENCY_KEY_REUSED: "errors.idempotencyKeyReused",
  VERIFICATION_REQUEST_EXISTS: "errors.verificationRequestExists",
  ACCOUNT_OWNER_REQUIRED: "errors.accountOwnerRequired",
  INVITATION_NOT_FOUND: "errors.invitationNotFound",
  MEMBER_NOT_FOUND: "errors.memberNotFound",
  AGENT_REQUIRED: "errors.verificationAgentRequired",
  REQUEST_REQUIRED: "errors.verificationRequestRequired",
  USER_NOT_FOUND: "errors.userNotFound",
  ACCOUNT_NOT_FOUND: "errors.notFound",
};

// Order matters: more specific patterns first.
const MESSAGE_PATTERNS = [
  [/too many|rate/i, "errors.rateLimited"],
  [/invalid or expired|token/i, "errors.tokenInvalid"],
  [/authentication required|customer authentication|log in|login required/i, "errors.authRequired"],
  [/rejected\. contact/i, "errors.agentApprovalRejected"],
  [/awaiting administrator approval|approval required/i, "errors.agentApprovalPending"],
  [/deactivat/i, "errors.accountDeactivated"],
  [/permission|another user|does not belong to you|only .*can/i, "errors.forbidden"],
  [/invalid credentials|invalid email or password|incorrect/i, "errors.invalidCredentials"],
  [/valid phone|phone number/i, "errors.invalidPhone"],
  [/property not found/i, "errors.propertyNotFound"],
  [/not currently available|no longer available|not available for inquiries/i, "errors.propertyUnavailable"],
  [/closed inquiry cannot be reopened/i, "errors.inquiryClosed"],
  [/only approved properties can be saved/i, "errors.propertyNotApproved"],
  [/property id is missing/i, "errors.favoriteIdMissing"],
  [/must contain between|must be a|enter a valid|invalid .*date|invalid .*status|invalid .*type|invalid .*category|invalid .*filter|invalid .*value|invalid .*sort|invalid .*pagination|invalid .*keyword|cannot exceed|at least/i, "errors.validation"],
  [/not found/i, "errors.notFound"],
  [/invalid .*id/i, "errors.invalidId"],
];

function keyForError(error) {
  const data = error?.response?.data;
  const code = data?.code || data?.errorCode || error?.code;

  if (code === "AGENT_APPROVAL_REQUIRED") {
    const status = data?.agentApprovalStatus;
    if (status === "rejected") return "errors.agentApprovalRejected";
    return "errors.agentApprovalPending";
  }

  if (code && CODE_TO_KEY[code]) return CODE_TO_KEY[code];

  const message = String(data?.message || error?.message || "");
  for (const [pattern, key] of MESSAGE_PATTERNS) {
    if (pattern.test(message)) return key;
  }
  return null;
}

/** Return the dictionary key for an error, or null. Lets components store
 * the key and translate at render time (so messages relocalize on switch). */
export function getApiErrorKey(error) {
  return keyForError(error);
}

/** Resolve a user-facing, localized message for an API/thrown error. */
export function getApiErrorMessage(error, t, fallbackMessage) {
  const fallback =
    fallbackMessage || (typeof t === "function" ? t("errors.generic") : "Something went wrong.");
  if (!error) return fallback;
  const key = keyForError(error);
  if (!key || typeof t !== "function") return fallback;
  const localized = t(key);
  // t() returns the raw key when a translation is missing; never show that.
  if (localized === key) return fallback;
  const details = error?.response?.data?.details || {};
  return localized
    .replaceAll("{limit}", String(Number.isFinite(details.limit) ? details.limit : ""));
}
