import { useEffect, useRef, useState } from "react";
import { Link, useLocation, useNavigate } from "react-router-dom";
import {
  LogOut,
  ShieldCheck,
  PlusCircle,
  Heart,
  UserCircle,
  Menu,
  X,
} from "lucide-react";

import { useAuth } from "../context/useAuth";
import { useFavorites } from "../context/useFavorites";
import { useLanguage } from "../context/useLanguage";

import LanguageSwitcher from "./LanguageSwitcher";
import API from "../api/axios";

export default function Navbar() {
  const { user, logout } = useAuth();
  const { favorites } = useFavorites();
  const { t, language } = useLanguage();
  const [menuOpen, setMenuOpen] = useState(false);
  const menuButtonRef = useRef(null);
  const drawerRef = useRef(null);
  const closeButtonRef = useRef(null);

  const navigate = useNavigate();
  const location = useLocation();

  useEffect(() => {
    if (!menuOpen) return undefined;

    const menuButton = menuButtonRef.current;
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    closeButtonRef.current?.focus();

    const handleKeyDown = (event) => {
      if (event.key === "Escape") {
        setMenuOpen(false);
        return;
      }

      if (
        event.type === "resize" &&
        window.matchMedia("(min-width: 1024px)").matches
      ) {
        setMenuOpen(false);
        return;
      }

      if (event.key !== "Tab") return;

      const focusable = drawerRef.current?.querySelectorAll(
        'a[href], button:not([disabled]), select:not([disabled])',
      );
      if (!focusable?.length) return;

      const first = focusable[0];
      const last = focusable[focusable.length - 1];
      if (!drawerRef.current?.contains(document.activeElement)) {
        event.preventDefault();
        first.focus();
      } else if (event.shiftKey && document.activeElement === first) {
        event.preventDefault();
        last.focus();
      } else if (!event.shiftKey && document.activeElement === last) {
        event.preventDefault();
        first.focus();
      }
    };

    document.addEventListener("keydown", handleKeyDown);
    window.addEventListener("resize", handleKeyDown);
    return () => {
      document.body.style.overflow = previousOverflow;
      document.removeEventListener("keydown", handleKeyDown);
      window.removeEventListener("resize", handleKeyDown);
      menuButton?.focus();
    };
  }, [menuOpen]);

  const handleLogout = async () => {
    setMenuOpen(false);
    try {
      await API.post("/auth/logout");
    } catch (error) {
      console.error("Server logout failed:", error);
    } finally {
      logout();
      navigate("/login", { replace: true });
    }
  };

  const navLinkClass =
    "whitespace-nowrap text-sm font-medium text-slate-600 transition-colors duration-200 hover:text-brand-gold focus-visible:text-brand-navy";
  const drawerLinkClass = (path) =>
    `flex min-h-12 items-center gap-3 rounded-xl px-4 py-3 text-sm font-semibold transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-navy ${
      location.pathname === path
        ? "bg-brand-silver text-brand-navy"
        : "text-slate-700 hover:bg-brand-silver hover:text-brand-navy"
    }`;
  const menuLabel = language === "en" ? "Navigation menu" : "Liiska hagidda";
  const toggleLabel = menuOpen
    ? language === "en"
      ? "Close navigation menu"
      : "Xir liiska hagidda"
    : language === "en"
      ? "Open navigation menu"
      : "Fur liiska hagidda";

  return (
    <>
      <nav className="sticky top-0 z-50 border-b border-slate-200/80 bg-white/95 shadow-sm backdrop-blur-md">
      <div className="mx-auto flex min-h-20 max-w-7xl items-center justify-between gap-3 px-4 py-3 sm:px-6 lg:gap-x-6 lg:px-8">
        <Link
          to="/"
          aria-label={t("navbar.homeAria")}
          className="group flex shrink-0 items-center gap-2.5 rounded-lg"
        >
          <img
            src="/hantiraad-bg-white-logo.svg"
            alt="HantiRaad"
            className="h-auto w-36 object-contain transition-transform duration-200 group-hover:scale-[1.02] sm:w-44 lg:w-48"
          />
        </Link>

        <div className="flex items-center gap-2 lg:hidden">
          <LanguageSwitcher />
          <button
            ref={menuButtonRef}
            type="button"
            onClick={() => setMenuOpen((open) => !open)}
            aria-label={toggleLabel}
            aria-expanded={menuOpen}
            aria-controls="mobile-navigation-drawer"
            className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg border border-slate-200 bg-white text-brand-navy transition hover:bg-brand-silver focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-navy"
          >
            {menuOpen ? <X className="h-5 w-5" /> : <Menu className="h-5 w-5" />}
          </button>
        </div>

        <div className="hidden min-w-0 flex-1 flex-wrap items-center justify-end gap-x-3 gap-y-2 lg:flex lg:flex-nowrap lg:gap-x-4">
          <div className="flex items-center gap-3 sm:gap-4">
            <Link to="/" className={navLinkClass}>
              {t("navbar.properties")}
            </Link>

            {user?.role === "user" && (
              <>
                <Link to="/my-inquiries" className={navLinkClass}>
                  {t("navbar.inquiries")}
                </Link>

                <Link
                  to="/favorites"
                  className="flex shrink-0 items-center gap-1.5 whitespace-nowrap text-sm font-medium text-slate-600 transition-colors hover:text-rose-600"
                >
                  <Heart className="h-4 w-4 shrink-0" />
                  <span>{t("navbar.favorites")}</span>

                  {favorites.length > 0 && (
                    <span className="flex h-5 min-w-5 items-center justify-center rounded-full bg-rose-100 px-1 text-xs font-bold text-rose-700">
                      {favorites.length}
                    </span>
                  )}
                </Link>
              </>
            )}

            {user?.role === "agent" && (
              <Link
                to="/agent"
                className="flex shrink-0 items-center gap-1.5 whitespace-nowrap rounded-lg border border-brand-gold/30 bg-brand-gold/10 px-3 py-2 text-sm font-semibold text-brand-navy transition-colors hover:bg-brand-gold/20"
              >
                <PlusCircle className="h-4 w-4 shrink-0 text-brand-gold" />
                {t("navbar.agentPanel")}
              </Link>
            )}

            {user?.role === "admin" && (
              <Link
                to="/admin"
                className="flex shrink-0 items-center gap-1.5 whitespace-nowrap rounded-lg bg-brand-navy px-3 py-2 text-sm font-semibold text-white transition-colors hover:bg-slate-800"
              >
                <ShieldCheck className="h-4 w-4 shrink-0 text-brand-gold" />
                {t("navbar.adminPanel")}
              </Link>
            )}
          </div>

          <div className="flex shrink-0 items-center gap-2 border-slate-200 lg:border-l lg:pl-4">
            {user ? (
              <>
                <Link
                  to="/profile"
                  className="flex items-center gap-1.5 whitespace-nowrap rounded-lg px-2.5 py-2 text-sm font-medium text-slate-600 transition-colors hover:bg-brand-silver hover:text-brand-gold"
                >
                  <UserCircle className="h-4 w-4 shrink-0" />
                  <span className="hidden xl:inline">{t("navbar.profile")}</span>
                  <span className="max-w-28 truncate text-slate-500 xl:hidden">
                    {user.name}
                  </span>
                </Link>

                <button
                  type="button"
                  onClick={handleLogout}
                  className="flex items-center gap-1.5 whitespace-nowrap rounded-lg px-3 py-2 text-sm font-semibold text-red-600 transition-colors hover:bg-red-50"
                >
                  <LogOut className="h-4 w-4 shrink-0" />
                  {t("navbar.logout")}
                </button>
              </>
            ) : (
              <>
                <Link
                  to="/login"
                  className="whitespace-nowrap rounded-lg px-3 py-2 text-sm font-semibold text-brand-navy transition-colors hover:bg-brand-silver"
                >
                  {t("navbar.login")}
                </Link>

                <Link
                  to="/register"
                  className="whitespace-nowrap rounded-lg bg-brand-navy px-4 py-2.5 text-sm font-semibold text-white shadow-sm transition-all duration-200 hover:bg-slate-800 hover:shadow-md"
                >
                  {t("navbar.register")}
                </Link>
              </>
            )}

            <div className="shrink-0">
              <LanguageSwitcher />
            </div>
          </div>
        </div>
      </div>

      </nav>

      <div
        className={`fixed inset-0 z-[60] lg:hidden ${
          menuOpen ? "" : "pointer-events-none"
        }`}
        aria-hidden={!menuOpen}
      >
        <button
          type="button"
          tabIndex={-1}
          aria-label={language === "en" ? "Close menu overlay" : "Xir daaha liiska"}
          onClick={() => setMenuOpen(false)}
          className={`absolute inset-0 z-0 h-full w-full bg-slate-950/45 transition-opacity duration-300 ${
            menuOpen ? "opacity-100" : "opacity-0"
          }`}
        />

        <aside
          id="mobile-navigation-drawer"
          ref={drawerRef}
          role="dialog"
          aria-modal="true"
          aria-label={menuLabel}
          aria-hidden={!menuOpen}
          inert={!menuOpen}
          className={`absolute inset-y-0 right-0 z-10 flex w-[min(75vw,20rem)] flex-col border-l border-slate-200 bg-white shadow-2xl transition-transform duration-300 ease-out ${
            menuOpen ? "translate-x-0" : "translate-x-full"
          }`}
        >
             <div className="flex h-16 shrink-0 items-center justify-between border-b border-slate-200 px-5">
            <Link to="/" onClick={() => setMenuOpen(false)} className="shrink-0">
              <img
                src="/hantiraad-bg-white-logo.svg"
                alt="HantiRaad"
                className="h-auto w-36 object-contain"
              />
            </Link>
            <button
              ref={closeButtonRef}
              type="button"
              onClick={() => setMenuOpen(false)}
              aria-label={language === "en" ? "Close navigation menu" : "Xir liiska hagidda"}
              className="flex h-10 w-10 items-center justify-center rounded-lg text-brand-navy transition hover:bg-brand-silver focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-navy"
            >
              <X className="h-5 w-5" />
            </button>
          </div>
       

          <nav aria-label={menuLabel} className="flex-1 overflow-y-auto p-4">
            <div className="space-y-1">
              <Link
                to="/"
                onClick={() => setMenuOpen(false)}
                className={drawerLinkClass("/")}
              >
                {t("navbar.properties")}
              </Link>

              {user?.role === "user" && (
                <>
                  <Link
                    to="/my-inquiries"
                    onClick={() => setMenuOpen(false)}
                    className={drawerLinkClass("/my-inquiries")}
                  >
                    {t("navbar.inquiries")}
                  </Link>
                  <Link
                    to="/favorites"
                    onClick={() => setMenuOpen(false)}
                    className={drawerLinkClass("/favorites")}
                  >
                    <Heart className="h-4 w-4 shrink-0" />
                    <span className="flex-1">{t("navbar.favorites")}</span>
                    {favorites.length > 0 && (
                      <span className="flex h-5 min-w-5 items-center justify-center rounded-full bg-rose-100 px-1 text-xs font-bold text-rose-700">
                        {favorites.length}
                      </span>
                    )}
                  </Link>
                </>
              )}

              {user?.role === "agent" && (
                <Link
                  to="/agent"
                  onClick={() => setMenuOpen(false)}
                  className={drawerLinkClass("/agent")}
                >
                  <PlusCircle className="h-4 w-4 shrink-0 text-brand-gold" />
                  {t("navbar.agentPanel")}
                </Link>
              )}

              {user?.role === "admin" && (
                <Link
                  to="/admin"
                  onClick={() => setMenuOpen(false)}
                  className={drawerLinkClass("/admin")}
                >
                  <ShieldCheck className="h-4 w-4 shrink-0 text-brand-gold" />
                  {t("navbar.adminPanel")}
                </Link>
              )}

              {user ? (
                <>
                  <Link
                    to="/profile"
                    onClick={() => setMenuOpen(false)}
                    className={drawerLinkClass("/profile")}
                  >
                    <UserCircle className="h-4 w-4 shrink-0" />
                    {t("navbar.profile")}
                  </Link>
                  <button
                    type="button"
                    onClick={handleLogout}
                    className="flex min-h-12 w-full items-center gap-3 rounded-xl px-4 py-3 text-left text-sm font-semibold text-red-600 transition-colors hover:bg-red-50 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-red-600"
                  >
                    <LogOut className="h-4 w-4 shrink-0" />
                    {t("navbar.logout")}
                  </button>
                </>
              ) : (
                <>
                  <Link
                    to="/login"
                    onClick={() => setMenuOpen(false)}
                    className={drawerLinkClass("/login")}
                  >
                    {t("navbar.login")}
                  </Link>
                  <Link
                    to="/register"
                    onClick={() => setMenuOpen(false)}
                    className={`flex min-h-12 items-center gap-3 rounded-xl px-4 py-3 text-sm font-semibold text-white transition-colors hover:bg-slate-800 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-navy ${
                      location.pathname === "/register"
                        ? "bg-brand-navy ring-2 ring-brand-gold ring-offset-2"
                        : "bg-brand-navy"
                    }`}
                  >
                    {t("navbar.register")}
                  </Link>
                </>
              )}
            </div>
          </nav>
        </aside>
      </div>
    </>
  );
}
