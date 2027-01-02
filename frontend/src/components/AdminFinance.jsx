import { useCallback, useEffect, useMemo, useState } from "react";
import { AlertCircle, CheckCircle, CircleDollarSign, Clock3, Layers3, ReceiptText, RefreshCw, RotateCcw, Search, Wrench } from "lucide-react";
import {
  createManualPayment,
  fetchManualPaymentAudit,
  fetchManualFinanceSummary,
  fetchManualPayments,
  formatFinanceCount,
  formatUsdCents,
  rejectManualPayment,
  verifyManualPayment,
} from "../api/adminFinance";
import translations from "../translations/translations";
import { formatLocalDateInput } from "../utils/localDate.js";
import {
  buildManualFinanceHistoryParams,
  createEmptyManualFinanceFilters,
  resetManualFinanceHistory,
} from "../utils/manualFinanceHistory.js";

const CATEGORIES = ["commission", "service_fee", "subscription"];
const EMPTY_SUMMARY = {
  revenue: { totalCents: "0", subscriptionCents: "0", commissionCents: "0", serviceFeeCents: "0" },
  statuses: Object.fromEntries(["pending", "verified", "rejected"].map((status) => [status, { count: "0", amountCents: "0" }])),
};
const newKey = () => globalThis.crypto?.randomUUID?.() || `${Date.now()}-${Math.random().toString(36).slice(2)}`;

export default function AdminFinance({ language = "en" }) {
  const en = language === "en";
  const tr = useCallback((so, english) => (en ? english : so), [en]);
  const financeText = translations[en ? "en" : "so"].adminFinance;
  const [summary, setSummary] = useState(EMPTY_SUMMARY);
  const [payments, setPayments] = useState([]);
  const [pagination, setPagination] = useState({ page: 1, limit: 20, total: "0", totalPages: "0" });
  const [filters, setFilters] = useState(createEmptyManualFinanceFilters);
  const [page, setPage] = useState(1);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState(null);
  const [saving, setSaving] = useState(false);
  const [reviewingId, setReviewingId] = useState("");
  const [verifyTarget, setVerifyTarget] = useState(null);
  const [rejectTarget, setRejectTarget] = useState(null);
  const [rejectReason, setRejectReason] = useState("");
  const [auditTarget, setAuditTarget] = useState(null);
  const [auditEvents, setAuditEvents] = useState([]);
  const [auditLoading, setAuditLoading] = useState(false);
  const [auditError, setAuditError] = useState("");
  const [idempotencyKey, setIdempotencyKey] = useState(newKey);
  const [form, setForm] = useState({ category: "commission", amount: "", paymentDate: formatLocalDateInput(), externalReference: "", description: "" });

  const params = useMemo(() => buildManualFinanceHistoryParams(page, filters), [page, filters]);

  const fetchData = useCallback(async () => Promise.all([
    fetchManualFinanceSummary({ from: filters.from || undefined, to: filters.to || undefined }),
    fetchManualPayments(params),
  ]), [filters.from, filters.to, params]);

  const applyData = (summaryResponse, paymentResponse) => {
      setSummary(summaryResponse.data);
      setPayments(paymentResponse.data.payments || []);
      setPagination(paymentResponse.data.pagination);
  };

  useEffect(() => {
    let active = true;
    const initialLoad = async () => {
      try {
        const [summaryResponse, paymentResponse] = await fetchData();
        if (active) applyData(summaryResponse, paymentResponse);
      } catch {
        if (active) setError(tr("Maaliyadda lama soo gelin karin. Mar kale isku day.", "Finance data could not be loaded. Please try again."));
      } finally {
        if (active) setLoading(false);
      }
    };
    initialLoad();
    return () => { active = false; };
  }, [fetchData, tr]);

  const load = useCallback(async (quiet = false) => {
    if (quiet) setRefreshing(true); else setLoading(true);
    setError("");
    try {
      const [summaryResponse, paymentResponse] = await fetchData();
      applyData(summaryResponse, paymentResponse);
    } catch {
      setError(tr("Maaliyadda lama soo gelin karin. Mar kale isku day.", "Finance data could not be loaded. Please try again."));
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, [fetchData, tr]);

  const updateFilter = (key, value) => {
    setPage(1);
    setFilters((previous) => ({ ...previous, [key]: value }));
  };
  const resetHistory = () => {
    const reset = resetManualFinanceHistory();
    setFilters(reset.filters);
    setPage(reset.page);
  };
  const updateForm = (key, value) => {
    setForm((previous) => ({ ...previous, [key]: value }));
    setIdempotencyKey(newKey());
  };

  const loadAudit = async (payment) => {
    setAuditLoading(true);
    setAuditError("");
    try {
      const response = await fetchManualPaymentAudit(payment._id);
      setAuditEvents(response.data.events || []);
    } catch {
      setAuditError(tr("Taariikhda dhacdooyinka lama soo gelin karin.", "Audit history could not be loaded."));
    } finally {
      setAuditLoading(false);
    }
  };
  const openAudit = (payment) => {
    setAuditTarget(payment);
    setAuditEvents([]);
    void loadAudit(payment);
  };

  const submitPayment = async (event) => {
    event.preventDefault();
    setSaving(true);
    setNotice(null);
    try {
      await createManualPayment(form, idempotencyKey);
      setNotice({ ok: true, message: tr("Lacag-bixinta waa la diiwaangeliyay iyadoo sugaysa xaqiijin.", "Payment recorded as pending verification.") });
      setForm({ category: "commission", amount: "", paymentDate: formatLocalDateInput(), externalReference: "", description: "" });
      setIdempotencyKey(newKey());
      await load(true);
    } catch (requestError) {
      const code = requestError?.response?.data?.code;
      setNotice({ ok: false, message: code === "IDEMPOTENCY_KEY_REUSED" ? tr("Furaha codsiga xog kale ayuu leeyahay. Xogta hubi oo mar kale isku day.", "This request key belongs to different data. Check the form and retry.") : tr("Lacag-bixinta lama diiwaangelin karin. Mar kale isku day.", "Payment could not be recorded. Please retry the same submission.") });
    } finally { setSaving(false); }
  };

  const verify = async () => {
    if (!verifyTarget) return;
    setReviewingId(verifyTarget._id);
    try {
      await verifyManualPayment(verifyTarget._id);
      setNotice({ ok: true, message: tr("Lacag-bixinta waa la xaqiijiyay.", "Payment verified.") });
      setVerifyTarget(null);
      await load(true);
    } catch { setNotice({ ok: false, message: tr("Lacag-bixinta lama xaqiijin karin.", "Payment could not be verified.") }); }
    finally { setReviewingId(""); }
  };

  const reject = async (event) => {
    event.preventDefault();
    if (!rejectTarget || rejectReason.trim().length < 3) return;
    setReviewingId(rejectTarget._id);
    try {
      await rejectManualPayment(rejectTarget._id, rejectReason.trim());
      setNotice({ ok: true, message: tr("Lacag-bixinta waa la diiday.", "Payment rejected.") });
      setRejectTarget(null);
      setRejectReason("");
      await load(true);
    } catch { setNotice({ ok: false, message: tr("Lacag-bixinta lama diidi karin.", "Payment could not be rejected.") }); }
    finally { setReviewingId(""); }
  };

  const cards = [
    { label: financeText.totalRevenue, cents: summary.revenue?.totalCents, Icon: CircleDollarSign, theme: "emerald" },
    { label: financeText.totalSubscription, cents: summary.revenue?.subscriptionCents, Icon: Layers3, theme: "sky" },
    { label: financeText.totalCommission, cents: summary.revenue?.commissionCents, Icon: ReceiptText, theme: "violet" },
    { label: financeText.totalServiceFee, cents: summary.revenue?.serviceFeeCents, Icon: Wrench, theme: "amber" },
  ];
  const statusLabels = { pending: tr("Sugaya", "Pending"), verified: tr("La xaqiijiyay", "Verified"), rejected: tr("La diiday", "Rejected") };
  const categoryLabels = { commission: tr("Guddiga", "Commission"), service_fee: tr("Khidmad Adeeg", "Service Fee"), subscription: tr("Rukun", "Subscription") };
  const dateLabel = (value) => value ? new Date(value).toLocaleDateString(en ? "en-US" : "so-SO") : "—";
  const hasHistoryFilters = Object.values(filters).some(Boolean);
  const statusStyles = {
    pending: "border-amber-200 bg-amber-50 text-amber-800",
    verified: "border-emerald-200 bg-emerald-50 text-emerald-800",
    rejected: "border-rose-200 bg-rose-50 text-rose-800",
  };

  return (
    <section className="space-y-7" aria-label={financeText.title}>
      <header className="flex flex-col gap-4 rounded-2xl border border-slate-200 bg-gradient-to-br from-white via-white to-emerald-50/70 p-5 shadow-sm sm:flex-row sm:items-center sm:justify-between sm:p-7">
        <div>
          <p className="text-xs font-bold uppercase tracking-[0.16em] text-emerald-700">{tr("Maaliyadda Maamulka", "Admin finance")}</p>
          <h2 className="mt-1 text-2xl font-extrabold tracking-tight text-slate-950 sm:text-3xl">{financeText.title}</h2>
          <p className="mt-2 max-w-2xl text-sm leading-6 text-slate-600">{financeText.description}</p>
        </div>
        <button type="button" onClick={() => load(true)} disabled={refreshing} className="inline-flex min-h-10 items-center justify-center gap-2 rounded-xl border border-slate-300 bg-white px-4 py-2 text-sm font-bold text-slate-700 shadow-sm transition hover:border-slate-400 hover:bg-slate-50 disabled:cursor-wait disabled:opacity-60">
          <RefreshCw className={`h-4 w-4 ${refreshing ? "animate-spin" : ""}`} />{financeText.refresh}
        </button>
      </header>

      {notice && <div role="status" className={`flex items-start gap-3 rounded-xl border p-4 text-sm shadow-sm ${notice.ok ? "border-emerald-200 bg-emerald-50 text-emerald-800" : "border-rose-200 bg-rose-50 text-rose-800"}`}>
        {notice.ok ? <CheckCircle className="mt-0.5 h-5 w-5 shrink-0" /> : <AlertCircle className="mt-0.5 h-5 w-5 shrink-0" />}
        <span>{notice.message}</span>
      </div>}
      {error && <div role="alert" className="flex flex-col gap-3 rounded-xl border border-rose-200 bg-rose-50 p-4 text-sm text-rose-800 sm:flex-row sm:items-center sm:justify-between">
        <span>{error}</span><button type="button" className="font-bold underline underline-offset-2" onClick={() => load()}>{financeText.retry}</button>
      </div>}

      {loading ? <div role="status" className="rounded-2xl border border-slate-200 bg-white p-12 text-center text-sm font-medium text-slate-500 shadow-sm">{tr("Xogta maaliyadda ayaa la soo rarayaa…", "Loading finance data…")}</div> : <>
        <section aria-label={tr("Soo koobid", "Revenue summary")}>
          <div className="mb-3 flex items-end justify-between gap-3">
            <div><h3 className="text-lg font-bold tracking-tight text-slate-900">{tr("Soo koobidda Dakhliga", "Revenue overview")}</h3><p className="mt-1 text-sm text-slate-500">{tr("Dakhliga la xaqiijiyay oo keliya", "Verified payments only")}</p></div>
          </div>
          <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
            {cards.map(({ label, cents, Icon, theme }) => <article key={label} className="group relative overflow-hidden rounded-2xl border border-slate-200 bg-white p-5 shadow-sm transition hover:-translate-y-0.5 hover:shadow-md">
              <div className={`absolute inset-x-0 top-0 h-1 ${theme === "emerald" ? "bg-emerald-500" : theme === "sky" ? "bg-sky-500" : theme === "violet" ? "bg-violet-500" : "bg-amber-500"}`} />
              <div className="flex items-start justify-between gap-3">
                <div><p className="text-xs font-bold uppercase tracking-wider text-slate-500">{label}</p><p className="mt-3 break-all text-2xl font-extrabold tracking-tight text-slate-950 sm:text-[1.7rem]">{formatUsdCents(cents || "0", language)}</p></div>
                <span className={`rounded-xl p-2.5 ${theme === "emerald" ? "bg-emerald-50 text-emerald-700" : theme === "sky" ? "bg-sky-50 text-sky-700" : theme === "violet" ? "bg-violet-50 text-violet-700" : "bg-amber-50 text-amber-700"}`}><Icon className="h-5 w-5" /></span>
              </div>
            </article>)}
          </div>
        </section>

        <section aria-label={tr("Kooban Xaaladaha", "Payment status summary")} className="grid gap-3 sm:grid-cols-3">
          {["pending", "verified", "rejected"].map((status) => <article key={status} className="flex items-center justify-between gap-4 rounded-2xl border border-slate-200 bg-white p-4 shadow-sm sm:p-5">
            <div><span className={`inline-flex rounded-full border px-2.5 py-1 text-xs font-bold ${statusStyles[status]}`}>{statusLabels[status]}</span><p className="mt-3 text-2xl font-extrabold tracking-tight text-slate-900">{formatFinanceCount(summary.statuses?.[status]?.count || "0", language)}</p><p className="mt-0.5 text-xs font-medium text-slate-500">{tr("lacag-bixin", "payments")}</p><p className="mt-2 text-sm font-semibold tabular-nums text-slate-700">{formatUsdCents(summary.statuses?.[status]?.amountCents || "0", language)}</p></div>
            {status === "pending" ? <Clock3 className="h-8 w-8 text-amber-500" /> : status === "verified" ? <CheckCircle className="h-8 w-8 text-emerald-600" /> : <AlertCircle className="h-8 w-8 text-rose-500" />}
          </article>)}
        </section>

        <section className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm">
          <header className="border-b border-slate-200 bg-slate-50/70 px-5 py-4 sm:px-6">
            <h3 className="text-lg font-bold tracking-tight text-slate-900">{financeText.recordPayment}</h3>
            <p className="mt-1 text-sm text-slate-500">{tr("Lacag-bixinnada cusub waxay ku bilaabmaan sugitaan.", "New payments start in Pending status.")}</p>
          </header>
          <form onSubmit={submitPayment} className="grid gap-x-4 gap-y-4 p-5 sm:grid-cols-2 sm:p-6 xl:grid-cols-4" aria-label={financeText.recordPayment}>
            <label className="grid gap-1.5 text-sm font-semibold text-slate-700">{financeText.category}
              <select value={form.category} onChange={(event) => updateForm("category", event.target.value)} className="min-h-11 rounded-xl border border-slate-300 bg-white px-3 text-sm font-medium text-slate-900 outline-none transition focus:border-emerald-600 focus:ring-2 focus:ring-emerald-100">{CATEGORIES.map((category) => <option key={category} value={category}>{categoryLabels[category]}</option>)}</select>
            </label>
            <label className="grid gap-1.5 text-sm font-semibold text-slate-700">{financeText.amount}
              <input required inputMode="decimal" pattern="^(0|[1-9][0-9]{0,11})(\\.[0-9]{1,2})?$" value={form.amount} onChange={(event) => updateForm("amount", event.target.value)} className="min-h-11 rounded-xl border border-slate-300 px-3 text-sm font-medium text-slate-900 outline-none transition placeholder:font-normal placeholder:text-slate-400 focus:border-emerald-600 focus:ring-2 focus:ring-emerald-100" placeholder="0.00" />
            </label>
            <label className="grid gap-1.5 text-sm font-semibold text-slate-700">{financeText.paymentDate}
              <input required type="date" value={form.paymentDate} onChange={(event) => updateForm("paymentDate", event.target.value)} className="min-h-11 rounded-xl border border-slate-300 px-3 text-sm font-medium text-slate-900 outline-none transition focus:border-emerald-600 focus:ring-2 focus:ring-emerald-100" />
            </label>
            <label className="grid gap-1.5 text-sm font-semibold text-slate-700">{financeText.externalReference}
              <input maxLength={120} value={form.externalReference} onChange={(event) => updateForm("externalReference", event.target.value)} className="min-h-11 rounded-xl border border-slate-300 px-3 text-sm font-medium text-slate-900 outline-none transition focus:border-emerald-600 focus:ring-2 focus:ring-emerald-100" />
            </label>
            <label className="grid gap-1.5 text-sm font-semibold text-slate-700 sm:col-span-2 xl:col-span-3">{financeText.descriptionField}
              <textarea required minLength={3} maxLength={500} value={form.description} onChange={(event) => updateForm("description", event.target.value)} className="min-h-11 rounded-xl border border-slate-300 px-3 py-2 text-sm font-medium text-slate-900 outline-none transition focus:border-emerald-600 focus:ring-2 focus:ring-emerald-100" rows={2} />
            </label>
            <div className="flex items-end sm:justify-end">
              <button type="submit" disabled={saving} className="inline-flex min-h-11 w-full items-center justify-center rounded-xl bg-emerald-700 px-5 py-2.5 text-sm font-bold text-white shadow-sm transition hover:bg-emerald-800 focus:outline-none focus:ring-2 focus:ring-emerald-500 focus:ring-offset-2 disabled:cursor-wait disabled:opacity-60 sm:w-auto">
                {saving ? tr("Waa la kaydinayaa…", "Saving…") : financeText.recordPayment}
              </button>
            </div>
          </form>
        </section>

        <section className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm">
          <header className="border-b border-slate-200 px-5 py-5 sm:px-6">
            <div className="flex flex-wrap items-end justify-between gap-3">
              <div><h3 className="text-lg font-bold tracking-tight text-slate-900">{financeText.paymentHistory}</h3><p className="mt-1 text-sm text-slate-500">{tr("Raadi oo kala shaandhee lacag-bixinnada la diiwaangeliyay.", "Search and filter recorded payments.")}</p></div>
              {refreshing && <span role="status" className="text-xs font-semibold text-slate-500">{tr("Waa la cusboonaysiinayaa…", "Refreshing…")}</span>}
            </div>
            <div className="mt-5 grid gap-3 sm:grid-cols-2 xl:grid-cols-12">
              <label className="grid gap-1.5 text-xs font-bold uppercase tracking-wide text-slate-500 xl:col-span-4">{financeText.search}
                <span className="relative"><Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" /><input aria-label={financeText.search} value={filters.search} onChange={(event) => updateFilter("search", event.target.value)} className="min-h-11 w-full rounded-xl border border-slate-300 py-2 pl-9 pr-3 text-sm font-medium normal-case tracking-normal text-slate-900 outline-none focus:border-emerald-600 focus:ring-2 focus:ring-emerald-100" placeholder={tr("Raadi tixraac ama faahfaahin", "Search reference or description")} /></span>
              </label>
              <label className="grid gap-1.5 text-xs font-bold uppercase tracking-wide text-slate-500 xl:col-span-2">{financeText.category}
                <select aria-label={financeText.category} value={filters.category} onChange={(event) => updateFilter("category", event.target.value)} className="min-h-11 rounded-xl border border-slate-300 bg-white px-3 text-sm font-medium normal-case tracking-normal text-slate-900 outline-none focus:border-emerald-600 focus:ring-2 focus:ring-emerald-100"><option value="">{financeText.allCategories}</option>{CATEGORIES.map((category) => <option key={category} value={category}>{categoryLabels[category]}</option>)}</select>
              </label>
              <label className="grid gap-1.5 text-xs font-bold uppercase tracking-wide text-slate-500 xl:col-span-2">{financeText.status}
                <select aria-label={financeText.status} value={filters.status} onChange={(event) => updateFilter("status", event.target.value)} className="min-h-11 rounded-xl border border-slate-300 bg-white px-3 text-sm font-medium normal-case tracking-normal text-slate-900 outline-none focus:border-emerald-600 focus:ring-2 focus:ring-emerald-100"><option value="">{financeText.allStatuses}</option>{["pending", "verified", "rejected"].map((status) => <option key={status} value={status}>{statusLabels[status]}</option>)}</select>
              </label>
              <label className="grid gap-1.5 text-xs font-bold uppercase tracking-wide text-slate-500 xl:col-span-2">{financeText.startDate}
                <input aria-label={financeText.startDate} type="date" value={filters.from} onChange={(event) => updateFilter("from", event.target.value)} className="min-h-11 rounded-xl border border-slate-300 px-3 text-sm font-medium normal-case tracking-normal text-slate-900 outline-none focus:border-emerald-600 focus:ring-2 focus:ring-emerald-100" />
              </label>
              <label className="grid gap-1.5 text-xs font-bold uppercase tracking-wide text-slate-500 xl:col-span-2">{financeText.endDate}
                <input aria-label={financeText.endDate} type="date" value={filters.to} onChange={(event) => updateFilter("to", event.target.value)} className="min-h-11 rounded-xl border border-slate-300 px-3 text-sm font-medium normal-case tracking-normal text-slate-900 outline-none focus:border-emerald-600 focus:ring-2 focus:ring-emerald-100" />
              </label>
              <div className="flex items-end xl:col-span-12 xl:justify-end">
                <button type="button" onClick={resetHistory} disabled={!hasHistoryFilters && page === 1} className="inline-flex min-h-10 w-full items-center justify-center gap-2 rounded-xl border border-slate-300 bg-white px-4 py-2 text-sm font-bold text-slate-700 transition hover:border-slate-400 hover:bg-slate-50 disabled:cursor-default disabled:opacity-45 sm:w-auto">
                  <RotateCcw className="h-4 w-4" />{financeText.resetFilters}
                </button>
              </div>
            </div>
          </header>

          {payments.length === 0 ? <div className="px-5 py-12 text-center sm:px-8">
            <div className="mx-auto flex h-11 w-11 items-center justify-center rounded-full bg-slate-100 text-slate-500"><Search className="h-5 w-5" /></div>
            <p className="mt-3 text-sm font-semibold text-slate-700">{hasHistoryFilters ? financeText.noResults : financeText.noPayments}</p>
            {hasHistoryFilters && <button type="button" onClick={resetHistory} className="mt-3 text-sm font-bold text-emerald-700 underline underline-offset-2">{financeText.resetFilters}</button>}
          </div> : <div className="overflow-x-auto">
            <table className="w-full min-w-[980px] text-left text-sm">
              <thead className="bg-slate-50 text-[11px] font-bold uppercase tracking-wider text-slate-500"><tr>
                <th className="px-4 py-3">{financeText.date}</th><th className="px-4 py-3">{financeText.reference}</th><th className="px-4 py-3">{financeText.category}</th><th className="px-4 py-3">{financeText.descriptionField}</th><th className="px-4 py-3">{financeText.amount}</th><th className="px-4 py-3">{financeText.status}</th><th className="px-4 py-3">{financeText.recordedBy}</th><th className="px-4 py-3">{financeText.actions}</th>
              </tr></thead>
              <tbody className="divide-y divide-slate-100">{payments.map((payment) => <tr key={payment._id} className="align-top transition hover:bg-slate-50/80">
                <td className="whitespace-nowrap px-4 py-4 text-slate-600">{dateLabel(payment.paymentDate)}</td>
                <td className="px-4 py-4 font-mono text-xs font-semibold text-slate-700">{payment.reference}</td>
                <td className="px-4 py-4 font-medium text-slate-700">{categoryLabels[payment.category] || payment.category}</td>
                <td className="max-w-xs px-4 py-4 text-slate-600"><span className="line-clamp-2">{payment.description}</span></td>
                <td className="whitespace-nowrap px-4 py-4 font-bold tabular-nums text-slate-900">{formatUsdCents(payment.amountCents, language)}</td>
                <td className="max-w-[230px] px-4 py-4"><span className={`inline-flex rounded-full border px-2.5 py-1 text-xs font-bold ${statusStyles[payment.status] || "border-slate-200 bg-slate-50 text-slate-700"}`}>{statusLabels[payment.status] || payment.status}</span>{payment.rejectionReason ? <span className="mt-2 block break-words text-xs leading-5 text-rose-700">{financeText.reasonLabel}: {payment.rejectionReason}</span> : null}</td>
                <td className="px-4 py-4 text-slate-600">{payment.recordedBy?.name || "—"}</td>
                <td className="px-4 py-4"><div className="flex min-w-[150px] flex-wrap gap-2">
                  {payment.status === "pending" && <><button type="button" disabled={reviewingId === payment._id} onClick={() => setVerifyTarget(payment)} className="rounded-lg bg-emerald-700 px-2.5 py-1.5 text-xs font-bold text-white transition hover:bg-emerald-800 disabled:opacity-50">{financeText.verified}</button><button type="button" disabled={reviewingId === payment._id} onClick={() => { setRejectTarget(payment); setRejectReason(""); }} className="rounded-lg bg-rose-700 px-2.5 py-1.5 text-xs font-bold text-white transition hover:bg-rose-800 disabled:opacity-50">{financeText.rejected}</button></>}
                  <button type="button" onClick={() => openAudit(payment)} className="rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs font-bold text-slate-700 transition hover:bg-slate-50">{financeText.viewAudit}</button>
                </div></td>
              </tr>)}</tbody>
            </table>
          </div>}
          <footer className="flex flex-col gap-3 border-t border-slate-200 px-4 py-3 text-sm text-slate-600 sm:flex-row sm:items-center sm:justify-between sm:px-5">
            <span>{tr("Bogga", "Page")} {formatFinanceCount(String(pagination.page), language)} / {formatFinanceCount(String(BigInt(pagination.totalPages || "0") > 0n ? pagination.totalPages : "1"), language)} · {formatFinanceCount(pagination.total || "0", language)} {tr("diiwaan", "records")}</span>
            <div className="flex gap-2"><button type="button" disabled={page <= 1} onClick={() => setPage((value) => value - 1)} className="rounded-lg border border-slate-300 px-3 py-1.5 font-semibold transition hover:bg-slate-50 disabled:opacity-40">{tr("Hore", "Previous")}</button><button type="button" disabled={BigInt(page) >= BigInt(pagination.totalPages || "0")} onClick={() => setPage((value) => value + 1)} className="rounded-lg border border-slate-300 px-3 py-1.5 font-semibold transition hover:bg-slate-50 disabled:opacity-40">{tr("Xiga", "Next")}</button></div>
          </footer>
        </section>
      </>}

      {verifyTarget && <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-4"><div role="alertdialog" aria-modal="true" className="w-full max-w-md space-y-4 rounded-2xl bg-white p-6 shadow-xl"><h3 className="text-lg font-bold">{tr("Xaqiiji Lacag-bixinta", "Verify Payment")}</h3><p className="text-sm text-slate-600">{tr("Ma xaqiijinaysaa lacag-bixintan?", "Verify this payment?")} {verifyTarget.reference}</p><div className="flex justify-end gap-2"><button type="button" onClick={() => setVerifyTarget(null)} className="rounded-xl border border-slate-300 px-4 py-2 text-sm font-semibold">{tr("Ka noqo", "Cancel")}</button><button type="button" disabled={reviewingId === verifyTarget._id} onClick={verify} className="rounded-xl bg-emerald-700 px-4 py-2 text-sm font-bold text-white disabled:opacity-50">{tr("Xaqiiji", "Verify")}</button></div></div></div>}
      {rejectTarget && <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-4"><form onSubmit={reject} role="alertdialog" aria-modal="true" aria-labelledby="finance-rejection-title" className="w-full max-w-md space-y-4 rounded-2xl bg-white p-6 shadow-xl"><h3 id="finance-rejection-title" className="text-lg font-bold">{financeText.rejectionReason}</h3><p className="text-sm text-slate-600">{rejectTarget.reference}</p><textarea required minLength={3} maxLength={1000} value={rejectReason} onChange={(event) => setRejectReason(event.target.value)} className="w-full rounded-xl border border-slate-300 p-3 outline-none focus:border-rose-600 focus:ring-2 focus:ring-rose-100" rows={4} /><div className="flex justify-end gap-2"><button type="button" onClick={() => setRejectTarget(null)} className="rounded-xl border border-slate-300 px-4 py-2 text-sm font-semibold">{tr("Ka noqo", "Cancel")}</button><button type="submit" disabled={rejectReason.trim().length < 3 || reviewingId === rejectTarget._id} className="rounded-xl bg-rose-700 px-4 py-2 text-sm font-bold text-white disabled:opacity-50">{financeText.confirmRejection}</button></div></form></div>}
      {auditTarget && <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-4"><section role="dialog" aria-modal="true" aria-labelledby="finance-audit-title" className="max-h-[85vh] w-full max-w-2xl overflow-y-auto rounded-2xl bg-white p-6 shadow-xl"><header className="flex items-start justify-between gap-4"><div><h3 id="finance-audit-title" className="text-lg font-bold">{financeText.auditHistory}</h3><p className="mt-1 text-sm text-slate-600">{auditTarget.reference}</p></div><button type="button" onClick={() => setAuditTarget(null)} className="rounded-xl border border-slate-300 px-3 py-2 text-sm font-semibold">{financeText.close}</button></header>{auditLoading ? <p role="status" className="py-8 text-center text-sm text-slate-500">{financeText.auditLoading}</p> : auditError ? <div role="alert" className="mt-4 rounded-xl border border-rose-200 bg-rose-50 p-3 text-sm text-rose-800">{auditError}<button type="button" onClick={() => void loadAudit(auditTarget)} className="ml-3 font-bold underline">{financeText.retry}</button></div> : auditEvents.length === 0 ? <p className="py-8 text-center text-sm text-slate-500">{financeText.auditEmpty}</p> : <ol className="mt-5 space-y-3">{auditEvents.map((event) => <li key={event._id} className="rounded-xl border border-slate-200 p-4"><p className="font-semibold">{({ created: financeText.eventCreated, verified: financeText.eventVerified, rejected: financeText.eventRejected })[event.action] || event.action}</p><p className="mt-1 text-sm text-slate-600">{financeText.actor}: {event.actorUserId?.name || financeText.unknownActor}</p><p className="text-sm text-slate-600">{event.createdAt ? new Date(event.createdAt).toLocaleString(en ? "en-US" : "so-SO") : "—"}</p>{event.reason ? <p className="mt-2 break-words text-sm">{financeText.reasonLabel}: {event.reason}</p> : null}</li>)}</ol>}</section></div>}
    </section>
  );
}
