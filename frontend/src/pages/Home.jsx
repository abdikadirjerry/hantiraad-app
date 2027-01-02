import { useState, useEffect, useCallback, useRef } from "react";
import API from "../api/axios";
import PropertyCard from "../components/PropertyCard";
import { useLanguage } from "../context/useLanguage";

import {
  Search,
  Home as HomeIcon,
  Building2,
  ShieldCheck,
  Sparkles,
  RotateCcw,
  MapPin,
  DollarSign,
  ChevronLeft,
  ChevronRight,
} from "lucide-react";

const ITEMS_PER_PAGE = 12;

const EMPTY_FILTERS = {
  district: "",
  listingType: "",
  propertyCategory: "",
  minPrice: "",
  maxPrice: "",
};

export default function Home() {
  const { t } = useLanguage();

  const [properties, setProperties] = useState([]);
  const [loading, setLoading] = useState(true);
  const [activeQuickTab, setActiveQuickTab] = useState("all");
  const [searchErrorKey, setSearchErrorKey] = useState("");

  const [filters, setFilters] = useState(EMPTY_FILTERS);

  const [currentPage, setCurrentPage] = useState(1);
  const [totalPages, setTotalPages] = useState(1);
  const [totalCount, setTotalCount] = useState(0);

  const requestIdRef = useRef(0);

  const updateFilter = (name, value) => {
    setFilters((current) => ({
      ...current,
      [name]: value,
    }));
  };

  const fetchProperties = useCallback(
    async (customFilters, page = 1) => {
      const requestId = ++requestIdRef.current;

      setLoading(true);
      setSearchErrorKey("");

      try {
        const params = new URLSearchParams();

        Object.entries(customFilters).forEach(([key, value]) => {
          const normalizedValue = String(value).trim();

          if (normalizedValue !== "") {
            params.append(key, normalizedValue);
          }
        });

        params.set("page", String(page));
        params.set("limit", String(ITEMS_PER_PAGE));

        const { data, headers } = await API.get(
          `/properties?${params.toString()}`,
        );

        if (requestId !== requestIdRef.current) return;

        const results = Array.isArray(data) ? data : [];

        const responseTotalCount = Number(headers["x-total-count"]);
        const responseCurrentPage = Number(headers["x-current-page"]);
        const responseTotalPages = Number(headers["x-total-pages"]);

        setProperties(results);

        setTotalCount(
          Number.isFinite(responseTotalCount) && responseTotalCount >= 0
            ? responseTotalCount
            : results.length,
        );

        setCurrentPage(
          Number.isInteger(responseCurrentPage) && responseCurrentPage > 0
            ? responseCurrentPage
            : page,
        );

        setTotalPages(
          Number.isInteger(responseTotalPages) && responseTotalPages > 0
            ? responseTotalPages
            : 1,
        );
      } catch (error) {
        if (requestId !== requestIdRef.current) return;

        console.error("Could not fetch properties:", error);

setSearchErrorKey("home.loadError");

        setProperties([]);
        setTotalCount(0);
        setTotalPages(1);
      } finally {
        if (requestId === requestIdRef.current) {
          setLoading(false);
        }
      }
    },
    [],
  );

  // Initial API request.
  useEffect(() => {
    let active = true;
    const requestId = ++requestIdRef.current;

    const params = new URLSearchParams({
      page: "1",
      limit: String(ITEMS_PER_PAGE),
    });

    API.get(`/properties?${params.toString()}`)
      .then(({ data, headers }) => {
        if (!active || requestId !== requestIdRef.current) return;

        const results = Array.isArray(data) ? data : [];

        const count = Number(headers["x-total-count"]);
        const pages = Number(headers["x-total-pages"]);

        setProperties(results);

        setTotalCount(
          Number.isFinite(count) && count >= 0 ? count : results.length,
        );

        setCurrentPage(1);
        setTotalPages(Number.isInteger(pages) && pages > 0 ? pages : 1);
        setSearchErrorKey("");
      })
      .catch((error) => {
        if (!active || requestId !== requestIdRef.current) return;

        console.error("Could not fetch properties:", error);

setSearchErrorKey("home.loadError");
      })
      .finally(() => {
        if (active && requestId === requestIdRef.current) {
          setLoading(false);
        }
      });

    return () => {
      active = false;
      requestIdRef.current += 1;
    };
  }, []);

  const handleSearch = (event) => {
    event.preventDefault();

    const minimum = filters.minPrice === "" ? null : Number(filters.minPrice);
    const maximum = filters.maxPrice === "" ? null : Number(filters.maxPrice);

    if (
      (minimum !== null && (!Number.isFinite(minimum) || minimum < 0)) ||
      (maximum !== null && (!Number.isFinite(maximum) || maximum < 0))
    ) {
setSearchErrorKey("home.invalidPrice");
      return;
    }

    if (minimum !== null && maximum !== null && minimum > maximum) {
setSearchErrorKey("home.minGreaterMax");
      return;
    }

    setActiveQuickTab("custom");
    setCurrentPage(1);
    fetchProperties(filters, 1);
  };

  const handleQuickTab = (tab) => {
    setActiveQuickTab(tab);

    const updated = { ...EMPTY_FILTERS };

    if (tab === "rent") {
      updated.listingType = "rent";
    } else if (tab === "sale_house") {
      updated.listingType = "sale";
      updated.propertyCategory = "house";
    } else if (tab === "sale") {
      updated.listingType = "sale";
    } else if (tab === "land") {
      updated.propertyCategory = "land";
    }

    setFilters(updated);
    setCurrentPage(1);
    fetchProperties(updated, 1);
  };

  const resetFilters = () => {
    setFilters(EMPTY_FILTERS);
    setActiveQuickTab("all");
    setCurrentPage(1);
    setSearchErrorKey("");
    fetchProperties(EMPTY_FILTERS, 1);
  };

  const handlePageChange = (page) => {
    if (page < 1 || page > totalPages || page === currentPage || loading) {
      return;
    }

    fetchProperties(filters, page);

    document
      .querySelector("#properties-section")
      ?.scrollIntoView({ behavior: "smooth", block: "start" });
  };

  const selectClassName =
    "block w-full min-w-0 max-w-full appearance-none truncate rounded-xl border border-slate-200 bg-slate-50 px-3 py-3 text-sm text-brand-navy outline-none transition duration-200 focus:border-brand-gold focus:bg-white focus:ring-2 focus:ring-brand-gold/20";

  const inputClassName =
    "block w-full min-w-0 max-w-full rounded-xl border border-slate-200 bg-slate-50 py-3 pr-3 pl-10 text-sm text-brand-navy outline-none transition duration-200 placeholder:text-slate-400 focus:border-brand-gold focus:bg-white focus:ring-2 focus:ring-brand-gold/20";

  const quickTabClass = (tab, activeColor = "bg-brand-navy") =>
    `inline-flex items-center justify-center gap-2 rounded-xl px-4 py-2.5 text-xs font-bold transition duration-200 sm:text-sm ${
      activeQuickTab === tab
        ? `${activeColor} text-white shadow-md`
        : "border border-slate-200 bg-white text-slate-600 hover:border-brand-gold/50 hover:bg-brand-silver hover:text-brand-navy"
    }`;

  return (
    <main className="min-h-screen bg-brand-silver">
      {/* Hero section */}
      <section className="relative isolate overflow-hidden bg-brand-navy text-white">
        <div
          className="absolute inset-0 -z-20 bg-cover bg-center opacity-30"
          style={{
            backgroundImage:
              "url('https://images.unsplash.com/photo-1600596542815-ffad4c1539a9?auto=format&fit=crop&w=1600&q=80')",
          }}
        />

        <div className="absolute inset-0 -z-10 bg-gradient-to-br from-brand-navy/95 via-brand-navy/90 to-slate-900/95" />

        <div className="pointer-events-none absolute -top-32 -right-20 h-96 w-96 rounded-full border border-brand-gold/15" />
        <div className="pointer-events-none absolute -top-20 -right-8 h-72 w-72 rounded-full border border-brand-gold/10" />

        <div className="relative mx-auto max-w-7xl px-4 pt-16 pb-24 sm:px-6 sm:pt-20 lg:px-8 lg:pt-24">
          <div className="mx-auto max-w-4xl text-center">
            <div className="mb-6 inline-flex items-center gap-2 rounded-full border border-brand-gold/35 bg-brand-gold/10 px-4 py-2 text-xs font-semibold tracking-wide text-brand-gold sm:text-sm">
              <Sparkles className="h-4 w-4" />
              <span>{t("home.badge")}</span>
            </div>

            <h1 className="mb-6 text-3xl leading-tight font-extrabold tracking-tight sm:text-5xl lg:text-6xl">
{t("home.titleLead")}{" "}
              <span className="text-brand-gold">Hantiraad</span>
            </h1>

            <p className="mx-auto mb-10 max-w-2xl text-base leading-7 text-slate-300 sm:text-lg">
              {t("home.description")}
            </p>
          </div>

          {/* Property search */}
          <form
            onSubmit={handleSearch}
            className="mx-auto grid w-full max-w-6xl grid-cols-1 gap-3 rounded-2xl border border-white/70 bg-white p-4 text-brand-navy shadow-2xl shadow-black/20 sm:grid-cols-2 sm:p-5 lg:grid-cols-6"
          >
            <div className="relative min-w-0">
              <MapPin className="absolute top-3.5 left-3.5 h-4 w-4 text-brand-gold" />

              <input
                type="text"
                placeholder={t("home.district")}
                aria-label={t("home.district")}
                className={inputClassName}
                value={filters.district}
                onChange={(event) =>
                  updateFilter("district", event.target.value)
                }
              />
            </div>

            <select
              aria-label={t("home.allTypes")}
              className={selectClassName}
              value={filters.listingType}
              onChange={(event) =>
                updateFilter("listingType", event.target.value)
              }
            >
              <option value="">{t("home.allTypes")}</option>
              <option value="rent">{t("home.rent")}</option>
              <option value="sale">{t("home.sale")}</option>
            </select>

            <select
              aria-label={t("home.category")}
              className={selectClassName}
              value={filters.propertyCategory}
              onChange={(event) =>
                updateFilter("propertyCategory", event.target.value)
              }
            >
              <option value="">{t("home.category")}</option>
              <option value="house">{t("home.house")}</option>
              <option value="land">{t("home.land")}</option>
              <option value="apartment">{t("home.apartment")}</option>
            </select>

            <div className="relative min-w-0">
              <DollarSign className="absolute top-3.5 left-3.5 h-4 w-4 text-brand-gold" />

              <input
                type="number"
                min="0"
                max="100000000000"
                step="any"
                placeholder={t("home.minPrice")}
                aria-label={t("home.minPrice")}
                className={inputClassName}
                value={filters.minPrice}
                onChange={(event) =>
                  updateFilter("minPrice", event.target.value)
                }
              />
            </div>

            <div className="relative min-w-0">
              <DollarSign className="absolute top-3.5 left-3.5 h-4 w-4 text-brand-gold" />

              <input
                type="number"
                min="0"
                max="100000000000"
                step="any"
                placeholder={t("home.maxPrice")}
                aria-label={t("home.maxPrice")}
                className={inputClassName}
                value={filters.maxPrice}
                onChange={(event) =>
                  updateFilter("maxPrice", event.target.value)
                }
              />
            </div>

            <button
              type="submit"
              disabled={loading}
              className="flex min-w-0 cursor-pointer items-center justify-center gap-2 rounded-xl bg-brand-navy px-4 py-3 text-sm font-bold text-white shadow-md transition duration-200 hover:bg-slate-800 hover:shadow-lg focus-visible:outline-brand-gold disabled:cursor-not-allowed disabled:opacity-60"
            >
              <Search className="h-4 w-4 shrink-0 text-brand-gold" />
              <span>{t("home.search")}</span>
            </button>
          </form>

          {searchErrorKey && (
            <p
              className="mx-auto mt-4 max-w-6xl rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-left text-sm font-medium text-red-700"
              role="alert"
            >
              {t(searchErrorKey)}
            </p>
          )}
        </div>
      </section>

      {/* Trust and platform statistics */}
      <section className="relative z-10 mx-auto -mt-10 max-w-6xl px-4 sm:px-6 lg:px-8">
        <div className="grid grid-cols-1 divide-y divide-slate-100 rounded-2xl border border-slate-200 bg-white p-6 text-center shadow-xl shadow-slate-900/5 sm:grid-cols-3 sm:divide-x sm:divide-y-0 sm:p-8">
          <div className="flex flex-col items-center justify-center py-3 sm:py-0">
            <div className="flex items-center gap-2 text-2xl font-extrabold text-brand-navy sm:text-3xl">
              <ShieldCheck className="h-6 w-6 text-brand-gold" />
              <span>{t("home.verified")}</span>
            </div>

            <p className="mt-2 text-xs leading-5 text-slate-500 sm:text-sm">
              {t("home.verifiedDescription")}
            </p>
          </div>

          <div className="flex flex-col items-center justify-center py-5 sm:py-0">
            <div className="text-2xl font-extrabold text-brand-navy sm:text-3xl">
              {totalCount}+ {t("home.properties")}
            </div>

            <p className="mt-2 text-xs leading-5 text-slate-500 sm:text-sm">
              {t("home.propertiesDescription")}
            </p>
          </div>

          <div className="flex flex-col items-center justify-center py-5 sm:py-0">
            <div className="text-2xl font-extrabold text-brand-navy sm:text-3xl">
              {t("home.directContact")}
            </div>

            <p className="mt-2 text-xs leading-5 text-slate-500 sm:text-sm">
              {t("home.contactDescription")}
            </p>
          </div>
        </div>
      </section>

      {/* Properties section */}
      <section
        id="properties-section"
        className="mx-auto max-w-7xl scroll-mt-24 px-4 py-16 sm:px-6 lg:px-8"
      >
        <div className="mb-8 flex flex-col justify-between gap-5 md:flex-row md:items-end">
          <div>
            <div className="mb-2 flex items-center gap-2">
              <span className="h-1 w-8 rounded-full bg-brand-gold" />
              <span className="text-xs font-bold tracking-widest text-brand-gold uppercase">
                HantiRaad
              </span>
            </div>

            <h2 className="text-2xl font-extrabold tracking-tight text-brand-navy sm:text-3xl">
              {t("home.latest")}
            </h2>

            <p className="mt-2 text-sm leading-6 text-slate-500">
              {t("home.chooseCategory")}
            </p>
          </div>

          {/* Quick filters */}
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => handleQuickTab("all")}
              className={quickTabClass("all")}
            >
              {t("home.all")}
            </button>

            <button
              type="button"
              onClick={() => handleQuickTab("rent")}
              className={quickTabClass("rent", "bg-blue-600")}
            >
              <HomeIcon className="h-4 w-4" />
              {t("home.rentProperties")}
            </button>

            <button
              type="button"
              onClick={() => handleQuickTab("sale_house")}
              className={quickTabClass("sale_house")}
            >
              <Building2 className="h-4 w-4" />
              {t("home.saleProperties")}
            </button>

            <button
              type="button"
              onClick={() => handleQuickTab("sale")}
              className={quickTabClass("sale")}
            >
              <Building2 className="h-4 w-4" />
              {t("home.saleAllProperties")}
            </button>

            <button
              type="button"
              onClick={() => handleQuickTab("land")}
              className={quickTabClass("land", "bg-brand-gold")}
            >
              {t("home.landProperties")}
            </button>

            {activeQuickTab !== "all" && (
              <button
                type="button"
                onClick={resetFilters}
                title={t("home.reset")}
                aria-label={t("home.reset")}
                className="inline-flex h-10 w-10 items-center justify-center rounded-xl border border-red-200 bg-red-50 text-red-600 transition duration-200 hover:bg-red-100"
              >
                <RotateCcw className="h-4 w-4" />
              </button>
            )}
          </div>
        </div>

        {/* Loading state */}
        {loading ? (
          <div
            className="grid grid-cols-1 gap-6 sm:grid-cols-2 lg:grid-cols-3"
aria-label={t("home.loadingProperties")}
            aria-busy="true"
          >
            {[1, 2, 3, 4, 5, 6].map((number) => (
              <div
                key={number}
                className="animate-pulse overflow-hidden rounded-2xl border border-slate-200 bg-white"
              >
                <div className="h-52 bg-slate-200" />

                <div className="space-y-3 p-5">
                  <div className="h-5 w-3/4 rounded bg-slate-200" />
                  <div className="h-6 w-1/3 rounded bg-slate-200" />
                  <div className="h-4 w-1/2 rounded bg-slate-200" />
                  <div className="mt-4 h-10 rounded-xl bg-slate-200" />
                </div>
              </div>
            ))}
          </div>
        ) : properties.length === 0 ? (
          /* Empty state */
          <div className="mx-auto max-w-lg rounded-2xl border border-slate-200 bg-white px-6 py-14 text-center shadow-sm sm:px-12">
            <div className="mx-auto mb-5 flex h-16 w-16 items-center justify-center rounded-2xl bg-brand-silver text-brand-navy">
              <Search className="h-7 w-7" />
            </div>

            <p className="mb-2 text-lg font-bold text-brand-navy">
              {t("home.notFound")}
            </p>

            <p className="mb-6 text-sm leading-6 text-slate-500">
              {t("home.notFoundDescription")}
            </p>

            <button
              type="button"
              onClick={resetFilters}
              className="inline-flex items-center justify-center gap-2 rounded-xl bg-brand-navy px-5 py-3 text-sm font-bold text-white shadow-sm transition duration-200 hover:bg-slate-800"
            >
              <RotateCcw className="h-4 w-4 text-brand-gold" />
              {t("home.showAll")}
            </button>
          </div>
        ) : (
          <>
            {/* Property cards */}
            <div className="grid grid-cols-1 gap-6 sm:grid-cols-2 lg:grid-cols-3">
              {properties.map((property) => (
                <PropertyCard key={property._id} property={property} />
              ))}
            </div>

            {/* Pagination */}
            {totalPages > 1 && (
              <nav
                className="mt-12 flex flex-wrap items-center justify-center gap-2"
                aria-label={t("home.propertyPages")}
              >
                <button
                  type="button"
                  onClick={() => handlePageChange(currentPage - 1)}
                  disabled={currentPage === 1 || loading}
                  className="inline-flex items-center gap-1 rounded-xl border border-slate-200 bg-white px-4 py-2.5 text-sm font-semibold text-brand-navy transition duration-200 hover:border-brand-gold/50 hover:bg-brand-silver disabled:cursor-not-allowed disabled:opacity-40"
                >
                  <ChevronLeft className="h-4 w-4" />
                  {t("home.previous")}
                </button>

                <span
                  className="rounded-xl bg-brand-navy px-4 py-2.5 text-sm font-bold text-white"
                  aria-current="page"
                >
{t("home.pageWord")} {currentPage} {t("home.ofWord")} {totalPages}
                </span>

                <button
                  type="button"
                  onClick={() => handlePageChange(currentPage + 1)}
                  disabled={currentPage >= totalPages || loading}
                  className="inline-flex items-center gap-1 rounded-xl border border-slate-200 bg-white px-4 py-2.5 text-sm font-semibold text-brand-navy transition duration-200 hover:border-brand-gold/50 hover:bg-brand-silver disabled:cursor-not-allowed disabled:opacity-40"
                >
                  {t("home.next")}
                  <ChevronRight className="h-4 w-4" />
                </button>
              </nav>
            )}
          </>
        )}
      </section>
    </main>
  );
}
