import { Link } from "react-router-dom";
import {
  Heart,
  ArrowLeft,
  BookmarkX,
  AlertCircle,
  RefreshCw,
  Home,
} from "lucide-react";

import PropertyCard from "../components/PropertyCard";
import { useFavorites } from "../context/useFavorites";
import { useLanguage } from "../context/useLanguage";

export default function Favorites() {
  const { favorites, loading, error, refreshFavorites } = useFavorites();
  const { language } = useLanguage();

  const tr = (somali, english) => (language === "en" ? english : somali);

  return (
    <main className="min-h-[70vh] bg-brand-silver py-10 sm:py-14">
      <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
        {/* Page heading */}
        <div className="mb-9 flex flex-col justify-between gap-5 sm:flex-row sm:items-center">
          <div>
            <div className="mb-3 flex items-center gap-3">
              <div className="flex h-12 w-12 items-center justify-center rounded-xl bg-brand-navy text-brand-gold shadow-sm">
                <Heart className="h-6 w-6 fill-current" />
              </div>

              <div>
                <p className="mb-1 text-xs font-bold uppercase tracking-[0.16em] text-brand-gold">
                  HantiRaad
                </p>

                <h1 className="text-2xl font-extrabold tracking-tight text-brand-navy sm:text-3xl">
                  {tr("Guryaha aan Keydsaday", "My Saved Properties")}
                </h1>
              </div>
            </div>

            <p className="max-w-2xl text-sm leading-6 text-slate-500 sm:text-base">
              {tr(
                "Halkan waxaad ka arki kartaa guryaha iyo dhulalka aad Favorites ku dartay.",
                "Here you can view the houses and land properties you have added to your favorites.",
              )}
            </p>
          </div>

          <Link
            to="/"
            className="inline-flex w-fit items-center justify-center gap-2 rounded-xl border border-slate-200 bg-white px-5 py-3 text-sm font-semibold text-brand-navy shadow-sm transition hover:border-brand-gold hover:bg-slate-50 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-gold"
          >
            <ArrowLeft className="h-4 w-4" />
            {tr("Ku Noqo Guryaha", "Back to Properties")}
          </Link>
        </div>

        {/* Saved properties count */}
        <div className="mb-7 flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 pb-5">
          <div>
            <h2 className="font-bold text-brand-navy">
              {tr("Hantidaada Keydsan", "Your Saved Properties")}
            </h2>

            <p className="mt-1 text-xs text-slate-500">
              {tr(
                "Maamul hantida aad xiisaynayso.",
                "Keep track of the properties you are interested in.",
              )}
            </p>
          </div>

          <span className="inline-flex items-center gap-2 rounded-full border border-brand-gold/20 bg-white px-4 py-2 text-sm font-bold text-brand-navy shadow-sm">
            {loading ? (
              <>
                <RefreshCw className="h-4 w-4 animate-spin text-brand-gold" />
                {tr("Soo raraya...", "Loading...")}
              </>
            ) : error ? (
              "—"
            ) : (
              <>
                <Heart className="h-4 w-4 fill-brand-gold text-brand-gold" />
                {favorites.length}{" "}
                {tr(
                  "Hanti",
                  favorites.length === 1 ? "Property" : "Properties",
                )}
              </>
            )}
          </span>
        </div>

        {/* Loading state */}
        {loading ? (
          <div
            className="grid grid-cols-1 gap-6 sm:grid-cols-2 lg:grid-cols-3"
            aria-busy="true"
            aria-label={tr("Soo raraya hantida", "Loading properties")}
          >
            {[1, 2, 3].map((item) => (
              <div
                key={item}
                className="animate-pulse overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm"
              >
                <div className="h-52 bg-slate-200" />

                <div className="space-y-3 p-5">
                  <div className="h-4 w-1/3 rounded bg-slate-200" />
                  <div className="h-6 w-3/4 rounded bg-slate-200" />
                  <div className="h-5 w-1/2 rounded bg-slate-200" />
                  <div className="h-10 rounded-lg bg-slate-200" />
                </div>
              </div>
            ))}
          </div>
        ) : error ? (
          /* Error state */
          <div
            className="mx-auto max-w-2xl rounded-2xl border border-red-200 bg-white p-8 text-center shadow-sm sm:p-12"
            role="alert"
          > 
            <div className="mx-auto flex h-16 w-16 items-center justify-center rounded-full bg-red-50">
              <AlertCircle className="h-8 w-8 text-red-500" />
            </div>

            <h3 className="mt-5 text-xl font-bold text-brand-navy">
              {tr("Favorites lama soo rari karin", "Unable to load favorites")}
            </h3>

            <p className="mt-3 text-sm leading-6 text-slate-500">{error}</p>

            <button
              type="button"
              onClick={refreshFavorites}
              disabled={loading}
              className="mt-7 inline-flex items-center justify-center gap-2 rounded-xl bg-brand-navy px-6 py-3 text-sm font-bold text-white shadow-sm transition hover:bg-slate-800 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-gold disabled:cursor-not-allowed disabled:opacity-60"
            >
              <RefreshCw
                className={`h-4 w-4 ${loading ? "animate-spin" : ""}`}
              />

              {loading
                ? tr("Soo raraya...", "Loading...")
                : tr("Mar kale isku day", "Try Again")}
            </button>
          </div>
        ) : favorites.length === 0 ? (
          /* Empty state */
          <div className="mx-auto max-w-2xl rounded-2xl border border-slate-200 bg-white px-6 py-12 text-center shadow-sm sm:px-12 sm:py-16">
            <div className="mx-auto flex h-20 w-20 items-center justify-center rounded-2xl bg-brand-silver text-brand-navy">
              <BookmarkX className="h-9 w-9" />
            </div>

            <h3 className="mt-6 text-xl font-extrabold text-brand-navy sm:text-2xl">
              {tr("Weli waxba ma keydsan", "No Saved Properties Yet")}
            </h3>

            <p className="mx-auto mt-3 max-w-md text-sm leading-7 text-slate-500">
              {tr(
                "Markaad hesho guri ama dhul aad xiisaynayso, taabo calaamadda wadnaha si aad halkan ugu keydsato.",
                "When you find a house or land property you like, click the heart icon to save it here.",
              )}
            </p>

            <Link
              to="/"
              className="mt-7 inline-flex items-center justify-center gap-2 rounded-xl bg-brand-navy px-6 py-3 text-sm font-bold text-white shadow-sm transition hover:bg-slate-800 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-gold"
            >
              <Home className="h-4 w-4" />
              {tr("Baadh Guryaha", "Browse Properties")}
            </Link>
          </div>
        ) : (
          /* Favorites grid */
          <div className="grid grid-cols-1 gap-6 sm:grid-cols-2 lg:grid-cols-3">
            {favorites.map((property) => (
              <PropertyCard key={property._id} property={property} />
            ))}
          </div>
        )}
      </div>
    </main>
  );
}
