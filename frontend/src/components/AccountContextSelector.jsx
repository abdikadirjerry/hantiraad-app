import { useLanguage } from "../context/useLanguage";
import { getApiErrorMessage } from "../utils/localizedError.js";

export default function AccountContextSelector({
  accounts,
  selectedAccountId,
  onSelect,
  loading,
  error,
  errorKey,
}) {
  const { t } = useLanguage();
  return (
    <div className="w-full max-w-xs">
      <label className="block text-xs font-semibold text-slate-600">
          {t("accountContext.selectAccount")}
          <select
            aria-label={t("accountContext.selectAccount")}
            className="mt-1 w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm font-medium text-brand-navy outline-none focus:border-brand-gold focus:ring-2 focus:ring-brand-gold/20 disabled:bg-slate-100"
            value={selectedAccountId || ""}
            onChange={(event) => onSelect(event.target.value)}
            disabled={loading || accounts.length === 0}
          >
            {!selectedAccountId && (
              <option value="">
                {loading ? t("accountContext.loading") : t("accountContext.none")}
              </option>
            )}
            {accounts.map((account) => (
              <option
                key={account._id}
                value={account._id}
                disabled={account.status !== "active"}
              >
                {account.name ||
                  t(
                    account.type === "agency"
                      ? "accountContext.agency"
                      : "accountContext.personalAccount",
                  )}
                {account.status !== "active" ? ` ${t("accountContext.inactive")}` : ""}
              </option>
            ))}
          </select>
      </label>
      {(error || errorKey) && (
        <p role="alert" className="mt-1 text-xs text-red-700">
          {errorKey
            ? t(errorKey)
            : getApiErrorMessage(error, t, t("accountContext.loadError"))}
        </p>
      )}
    </div>
  );
}
