import { useState, useEffect, useRef } from "react";
import { useParams, Link } from "react-router-dom";
import API from "../api/axios"; 
import { useAuth } from "../context/useAuth";
import { useLanguage } from "../context/useLanguage";
import { isValidPhone } from "../utils/validation";
import { formatWhatsAppNumber } from "../utils/whatsapp";
import { getApiErrorMessage } from "../utils/localizedError";
import { canPubliclyPlayVideo } from "../utils/propertyVideo";
import { PropertyMap } from "../components/PropertyMap.jsx";
import { getDirectionsUrl, isValidCoordinates } from "../utils/propertyCoordinates.js";
import {
  MapPin,
  Phone,
  User,
  CheckCircle,
  ChevronLeft,
  ChevronRight,
  AlertCircle,
  Loader2,
} from "lucide-react";

const DEFAULT_IMAGE =
  "https://images.unsplash.com/photo-1564013799919-ab600027ffc6?auto=format&fit=crop&w=1000&q=80";

export default function PropertyDetails() {
  const { id } = useParams();
  const { user } = useAuth();
  const { t, language } = useLanguage();

  const [property, setProperty] = useState(null);
  const [loading, setLoading] = useState(true);
  const [loadErrorKey, setLoadErrorKey] = useState("");
  const [videoState, setVideoState] = useState({ key: "", url: "", error: false });
  const [videoRetry, setVideoRetry] = useState(0);
  const videoRequestKey = `${id}:${property?.video?.videoId || ""}:${videoRetry}`;
  const activeVideoState = videoState.key === videoRequestKey ? videoState : null;

  const [selectedIndex, setSelectedIndex] = useState(0);
  const [message, setMessage] = useState("");
  const [phone, setPhone] = useState(user?.phone || "");
  const [sent, setSent] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [inquiryError, setInquiryError] = useState("");

  const submissionLock = useRef(false);
  const tRef = useRef(t);
  const userPhoneRef = useRef(user?.phone || "");

  useEffect(() => {
    tRef.current = t;
  }, [t]);

  useEffect(() => {
    userPhoneRef.current = user?.phone || "";
  }, [user?.phone]);

  // Fetch only when the property id changes. Language switches must not
  // refetch or wipe the inquiry draft, gallery position, or sent state.
  useEffect(() => {
    let isActive = true;

    const fetchProperty = async () => {
      setLoading(true);
      setLoadErrorKey("");
      setProperty(null);
      setSelectedIndex(0);
      setSent(false);
      setMessage("");
      setPhone(userPhoneRef.current);
      setInquiryError("");

      try {
        const { data } = await API.get(`/properties/${id}`);

        if (isActive) {
          setProperty(data);
        }
      } catch (error) {
        if (isActive) {
          // Public API only returns approved+available properties; a 404
          // therefore means not-found/unavailable. Never echo raw text.
          setLoadErrorKey(
            error.response?.status === 404
              ? "details.notFoundDescription"
              : "details.loadError",
          );
        }
      } finally {
        if (isActive) {
          setLoading(false);
        }
      }
    };

    fetchProperty();

    return () => {
      isActive = false;
    };
  }, [id]);

  useEffect(() => {
    let isActive = true;
    if (!canPubliclyPlayVideo(property)) return () => { isActive = false; };
    API.get(`/properties/${id}/video`)
      .then(({ data }) => {
        if (isActive) setVideoState({ key: videoRequestKey, url: data.url || "", error: !data.url });
      })
      .catch(() => {
        if (isActive) setVideoState({ key: videoRequestKey, url: "", error: true });
      });
    return () => { isActive = false; };
  }, [id, property, videoRequestKey]);

  const handleInquiry = async (event) => {
    event.preventDefault();

    if (submissionLock.current) return;

    setInquiryError("");

    const trimmedMessage = message.trim();
    const trimmedPhone = phone.trim();

    if (trimmedMessage.length < 10 || trimmedMessage.length > 1000) {
      setInquiryError(t("details.inquiryLength"));
      return;
    }

    if (!trimmedPhone || !isValidPhone(trimmedPhone)) {
      setInquiryError(t("details.phoneInvalid"));
      return;
    }

    submissionLock.current = true;
    setSubmitting(true);

    try {
      await API.post("/inquiries", {
        propertyId: id,
        message: trimmedMessage,
        phone: trimmedPhone,
      });

      setSent(true);
      setMessage("");
    } catch (error) {
      setInquiryError(
getApiErrorMessage(error, t, t("details.inquiryError")),
      );
    } finally {
      submissionLock.current = false;
      setSubmitting(false);
    }
  };

  const images =
    Array.isArray(property?.images) && property.images.length > 0
      ? property.images
      : [DEFAULT_IMAGE];

  const nextImage = () => {
    setSelectedIndex((previous) => (previous + 1) % images.length);
  };

  const previousImage = () => {
    setSelectedIndex(
      (previous) => (previous - 1 + images.length) % images.length,
    );
  };

  const handleImageError = (event) => {
    event.currentTarget.onerror = null;
    event.currentTarget.src = DEFAULT_IMAGE;
  };


  if (loading) {
    return (
      <div className="flex min-h-[60vh] flex-col items-center justify-center bg-brand-silver px-4 py-10 text-center">
        <Loader2 className="h-9 w-9 animate-spin text-brand-gold" />
        <p className="mt-4 text-sm font-medium text-slate-500">
          {t("details.loading")}
        </p>
      </div>
    );
  }

  if (loadErrorKey || !property) {
    return (
      <div className="flex min-h-[60vh] items-center justify-center bg-brand-silver px-4 py-12">
        <div className="w-full max-w-xl rounded-2xl border border-slate-200 bg-white p-8 text-center shadow-sm sm:p-10">
          <div className="mx-auto flex h-16 w-16 items-center justify-center rounded-full bg-red-50">
            <AlertCircle className="h-8 w-8 text-red-500" />
          </div>

          <h2 className="mt-5 text-xl font-bold text-brand-navy sm:text-2xl">
            {t("details.notFound")}
          </h2>

          <p className="mt-3 text-sm leading-6 text-red-600">
{loadErrorKey ? t(loadErrorKey) : t("details.notFoundDescription")}
          </p>

          <Link
            to="/"
            className="mt-7 inline-flex items-center justify-center rounded-xl bg-brand-navy px-6 py-3 text-sm font-semibold text-white shadow-sm transition hover:bg-slate-800 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-gold"
          >
            {t("details.backHome")}
          </Link>
        </div>
      </div>
    );
  }

  const whatsappPhone = formatWhatsAppNumber(property.agent?.phone);

  const whatsappMessage = encodeURIComponent(
    language === "en"
      ? `Hello ${property.agent?.name || "Agent"}, I found this property on Hantiraad: "${property.title}" (${property.location?.district || ""}) priced at $${(Number(property.price) || 0).toLocaleString()}. Could you please provide more information?`
      : `Asc ${property.agent?.name || "Dilaal"}, waxaan ka arkay Hantiraad: "${property.title}" (${property.location?.district || ""}) oo qiimihiisu yahay $${(Number(property.price) || 0).toLocaleString()}. Ma heli karaa faahfaahin dheeraad ah?`,
  );

  const whatsappUrl = `https://wa.me/${whatsappPhone}?text=${whatsappMessage}`;
  const coordinates = property.location?.coordinates;
  const hasCoordinates = isValidCoordinates(coordinates);
  const directionsUrl = getDirectionsUrl(coordinates);

  const canSubmitInquiry =
    user?.role === "user" &&
    property.status === "approved" &&
    property.availability === "available";

  const categoryLabels = {
    house: t("propertyCard.house"),
    apartment: t("propertyCard.apartment"),
    land: t("propertyCard.land"),
  };

  const categoryLabel =
    categoryLabels[property.propertyCategory] ||
    property.propertyCategory ||
    "—";

  return (
    <main className="min-h-screen bg-brand-silver">
      <div className="mx-auto max-w-7xl px-4 py-8 sm:px-6 sm:py-10 lg:px-8">
        <div className="mb-6">
          <Link
            to="/"
            className="inline-flex items-center gap-2 text-sm font-semibold text-slate-500 transition hover:text-brand-gold"
          >
            <ChevronLeft className="h-4 w-4" />
            {t("details.backHome")}
          </Link>
        </div>

        <div className="grid grid-cols-1 items-start gap-7 lg:grid-cols-3 lg:gap-8">
          {/* Property information */}
          <section className="min-w-0 rounded-2xl border border-slate-200 bg-white p-4 shadow-sm sm:p-6 lg:col-span-2">
            {/* Main image */}
            <div className="group relative mb-4 overflow-hidden rounded-xl bg-slate-100">
              <img
                src={images[selectedIndex] || DEFAULT_IMAGE}
                onError={handleImageError}
                alt={property.title || t("details.propertyImage")}
                className="h-64 w-full object-cover sm:h-80 lg:h-[430px]"
              />

              {images.length > 1 && (
                <>
                  <button
                    type="button"
                    onClick={previousImage}
                    aria-label={t("details.previousImage")}
                    className="absolute left-3 top-1/2 flex h-10 w-10 -translate-y-1/2 items-center justify-center rounded-full border border-white/20 bg-brand-navy/75 text-white shadow-lg backdrop-blur-sm transition hover:bg-brand-navy focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-gold"
                  >
                    <ChevronLeft className="h-5 w-5" />
                  </button>

                  <button
                    type="button"
                    onClick={nextImage}
                    aria-label={t("details.nextImage")}
                    className="absolute right-3 top-1/2 flex h-10 w-10 -translate-y-1/2 items-center justify-center rounded-full border border-white/20 bg-brand-navy/75 text-white shadow-lg backdrop-blur-sm transition hover:bg-brand-navy focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-gold"
                  >
                    <ChevronRight className="h-5 w-5" />
                  </button>

                  <span className="absolute bottom-4 right-4 rounded-full border border-white/20 bg-brand-navy/80 px-3 py-1.5 text-xs font-semibold text-white backdrop-blur-sm">
                    {selectedIndex + 1} / {images.length}
                  </span>
                </>
              )}
            </div>

            {/* Image thumbnails */}
            {images.length > 1 && (
              <div className="mb-7 flex gap-3 overflow-x-auto pb-2">
                {images.map((image, index) => (
                  <button
                    type="button"
                    key={`${image}-${index}`}
                    onClick={() => setSelectedIndex(index)}
                    aria-label={`${t("details.chooseImage")} ${index + 1}`}
                    aria-pressed={selectedIndex === index}
                    className={`h-16 w-20 flex-shrink-0 overflow-hidden rounded-lg border-2 transition sm:h-20 sm:w-28 ${
                      selectedIndex === index
                        ? "border-brand-gold ring-2 ring-brand-gold/20"
                        : "border-transparent opacity-65 hover:border-slate-300 hover:opacity-100"
                    }`}
                  >
                    <img
                      src={image}
                      onError={handleImageError}
                      alt={`${t("details.chooseImage")} ${index + 1}`}
                      className="h-full w-full object-cover"
                    />
                  </button>
                ))}
              </div>
            )}

            {canPubliclyPlayVideo(property) && <section className="mb-7 rounded-xl border border-slate-200 bg-slate-50 p-4">
              <h2 className="mb-3 text-sm font-bold text-brand-navy">{t("details.propertyVideo")}</h2>
              {activeVideoState?.url ? <video src={activeVideoState.url} controls playsInline preload="metadata" className="max-h-[480px] w-full rounded-lg bg-black" onError={() => setVideoState({ key: videoRequestKey, url: "", error: true })} /> : !activeVideoState ? <p className="text-sm text-slate-500">{t("details.videoLoading")}</p> : activeVideoState.error ? <div className="flex flex-wrap items-center justify-between gap-3 text-sm text-red-700"><span>{t("details.videoUnavailable")}</span><button type="button" onClick={() => setVideoRetry((value) => value + 1)} className="font-semibold underline">{t("details.videoRetry")}</button></div> : null}
            </section>}

            {/* Property title and price */}
            <div className="mb-4 flex flex-col gap-3 border-b border-slate-100 pb-5 sm:flex-row sm:items-start sm:justify-between">
              <div className="min-w-0">
                <h1 className="break-words text-2xl font-extrabold leading-tight tracking-tight text-brand-navy sm:text-3xl">
                  {property.title}
                </h1>

                <p className="mt-3 flex items-center gap-2 text-sm text-slate-500">
                  <MapPin className="h-4 w-4 flex-shrink-0 text-brand-gold" />
                  <span>
                    {property.location?.district ||
                      t("details.locationUnknown")}
                    {property.location?.landmark &&
                      ` - (${property.location.landmark})`}
                  </span>
                </p>
              </div>

              <div className="flex-shrink-0 rounded-xl bg-brand-silver px-4 py-3 sm:text-right">
                <p className="mb-1 text-xs font-semibold uppercase tracking-wider text-slate-500">
                  {t("details.price")}
                </p>
                <p className="text-2xl font-extrabold tracking-tight text-brand-navy">
                  ${(Number(property.price) || 0).toLocaleString()}
                </p>
              </div>
            </div>

            {/* Property specifications */}
            <div className="mb-7 grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
              <div className="rounded-xl border border-slate-100 bg-slate-50 p-4">
                <p className="mb-2 text-xs font-medium text-slate-500">
                  {t("details.type")}
                </p>
                <p className="font-bold capitalize text-brand-navy">
                  {categoryLabel}
                </p>
              </div>

              <div className="rounded-xl border border-slate-100 bg-slate-50 p-4">
                <p className="mb-2 text-xs font-medium text-slate-500">
                  {t("details.roomsOrArea")}
                </p>
                <p className="font-bold text-brand-navy">
                  {property.propertyCategory === "land"
                    ? property.specifications?.areaSize || "—"
                    : `${property.specifications?.bedrooms ?? 0} ${t("details.room")}`}
                </p>
              </div>

              {property.propertyCategory !== "land" && (
                <div className="rounded-xl border border-slate-100 bg-slate-50 p-4">
                  <p className="mb-2 text-xs font-medium text-slate-500">
                    {t("details.bathrooms")}
                  </p>
                  <p className="font-bold text-brand-navy">
                    {property.specifications?.bathrooms ?? 0} {t("details.bathroomUnit")}
                  </p>
                </div>
              )}

              <div className="rounded-xl border border-slate-100 bg-slate-50 p-4">
                <p className="mb-2 text-xs font-medium text-slate-500">
                  {t("details.purpose")}
                </p>
                <p className="font-bold capitalize text-brand-navy">
                  {property.listingType === "rent"
                    ? t("details.rent")
                    : t("details.sale")}
                </p>
              </div>
            </div>

            {/* Description */}
            <div>
              <div className="mb-3 flex items-center gap-3">
                <div className="h-6 w-1 rounded-full bg-brand-gold" />
                <h2 className="text-lg font-bold text-brand-navy">
                  {t("details.description")}
                </h2>
              </div>

              <p className="whitespace-pre-line text-sm leading-7 text-slate-600 sm:text-base">
                {property.description}
              </p>
            </div>

            {hasCoordinates && (
              <section className="mt-7 border-t border-slate-100 pt-6">
                <div className="mb-3 flex flex-wrap items-center justify-between gap-3">
                  <h2 className="text-lg font-bold text-brand-navy">{language === "en" ? "Property location" : "Goobta hantida"}</h2>
                  <a href={directionsUrl} target="_blank" rel="noopener noreferrer" className="inline-flex items-center rounded-xl bg-brand-navy px-4 py-2.5 text-sm font-semibold text-white transition hover:bg-slate-800">{language === "en" ? "Get directions with Google Maps" : "Tilmaamaha Google Maps"}</a>
                </div>
                <PropertyMap coordinates={coordinates} />
              </section>
            )}
          </section>

          {/* Agent contact and inquiry */}
          <aside className="h-fit rounded-2xl border border-slate-200 bg-white p-5 shadow-sm sm:p-6 lg:sticky lg:top-24">
            <div className="mb-5 border-b border-slate-100 pb-4">
              <h2 className="text-xl font-extrabold text-brand-navy">
                {t("details.contactSeller")}
              </h2>
              <p className="mt-1 text-sm text-slate-500">
                {t("details.sendMessage")}
              </p>
            </div>

            {/* Agent information */}
            <div className="mb-5 flex items-center gap-3">
              <div className="flex h-12 w-12 flex-shrink-0 items-center justify-center rounded-full bg-brand-navy text-brand-gold">
                <User className="h-6 w-6" />
              </div>

              <div className="min-w-0">
                <p className="truncate font-bold text-brand-navy">
                  {property.agent?.name || t("details.agent")}
                </p>

                <p className="mt-1 flex items-center gap-1.5 text-sm text-slate-500">
                  <Phone className="h-3.5 w-3.5 flex-shrink-0 text-brand-gold" />
                  {property.agent?.phone ? (
                    <a
                      href={`tel:${property.agent.phone.replace(/\s+/g, "")}`}
                      aria-label={`${t("details.callAgent")}: ${property.agent.phone}`}
                      className="font-medium transition hover:text-brand-navy hover:underline"
                    >
                      {property.agent.phone}
                    </a>
                  ) : (
                    <span>{t("details.noPhone")}</span>
                  )}
                </p>
              </div>
            </div>

            {/* WhatsApp contact */}
            {whatsappPhone && (
              <a
                href={whatsappUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="mb-6 flex w-full items-center justify-center gap-2 rounded-xl bg-[#25D366] px-4 py-3 font-bold text-white shadow-sm transition hover:bg-[#1ebe5d] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#25D366]"
              >
                <svg
                  className="h-5 w-5 fill-current"
                  viewBox="0 0 24 24"
                  aria-hidden="true"
                >
                  <path d="M12.031 6.172c-3.181 0-5.767 2.586-5.768 5.766-.001 1.298.38 2.27 1.019 3.287l-.582 2.128 2.182-.573c.978.58 1.911.928 3.145.929 3.178 0 5.767-2.587 5.768-5.766.001-3.187-2.575-5.77-5.764-5.771zm3.392 8.244c-.144.405-.837.774-1.17.824-.299.045-.677.063-1.092-.069-.252-.08-.575-.187-.988-.365-1.739-.751-2.874-2.502-2.961-2.617-.087-.116-.708-.94-.708-1.793s.448-1.273.607-1.446c.159-.173.346-.217.462-.217l.332.006c.106.005.249-.04.39.298.144.347.491 1.2.534 1.287.043.087.072.188.014.304-.058.116-.087.188-.173.289l-.26.304c-.087.086-.177.18-.076.354.101.174.449.741.964 1.201.662.591 1.221.774 1.394.86s.274.072.376-.043c.101-.116.433-.506.549-.68.087-.173.231-.145.39-.087s1.011.477 1.184.564.289.13.332.202c.045.072.045.419-.1.824z" />
                </svg>

                <span>{t("details.whatsapp")}</span>
              </a>
            )}

            <div className="relative mb-5 flex items-center">
              <div className="flex-grow border-t border-slate-200" />
              <span className="mx-3 flex-shrink text-xs font-semibold uppercase tracking-wider text-slate-400">
                {t("details.sendMessage")}
              </span>
              <div className="flex-grow border-t border-slate-200" />
            </div>

            {/* Successful inquiry */}
            {sent ? (
              <div
                role="status"
                className="flex items-start gap-3 rounded-xl border border-emerald-200 bg-emerald-50 p-4 text-emerald-800"
              >
                <CheckCircle className="mt-0.5 h-5 w-5 flex-shrink-0" />
                <p className="text-sm leading-6">{t("details.sent")}</p>
              </div>
            ) : canSubmitInquiry ? (
              <form onSubmit={handleInquiry} className="space-y-4">
                <div>
                  <label
                    htmlFor="inquiry-phone"
                    className="mb-2 block text-sm font-semibold text-brand-navy"
                  >
                    {t("details.yourPhone")}
                  </label>

                  <input
                    id="inquiry-phone"
                    name="phone"
                    type="tel"
                    required
                    maxLength={20}
                    autoComplete="tel"
                    placeholder={t("details.phonePlaceholder")}
                    className="w-full rounded-xl border border-slate-200 bg-white px-3.5 py-3 text-sm text-brand-navy outline-none transition placeholder:text-slate-400 focus:border-brand-gold focus:ring-2 focus:ring-brand-gold/20"
                    value={phone}
                    aria-invalid={Boolean(
                      inquiryError && !isValidPhone(phone.trim()),
                    )}
                    onChange={(event) => {
                      setPhone(event.target.value);
                      setInquiryError("");
                    }}
                    disabled={submitting}
                  />
                </div>

                <div>
                  <div className="mb-2 flex items-center justify-between gap-2">
                    <label
                      htmlFor="inquiry-message"
                      className="text-sm font-semibold text-brand-navy"
                    >
                      {t("details.yourMessage")}
                    </label>

                    <span className="text-xs tabular-nums text-slate-400">
                      {message.trim().length}/1000
                    </span>
                  </div>

                  <textarea
                    id="inquiry-message"
                    name="message"
                    rows={5}
                    required
                    minLength={10}
                    maxLength={1000}
                    placeholder={t("details.messagePlaceholder")}
                    className="w-full resize-y rounded-xl border border-slate-200 bg-white px-3.5 py-3 text-sm leading-6 text-brand-navy outline-none transition placeholder:text-slate-400 focus:border-brand-gold focus:ring-2 focus:ring-brand-gold/20"
                    value={message}
                    onChange={(event) => {
                      setMessage(event.target.value);
                      setInquiryError("");
                    }}
                    disabled={submitting}
                  />

                  <p className="mt-2 text-xs leading-5 text-slate-500">
                    {t("details.messageMin")}
                  </p>
                </div>

                {inquiryError && (
                  <div
                    role="alert"
                    className="flex items-start gap-2 rounded-xl border border-red-200 bg-red-50 p-3 text-sm leading-5 text-red-700"
                  >
                    <AlertCircle className="mt-0.5 h-4 w-4 flex-shrink-0" />
                    <span>{inquiryError}</span>
                  </div>
                )}

                <button
                  type="submit"
                  disabled={
                    submitting ||
                    message.trim().length < 10 ||
                    message.trim().length > 1000 ||
                    !isValidPhone(phone.trim())
                  }
                  className="flex w-full items-center justify-center gap-2 rounded-xl bg-brand-navy px-4 py-3 font-bold text-white shadow-sm transition hover:bg-slate-800 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-gold disabled:cursor-not-allowed disabled:opacity-50"
                >
                  {submitting && <Loader2 className="h-4 w-4 animate-spin" />}

                  {submitting ? t("details.sending") : t("details.sendInquiry")}
                </button>
              </form>
            ) : user ? (
              <div className="rounded-xl border border-slate-200 bg-slate-50 p-4 text-center text-sm leading-6 text-slate-600">
                {t("details.customerOnly")}
              </div>
            ) : (
              <div className="rounded-xl border border-slate-200 bg-slate-50 p-4 text-center">
                <p className="mb-4 text-sm leading-6 text-slate-600">
                  {t("details.loginRequired")}
                </p>

                <Link
                  to="/login"
                  className="inline-flex w-full items-center justify-center rounded-xl bg-brand-navy px-4 py-3 font-semibold text-white transition hover:bg-slate-800 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-gold"
                >
                  {t("details.loginNow")}
                </Link>
              </div>
            )}
          </aside>
        </div>
      </div>
    </main>
  );
}
