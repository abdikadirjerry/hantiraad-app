import { useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { MapPin, BedDouble, Bath, Maximize, Heart } from "lucide-react";

import { useAuth } from "../context/useAuth";
import { useFavorites } from "../context/useFavorites"; 
import { useLanguage } from "../context/useLanguage";
import { getApiErrorMessage } from "../utils/localizedError";
 
const DEFAULT_IMAGE =
  "https://images.unsplash.com/photo-1564013799919-ab600027ffc6?auto=format&fit=crop&w=800&q=80";

export default function PropertyCard({ property }) {
  const { t } = useLanguage();
  const { user } = useAuth();
  const { isFavorite, toggleFavorite } = useFavorites();

  const navigate = useNavigate();

  const [saving, setSaving] = useState(false);
  const [errorMessage, setErrorMessage] = useState("");

  const saved = isFavorite(property._id);
  const isCustomer = user?.role === "user";

  const isApproved = property.status === "approved";
  const isAvailable = property.availability === "available";
  const canOpenDetails = isApproved && isAvailable;

  const availabilityLabel =
    property.availability === "sold"
      ? t("propertyCard.sold")
      : property.availability === "rented"
        ? t("propertyCard.rented")
        : property.status === "rejected"
          ? t("propertyCard.rejected")
          : !isApproved
            ? t("propertyCard.pending")
            : "";

  const handleImageError = (event) => {
    event.currentTarget.onerror = null;
    event.currentTarget.src = DEFAULT_IMAGE;
  };

  const handleFavorite = async () => {
    if (!user) {
      navigate("/login");
      return;
    }

    if (!isCustomer || saving) return;

    // Existing favorites can still be removed when unavailable.
    // New favorites can only be added when the property is available.
    if (!saved && !canOpenDetails) return;

    setSaving(true);
    setErrorMessage("");

    try {
      await toggleFavorite(property);
    } catch (error) {
      setErrorMessage(
        getApiErrorMessage(error, t, t("propertyCard.favoriteError")),
      );
    } finally {
      setSaving(false);
    }
  };

  return (
    <article className="group overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm transition-all duration-300 hover:-translate-y-1 hover:border-brand-gold/40 hover:shadow-xl">
      <div className="relative h-52 overflow-hidden bg-brand-silver">
        <img
          src={property.images?.[0] || DEFAULT_IMAGE}
          alt={property.title || t("propertyCard.propertyAlt")}
          onError={handleImageError}
          loading="lazy"
          className="h-full w-full object-cover transition-transform duration-500 group-hover:scale-105"
        />

        <span
          className={`absolute left-3 top-3 inline-flex items-center rounded-full border px-3 py-1.5 text-[11px] font-extrabold uppercase tracking-wider shadow-sm backdrop-blur-sm ${
            property.listingType === "rent"
              ? "border-sky-100 bg-sky-50/95 text-sky-800"
              : "border-emerald-100 bg-emerald-50/95 text-emerald-800"
          }`}
        >
          {property.listingType === "rent"
            ? t("propertyCard.rent")
            : t("propertyCard.sale")}
        </span>

        <span className={`absolute right-3 top-3 inline-flex items-center rounded-full border px-2.5 py-1 text-[11px] font-bold shadow-sm backdrop-blur-sm ${
          property.propertyCategory === "land"
            ? "border-amber-100 bg-amber-50/95 text-amber-900"
            : property.propertyCategory === "apartment"
              ? "border-violet-100 bg-violet-50/95 text-violet-900"
              : "border-white/80 bg-white/95 text-slate-800"
        }`}>
          {property.propertyCategory === "house"
            ? t("propertyCard.house")
            : property.propertyCategory === "land"
              ? t("propertyCard.land")
              : t("propertyCard.apartment")}
        </span>

        {availabilityLabel && (
          <span
            className={`absolute bottom-3 left-3 rounded-md px-3 py-1.5 text-xs font-bold text-white shadow ${
              property.availability === "sold"
                ? "bg-red-600"
                : property.availability === "rented"
                  ? "bg-amber-600"
                  : property.status === "rejected"
                    ? "bg-red-700"
                    : "bg-slate-700"
            }`}
          >
            {availabilityLabel}
          </span>
        )}

        {isCustomer && (canOpenDetails || saved) && (
          <button
            type="button"
            onClick={handleFavorite}
            disabled={saving}
            aria-label={
              saved
                ? t("propertyCard.removeFavorite")
                : t("propertyCard.addFavorite")
            }
            aria-pressed={saved}
            title={
              saved
                ? t("propertyCard.removeFavorite")
                : t("propertyCard.addFavorite")
            }
            className={`absolute bottom-3 right-3 flex h-10 w-10 items-center justify-center rounded-full shadow-md transition-all duration-200 disabled:cursor-not-allowed disabled:opacity-60 ${
              saved
                ? "bg-rose-600 text-white hover:bg-rose-700"
                : "bg-white/95 text-slate-700 hover:bg-white hover:text-rose-600"
            }`}
          >
            <Heart className={`h-5 w-5 ${saved ? "fill-current" : ""}`} />
          </button>
        )}
      </div>

      <div className="p-5">
        <h3 className="mb-1 line-clamp-1 text-lg font-bold text-brand-navy transition-colors group-hover:text-brand-gold">
          {property.title}
        </h3>

        <p className="mb-3 text-xl font-extrabold text-brand-navy">
          ${Number(property.price || 0).toLocaleString()}
          {property.listingType === "rent" && (
            <span className="ml-1 text-xs font-medium text-slate-500">
              {t("propertyCard.monthly")}
            </span>
          )}
        </p>

        <div className="mb-4 flex items-center gap-1.5 text-sm text-slate-500">
          <MapPin className="h-4 w-4 shrink-0 text-brand-gold" />
          <span className="truncate">
            {property.location?.district || t("propertyCard.locationUnknown")}
          </span>
        </div> 

           <div className="mb-4 flex items-center justify-between border-t border-slate-100 pt-4 text-xs font-medium text-slate-600">
          {property.propertyCategory !== "land" ? (
            <>
              <span className="flex items-center gap-1.5">
                <BedDouble className="h-4 w-4 text-brand-gold" />
                {property.specifications?.bedrooms || 0}{" "}
                {t("propertyCard.rooms")}
              </span>

              <span className="flex items-center gap-1.5">
                <Bath className="h-4 w-4 text-brand-gold" />
                {property.specifications?.bathrooms || 0}{" "}
                {t("propertyCard.bathrooms")}
              </span>
            </>
          ) : (
            <span className="flex items-center gap-1.5">
              <Maximize className="h-4 w-4 text-brand-gold" />
              {t("propertyCard.area")}:{" "}
              {property.specifications?.areaSize || "N/A"}
            </span>
          )}
        </div>

        {errorMessage && (
          <p className="mb-3 text-xs text-red-600" role="alert">
            {errorMessage}
          </p>
        )}

        {canOpenDetails ? (
          <Link
            to={`/property/${property._id}`}
            className="block w-full rounded-lg bg-brand-navy px-4 py-2.5 text-center text-sm font-semibold text-white transition-all duration-200 hover:bg-slate-800 hover:shadow-md focus-visible:outline-brand-gold"
          >
            {t("propertyCard.details")}
          </Link>
        ) : (
          <div className="rounded-lg border border-slate-200 bg-brand-silver px-3 py-2.5 text-center text-sm font-semibold text-slate-600">
            {availabilityLabel || t("propertyCard.unavailable")}
          </div>
        )}
      </div>
    </article>
  );
}

     
