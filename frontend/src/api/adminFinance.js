import API from "./axios.js";

const root = "/admin/finance";

export const fetchManualPayments = (params) => API.get(`${root}/payments`, { params });
export const fetchManualFinanceSummary = (params) => API.get(`${root}/summary`, { params });
export const createManualPayment = (payload, idempotencyKey) => API.post(`${root}/payments`, payload, { headers: { "Idempotency-Key": idempotencyKey } });
export const verifyManualPayment = (id) => API.patch(`${root}/payments/${id}/verify`);
export const rejectManualPayment = (id, reason) => API.patch(`${root}/payments/${id}/reject`, { reason });
export const fetchManualPaymentAudit = (id) => API.get(`${root}/payments/${id}/audit`);

export const formatUsdCents = (cents, language = "en") => {
  if (!/^\d+$/.test(String(cents ?? ""))) return "—";
  const amount = BigInt(cents);
  const whole = amount / 100n;
  const fraction = String(amount % 100n).padStart(2, "0");
  const locale = language === "en" ? "en-US" : "so-SO";
  const parts = new Intl.NumberFormat(locale, { style: "currency", currency: "USD" }).formatToParts(0);
  const integerIndex = parts.findIndex((part) => part.type === "integer");
  const decimal = parts.find((part) => part.type === "decimal")?.value || ".";
  const suffixStart = parts.findIndex((part) => part.type === "fraction") + 1;
  const prefix = parts.slice(0, integerIndex).map((part) => part.value).join("");
  const suffix = parts.slice(suffixStart).map((part) => part.value).join("");
  const groupedWhole = new Intl.NumberFormat(locale, { maximumFractionDigits: 0 }).format(whole);
  return `${prefix}${groupedWhole}${decimal}${fraction}${suffix}`; 
};

export const formatFinanceCount = (count, language = "en") => {
  if (!/^\d+$/.test(String(count ?? ""))) return "0";
  return new Intl.NumberFormat(language === "en" ? "en-US" : "so-SO").format(BigInt(count));
};
