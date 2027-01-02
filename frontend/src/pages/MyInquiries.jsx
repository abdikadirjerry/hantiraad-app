import { useState, useEffect, useCallback, useRef } from "react";
import { Link } from "react-router-dom";
import API from "../api/axios";
import DashboardLayout from "../components/DashboardLayout";
import { useLanguage } from "../context/useLanguage";
import { getApiErrorKey } from "../utils/localizedError";
import {
  MapPin,
  Clock,
  CheckCircle,
  ExternalLink,
  MessageSquare,
  AlertCircle,
  RefreshCw,
  Building2,
  CalendarDays,
  Phone,
  ArrowRight,
  Inbox,
} from "lucide-react";

const DEFAULT_IMAGE =
  "https://images.unsplash.com/photo-1564013799919-ab600027ffc6?auto=format&fit=crop&w=400&q=80";

const translate = (language, somali, english) =>
  language === "en" ? english : somali;

const toErrorState = (requestError) => ({
  key: getApiErrorKey(requestError),
  so: "Codsiyadaada lama soo heli karin. Fadlan mar kale isku day.",
  en: "Your inquiries could not be loaded. Please try again.",
});

export default function MyInquiries() {
  const { language, t } = useLanguage();

  const [inquiries, setInquiries] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [activeTab, setActiveTab] = useState("inquiries");

  const languageRef = useRef(language);
  const requestIdRef = useRef(0);

  useEffect(() => {
    languageRef.current = language;
  }, [language]);

  const STATUS_DETAILS = {
    pending: {
      label: translate(language, "Sugaya Jawaab", "Awaiting Response"),
      icon: Clock,
      className: "border-amber-200 bg-amber-50 text-amber-700",
      dotClassName: "bg-amber-500",
      accentClassName: "border-l-amber-500",
    },
    contacted: {
      label: translate(
        language,
        "Dilaalku wuu kula soo xiriiray",
        "Agent Has Contacted You",
      ),
      icon: CheckCircle,
      className: "border-sky-200 bg-sky-50 text-sky-700",
      dotClassName: "bg-sky-500",
      accentClassName: "border-l-sky-500",
    },
    closed: {
      label: translate(language, "Codsiga waa la xiray", "Inquiry Closed"),
      icon: CheckCircle,
      className: "border-slate-200 bg-slate-100 text-slate-600",
      dotClassName: "bg-slate-500",
      accentClassName: "border-l-slate-400",
    },
  };

  const loadInquiries = useCallback(async () => {
    const currentRequestId = ++requestIdRef.current;

    setLoading(true);
    setError("");

    try {
      const { data } = await API.get("/inquiries/my-inquiries");

      if (!Array.isArray(data)) {
        throw new Error(
          translate(
            languageRef.current,
            "Xogta codsiyada ma laha qaab sax ah.",
            "The inquiry data has an invalid format.",
          ),
        );
      }

      if (currentRequestId === requestIdRef.current) {
        setInquiries(data);
      }
    } catch (requestError) {
      if (currentRequestId === requestIdRef.current) {
        setError(toErrorState(requestError));
      }
    } finally {
      if (currentRequestId === requestIdRef.current) {
        setLoading(false);
      }
    }
  }, []);

  useEffect(() => {
    let isActive = true;

    Promise.resolve().then(() => {
      if (isActive) {
        loadInquiries();
      }
    });

    return () => {
      isActive = false;
      requestIdRef.current += 1;
    };
  }, [loadInquiries]);

  const menuItems = [
    {
      id: "inquiries",
      label: translate(language, "Codsiyadayda", "My Inquiries"),
      icon: MessageSquare,
      badge: inquiries.length,
    },
  ];

  const formatDate = (date) => {
    if (!date) return "—";

    const parsedDate = new Date(date);

    if (Number.isNaN(parsedDate.getTime())) return "—";

    return parsedDate.toLocaleDateString(
      language === "en" ? "en-US" : "so-SO",
      {
        year: "numeric",
        month: "short",
        day: "numeric",
      },
    );
  };

  const pendingCount = inquiries.filter(
    (inquiry) => inquiry.status === "pending",
  ).length;

  const contactedCount = inquiries.filter(
    (inquiry) => inquiry.status === "contacted",
  ).length;

  const closedCount = inquiries.filter(
    (inquiry) => inquiry.status === "closed",
  ).length;

  return (
    <DashboardLayout
      title={translate(
        language,
        "Xarunta Macmiilka (My Inquiries)",
        "Customer Center (My Inquiries)",
      )}
      menuItems={menuItems}
      activeTab={activeTab}
      setActiveTab={setActiveTab}
    >
      <div className="space-y-6">
        {/* Page Header */}
        <section className="relative overflow-hidden rounded-3xl bg-brand-navy p-6 text-white shadow-lg sm:p-8">
          <div className="pointer-events-none absolute -right-16 -top-20 h-64 w-64 rounded-full border border-white/10" />
          <div className="pointer-events-none absolute -right-4 -top-8 h-44 w-44 rounded-full border border-brand-gold/20" />

          <div className="relative z-10 flex flex-col justify-between gap-5 sm:flex-row sm:items-center">
            <div>
              <div className="mb-3 inline-flex items-center gap-2 rounded-full border border-brand-gold/30 bg-brand-gold/10 px-3 py-1.5 text-xs font-semibold text-brand-gold">
                <MessageSquare className="h-3.5 w-3.5" />
                {translate(language, "Xarunta Macmiilka", "Customer Center")}
              </div>

              <h2 className="text-2xl font-bold tracking-tight sm:text-3xl">
                {translate(language, "Codsiyadayda", "My Inquiries")}
              </h2>

              <p className="mt-2 max-w-xl text-sm leading-6 text-slate-300">
                {translate(
                  language,
                  "La soco fariimaha aad u dirtay dilaaliinta iyo xaaladda codsiyadaada hantida.",
                  "Keep track of the messages you have sent to agents and the status of your property inquiries.",
                )}
              </p>
            </div>

            <div className="flex h-16 w-16 shrink-0 items-center justify-center rounded-2xl border border-brand-gold/30 bg-white/5 text-brand-gold">
              <Inbox className="h-8 w-8" />
            </div>
          </div>
        </section>

        {/* Summary Cards */}
        {!loading && !error && (
          <section className="grid grid-cols-2 gap-3 lg:grid-cols-4">
            <div className="rounded-2xl border border-slate-200 border-t-4 border-t-brand-navy bg-white p-4 shadow-sm">
              <div className="flex items-center justify-between gap-2">
                <p className="text-xs font-semibold text-slate-500">
                  {translate(language, "Wadarta", "Total Inquiries")}
                </p>
                <div className="rounded-xl bg-brand-silver p-2 text-brand-navy">
                  <MessageSquare className="h-4 w-4" />
                </div>
              </div>
              <p className="mt-3 text-2xl font-bold tabular-nums text-brand-navy">
                {inquiries.length}
              </p>
            </div>

            <div className="rounded-2xl border border-slate-200 border-t-4 border-t-amber-500 bg-white p-4 shadow-sm">
              <div className="flex items-center justify-between gap-2">
                <p className="text-xs font-semibold text-slate-500">
                  {translate(language, "Sugaya", "Pending")}
                </p>
                <div className="rounded-xl bg-amber-50 p-2 text-amber-600">
                  <Clock className="h-4 w-4" />
                </div>
              </div>
              <p className="mt-3 text-2xl font-bold tabular-nums text-brand-navy">
                {pendingCount}
              </p>
            </div>

            <div className="rounded-2xl border border-slate-200 border-t-4 border-t-sky-500 bg-white p-4 shadow-sm">
              <div className="flex items-center justify-between gap-2">
                <p className="text-xs font-semibold text-slate-500">
                  {translate(language, "La soo xiriiray", "Contacted")}
                </p>
                <div className="rounded-xl bg-sky-50 p-2 text-sky-600">
                  <Phone className="h-4 w-4" />
                </div>
              </div>
              <p className="mt-3 text-2xl font-bold tabular-nums text-brand-navy">
                {contactedCount}
              </p>
            </div>

            <div className="rounded-2xl border border-slate-200 border-t-4 border-t-slate-400 bg-white p-4 shadow-sm">
              <div className="flex items-center justify-between gap-2">
                <p className="text-xs font-semibold text-slate-500">
                  {translate(language, "Xiran", "Closed")}
                </p>
                <div className="rounded-xl bg-slate-100 p-2 text-slate-600">
                  <CheckCircle className="h-4 w-4" />
                </div>
              </div>
              <p className="mt-3 text-2xl font-bold tabular-nums text-brand-navy">
                {closedCount}
              </p>
            </div>
          </section>
        )}

        {/* Loading State */}
        {loading ? (
          <section
            role="status"
            aria-live="polite"
            className="rounded-2xl border border-slate-200 bg-white p-10 text-center shadow-sm"
          >
            <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl bg-brand-silver">
              <RefreshCw className="h-7 w-7 animate-spin text-brand-navy" />
            </div>

            <p className="mt-4 text-sm font-medium text-slate-500">
              {translate(
                language,
                "Waa la soo raraya codsiyadaada...",
                "Loading your inquiries...",
              )}
            </p>
          </section>
        ) : error ? (
          /* Error State */
          <section
            role="alert"
            className="rounded-2xl border border-red-200 bg-white p-8 text-center shadow-sm"
          >
            <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl bg-red-50 text-red-500">
              <AlertCircle className="h-7 w-7" />
            </div>

            <h2 className="mt-4 font-bold text-brand-navy">
              {translate(
                language,
                "Xogta codsiyada lama soo heli karin",
                "Unable to Load Inquiries",
              )}
            </h2>

            <p className="mx-auto mt-2 max-w-md text-sm leading-6 text-red-600">
              {error.key ? t(error.key) : language === "en" ? error.en : error.so}
            </p>

            <button
              type="button"
              onClick={loadInquiries}
              className="mt-5 inline-flex items-center gap-2 rounded-xl bg-brand-navy px-5 py-2.5 text-sm font-semibold text-white transition hover:bg-slate-800 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-gold"
            >
              <RefreshCw className="h-4 w-4" />
              {translate(language, "Mar kale isku day", "Try Again")}
            </button>
          </section>
        ) : inquiries.length === 0 ? (
          /* Empty State */
          <section className="rounded-2xl border border-slate-200 bg-white px-6 py-12 text-center shadow-sm sm:px-10">
            <div className="mx-auto flex h-16 w-16 items-center justify-center rounded-2xl bg-brand-silver text-brand-navy">
              <MessageSquare className="h-8 w-8" />
            </div>

            <h2 className="mt-5 text-lg font-bold text-brand-navy">
              {translate(
                language,
                "Weli wax codsi ah ma aadan dirin",
                "You Haven't Sent Any Inquiries Yet",
              )}
            </h2>

            <p className="mx-auto mb-6 mt-2 max-w-md text-sm leading-6 text-slate-500">
              {translate(
                language,
                "Marka aad xiiseyso guri ama dhul, waxaad halkan ka arki doontaa codsiyada aad dirtay.",
                "When you are interested in a house or land, you will see the inquiries you have sent here.",
              )}
            </p>

            <Link
              to="/"
              className="inline-flex items-center justify-center gap-2 rounded-xl bg-brand-navy px-5 py-3 text-sm font-semibold text-white transition hover:bg-slate-800 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-gold"
            >
              {translate(
                language,
                "Baadh Guryaha & Dhulalka",
                "Browse Properties",
              )}
              <ArrowRight className="h-4 w-4" />
            </Link>
          </section>
        ) : (
          /* Inquiry List */
          <section className="space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h2 className="text-lg font-bold text-brand-navy">
                  {translate(language, "Codsiyadaada", "Your Inquiries")}
                  <span className="ml-2 rounded-full bg-brand-silver px-2.5 py-1 text-xs font-bold text-brand-navy">
                    {inquiries.length}
                  </span>
                </h2>

                <p className="mt-1 text-sm text-slate-500">
                  {translate(
                    language,
                    "La soco xaaladda fariimaha aad dirtay.",
                    "Track the status of the messages you have sent.",
                  )}
                </p>
              </div>

              <button
                type="button"
                onClick={loadInquiries}
                disabled={loading}
                className="inline-flex items-center gap-2 rounded-xl border border-slate-200 bg-white px-4 py-2.5 text-sm font-semibold text-brand-navy shadow-sm transition hover:border-brand-gold hover:bg-brand-silver disabled:cursor-not-allowed disabled:opacity-50"
              >
                <RefreshCw className="h-4 w-4" />
                {translate(language, "Cusboonaysii", "Refresh")}
              </button>
            </div>

            {inquiries.map((inquiry) => {
              const status =
                STATUS_DETAILS[inquiry.status] || STATUS_DETAILS.pending;

              const StatusIcon = status.icon;

              return (
                <article
                  key={inquiry._id}
                  className={`overflow-hidden rounded-2xl border border-l-4 border-slate-200 bg-white shadow-sm transition hover:border-brand-gold/50 hover:shadow-md ${status.accentClassName}`}
                >
                  <div className="flex flex-col gap-5 p-4 sm:p-5 lg:flex-row lg:items-start">
                    {/* Property Information */}
                    <div className="flex min-w-0 flex-1 items-start gap-4">
                      <img
                        src={inquiry.property?.images?.[0] || DEFAULT_IMAGE}
                        alt={
                          inquiry.property?.title ||
                          translate(language, "Hanti", "Property")
                        }
                        loading="lazy"
                        onError={(event) => {
                          event.currentTarget.onerror = null;
                          event.currentTarget.src = DEFAULT_IMAGE;
                        }}
                        className="h-24 w-28 shrink-0 rounded-xl bg-brand-silver object-cover sm:h-28 sm:w-36"
                      />

                      <div className="min-w-0 flex-1">
                        {inquiry.property ? (
                          <>
                            <div className="mb-2 flex flex-wrap items-center gap-2">
                              <span className="inline-flex items-center gap-1 rounded-md bg-brand-silver px-2 py-1 text-[10px] font-bold uppercase tracking-wide text-brand-navy">
                                <Building2 className="h-3 w-3" />
                                {translate(language, "Hanti", "Property")}
                              </span>
                            </div>

                            <h3 className="break-words text-base font-bold text-brand-navy sm:text-lg">
                              {inquiry.property.title}
                            </h3>

                            <p className="mt-1 text-lg font-bold tabular-nums text-brand-gold">
                              $
                              {(
                                Number(inquiry.property.price) || 0
                              ).toLocaleString()}
                            </p>

                            <p className="mt-1 flex items-center gap-1.5 text-xs text-slate-500">
                              <MapPin className="h-3.5 w-3.5 shrink-0 text-brand-gold" />
                              {inquiry.property.location?.district || "—"}
                            </p>
                          </>
                        ) : (
                          <p className="text-sm font-semibold leading-6 text-red-600">
                            {translate(
                              language,
                              "Hantidan waa la tirtiray ama lama heli karo.",
                              "This property has been deleted or is no longer available.",
                            )}
                          </p>
                        )}
                      </div>
                    </div>

                    {/* Inquiry Message */}
                    <div className="min-w-0 flex-1 rounded-xl border border-slate-200 bg-slate-50 p-4">
                      <div className="mb-2 flex items-center gap-2 text-xs font-bold uppercase tracking-wide text-slate-500">
                        <MessageSquare className="h-3.5 w-3.5 text-brand-gold" />
                        {translate(language, "Fariintaada", "Your Message")}
                      </div>

                      <p className="whitespace-pre-wrap break-words text-sm leading-6 text-slate-700">
                        {inquiry.message}
                      </p>

                      {inquiry.phone && (
                        <div className="mt-3 flex flex-wrap items-center gap-2 border-t border-slate-200 pt-3 text-xs text-slate-500">
                          <Phone className="h-3.5 w-3.5 text-brand-gold" />
                          <span>
                            {translate(
                              language,
                              "Telefoonka aad bixisay:",
                              "Phone Number Provided:",
                            )}
                          </span>
                          <span className="font-semibold text-brand-navy">
                            {inquiry.phone}
                          </span>
                        </div>
                      )}
                    </div>

                    {/* Status and Actions */}
                    <div className="flex flex-wrap items-center justify-between gap-3 border-t border-slate-100 pt-4 lg:w-48 lg:flex-col lg:items-end lg:border-l lg:border-t-0 lg:pl-5 lg:pt-0">
                      <div className="flex flex-col gap-3 lg:items-end">
                        <span
                          className={`inline-flex items-center gap-2 rounded-full border px-3 py-1.5 text-xs font-bold ${status.className}`}
                        >
                          <span
                            className={`h-1.5 w-1.5 rounded-full ${status.dotClassName}`}
                          />
                          <StatusIcon className="h-3.5 w-3.5" />
                          {status.label}
                        </span>

                        
                        <span className="inline-flex items-center gap-1.5 text-xs text-slate-400">
                          <CalendarDays className="h-3.5 w-3.5" />
                          {formatDate(inquiry.createdAt)}
                        </span>
                      </div>

                      {inquiry.property && (
                        <Link
                          to={`/property/${inquiry.property._id}`}
                          className="inline-flex items-center gap-1.5 rounded-lg px-3 py-2 text-xs font-bold text-brand-navy transition hover:bg-brand-silver hover:text-brand-gold"
                        >
                          {translate(language, "Arag Hantida", "View Property")}
                          <ExternalLink className="h-3.5 w-3.5" />
                        </Link>
                      )}
                    </div>
                  </div>
                </article>
              );
            })}
          </section>
        )}
      </div>
    </DashboardLayout>
  );
}
