import { useEffect, useRef, useState } from "react";
import { Link, useLocation, useNavigate } from "react-router-dom";
import {
  Mail,
  Lock,
  AlertCircle,
  Eye,
  EyeOff,
  ShieldCheck,
  ArrowRight,
} from "lucide-react";

import API from "../api/axios";
import { useAuth } from "../context/useAuth";
import { useLanguage } from "../context/useLanguage";
import { getApiErrorMessage } from "../utils/localizedError";

export default function Login() {
  const [formData, setFormData] = useState({
    email: "",
    password: "",
  });

  const [fieldErrors, setFieldErrors] = useState({});
  const [serverError, setServerError] = useState("");
  const [loading, setLoading] = useState(false);
  const [showPassword, setShowPassword] = useState(false);

  const { login } = useAuth();
  const { t } = useLanguage();
  const navigate = useNavigate();
  const location = useLocation();

  const [successMessage, setSuccessMessage] = useState(
    () => location.state?.messageKey || "",
  );
  const successClearedRef = useRef(false);

  // Consume the one-time post-password-change message so a refresh or
  // revisit does not display it again indefinitely.
  useEffect(() => {
    if (successMessage && !successClearedRef.current) {
      successClearedRef.current = true;
      navigate(location.pathname, { replace: true, state: null });
    }
  }, [successMessage, location.pathname, navigate]);

  const validate = () => {
    const errors = {};
    const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

    if (!formData.email.trim()) {
      errors.email = t("login.emailRequired");
    } else if (!emailRegex.test(formData.email.trim())) {
      errors.email = t("login.emailInvalid");
    }

    if (!formData.password) {
      errors.password = t("login.passwordRequired");
    }

    setFieldErrors(errors);

    return Object.keys(errors).length === 0;
  };

  const handleSubmit = async (event) => {
    event.preventDefault();

    if (loading) return;

    setServerError("");
    setSuccessMessage("");

    if (!validate()) return;

    setLoading(true);

    try {
      const { data } = await API.post("/auth/login", {
        email: formData.email.trim(),
        password: formData.password,
      });

      login(data);

      if (data.role === "admin") {
        navigate("/admin", { replace: true });
      } else if (
        data.role === "agent" &&
        (data.agentApprovalStatus === "pending" ||
          data.agentApprovalStatus === "rejected")
      ) {
        navigate("/agent-approval", { replace: true });
      } else if (data.role === "agent") {
        navigate("/agent", { replace: true });
      } else {
        navigate("/", { replace: true });
      }
    } catch (error) {
      setServerError(
        getApiErrorMessage(error, t, t("login.invalidCredentials")),
      );
    } finally {
      setLoading(false);
    }
  };

  const handleChange = (event) => {
    const { name, value } = event.target;

    setFormData((current) => ({
      ...current,
      [name]: value,
    }));

    if (fieldErrors[name]) {
      setFieldErrors((current) => ({
        ...current,
        [name]: null,
      }));
    }

    if (serverError) {
      setServerError("");
    setSuccessMessage("");
    }
  };

  return (
    <main className="flex min-h-[calc(100vh-72px)] items-center justify-center bg-brand-silver px-4 py-12 sm:px-6">
      <div className="w-full max-w-md">
        {/* Brand introduction */}
        <div className="mb-7 text-center">
          <img
            src="/hantiraad-bg-white-logo.svg"
            alt="HantiRaad"
            className="mx-auto mb-4 h-auto w-48 object-contain sm:w-56"
          />

          <h1 className="text-3xl font-extrabold tracking-tight text-brand-navy sm:text-4xl">
            {t("login.title")}
          </h1>

          <p className="mx-auto mt-2 max-w-sm text-sm leading-6 text-slate-500">
            {t("login.description")}
          </p>
        </div>

        {/* Login card */}
        <section className="overflow-hidden rounded-3xl border border-slate-200/80 bg-white shadow-xl shadow-slate-900/5">
          <div className="h-1.5 bg-brand-gold" />

          <div className="p-6 sm:p-9">
            <div className="mb-7 flex items-center gap-3 rounded-xl bg-brand-silver/70 p-3">
              <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-white text-brand-navy shadow-sm">
                <ShieldCheck className="h-5 w-5" />
              </div>

              <div>
                <p className="text-sm font-bold text-brand-navy">
                  {t("login.title")}
                </p>
                <p className="text-xs text-slate-500">
                  {t("login.secureAccess")}
                </p>
              </div>
            </div>

            {successMessage && (
              <div
                role="status"
                className="mb-5 flex items-start gap-2.5 rounded-xl border border-emerald-200 bg-emerald-50 p-3.5 text-sm text-emerald-700"
              >
                <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0" />
                <span className="leading-5">{t(successMessage)}</span>
              </div>
            )}

            {/* Server error */}
            {serverError && (
              <div
                role="alert"
                className="mb-5 flex items-start gap-2.5 rounded-xl border border-red-200 bg-red-50 p-3.5 text-sm text-red-700"
              >
                <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
                <span className="leading-5">{serverError}</span>
              </div>
            )}

            <form onSubmit={handleSubmit} noValidate className="space-y-5">
              {/* Email */}
              <div>
                <label
                  htmlFor="login-email"
                  className="mb-2 block text-sm font-bold text-brand-navy"
                >
                  {t("login.email")}
                </label>

                <div className="group relative">
                  <Mail
                    className={`absolute left-4 top-1/2 h-4 w-4 -translate-y-1/2 transition ${
                      fieldErrors.email
                        ? "text-red-500"
                        : "text-slate-400 group-focus-within:text-brand-gold"
                    }`}
                  />

                  <input
                    id="login-email"
                    name="email"
                    type="email"
                    autoComplete="email"
                    placeholder="example@gmail.com"
                    value={formData.email}
                    aria-invalid={Boolean(fieldErrors.email)}
                    aria-describedby={
                      fieldErrors.email ? "login-email-error" : undefined
                    }
                    onChange={handleChange}
                    className={`w-full rounded-xl border bg-white py-3.5 pl-11 pr-4 text-sm text-brand-navy outline-none transition placeholder:text-slate-400 focus:ring-4 ${
                      fieldErrors.email
                        ? "border-red-400 focus:border-red-500 focus:ring-red-100"
                        : "border-slate-200 focus:border-brand-gold focus:ring-brand-gold/10"
                    }`}
                  />
                </div>

                {fieldErrors.email && (
                  <p
                    id="login-email-error"
                    className="mt-2 flex items-center gap-1.5 text-xs font-medium text-red-600"
                  >
                    <AlertCircle className="h-3.5 w-3.5" />
                    {fieldErrors.email}
                  </p>
                )}
              </div>

              {/* Password */}
              <div>
                <label
                  htmlFor="login-password"
                  className="mb-2 block text-sm font-bold text-brand-navy"
                >
                  {t("login.password")}
                </label>

                <div className="group relative">
                  <Lock
                    className={`absolute left-4 top-1/2 h-4 w-4 -translate-y-1/2 transition ${
                      fieldErrors.password
                        ? "text-red-500"
                        : "text-slate-400 group-focus-within:text-brand-gold"
                    }`}
                  />

                  <input
                    id="login-password"
                    name="password"
                    type={showPassword ? "text" : "password"}
                    autoComplete="current-password"
                    placeholder="••••••••"
                    value={formData.password}
                    aria-invalid={Boolean(fieldErrors.password)}
                    aria-describedby={
                      fieldErrors.password ? "login-password-error" : undefined
                    }
                    onChange={handleChange}
                    className={`w-full rounded-xl border bg-white py-3.5 pl-11 pr-12 text-sm text-brand-navy outline-none transition placeholder:text-slate-400 focus:ring-4 ${
                      fieldErrors.password
                        ? "border-red-400 focus:border-red-500 focus:ring-red-100"
                        : "border-slate-200 focus:border-brand-gold focus:ring-brand-gold/10"
                    }`}
                  />

                  <button
                    type="button"
                    onClick={() => setShowPassword((current) => !current)}
                    aria-label={
                      showPassword ? t("login.hidePassword") : t("login.showPassword")
                    }
                    aria-pressed={showPassword}
                    className="absolute right-4 top-1/2 -translate-y-1/2 rounded-md text-slate-400 transition hover:text-brand-navy focus-visible:outline-2 focus-visible:outline-brand-gold"
                  >
                    {showPassword ? (
                      <EyeOff className="h-4 w-4" />
                    ) : (
                      <Eye className="h-4 w-4" />
                    )}
                  </button>
                </div>

                {fieldErrors.password && (
                  <p
                    id="login-password-error"
                    className="mt-2 flex items-center gap-1.5 text-xs font-medium text-red-600"
                  >
                    <AlertCircle className="h-3.5 w-3.5" />
                    {fieldErrors.password}
                  </p>
                )}
              </div>

              
              {/* Submit */}
              <button
                type="submit"
                disabled={loading}
                className="group flex w-full items-center justify-center gap-2 rounded-xl bg-brand-navy px-5 py-3.5 text-sm font-bold text-white shadow-md shadow-brand-navy/15 transition duration-200 hover:bg-[#223652] hover:shadow-lg disabled:cursor-not-allowed disabled:opacity-60"
              >
                {loading ? (
                  <>
                    <span className="h-4 w-4 animate-spin rounded-full border-2 border-white/30 border-t-white" />
                    {t("login.checking")}
                  </>
                ) : (
                  <>
                    {t("login.submit")}
                    <ArrowRight className="h-4 w-4 transition-transform group-hover:translate-x-1" />
                  </>
                )}
              </button>
            </form>

            {/* Register link */}
            <div className="mt-7 border-t border-slate-100 pt-6 text-center">
              <p className="text-sm text-slate-500">
                {t("login.noAccount")}{" "}
                <Link
                  to="/register"
                  className="font-bold text-brand-navy underline decoration-brand-gold decoration-2 underline-offset-4 transition hover:text-brand-gold"
                >
                  {t("login.register")}
                </Link>
              </p>
            </div>
          </div>
        </section>

        <p className="mt-6 text-center text-xs text-slate-400">
          <ShieldCheck className="mr-1 inline h-3.5 w-3.5" />
          {t("login.secureFooter")}
        </p>
      </div>
    </main>
  );
}
