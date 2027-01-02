// Normalize a phone number for a wa.me link.
// - Somali local numbers (06..., 063...) get the 252 country code.
// - Numbers already carrying 252 (with or without +) are kept.
// - Other international numbers (+1..., +44...) are kept as-is.
// - Empty, non-string, malformed, or too-short/long values yield "".
export function formatWhatsAppNumber(rawPhone) {
  if (!rawPhone || typeof rawPhone !== "string") return "";

  let digits = rawPhone.replace(/\D/g, "");
  if (!digits) return "";

  // International prefix written as 00.
  if (digits.startsWith("00")) digits = digits.slice(2);

  if (digits.startsWith("252")) {
    return digits.length >= 11 && digits.length <= 15 ? digits : "";
  }

  if (digits.startsWith("0")) {
    digits = `252${digits.slice(1)}`;
    return digits.length >= 11 && digits.length <= 15 ? digits : "";
  }

  // Non-Somali international number without a leading 0: keep unchanged,
  // never prepend 252. Must look like a plausible full number.
  return digits.length >= 10 && digits.length <= 15 ? digits : "";
}
