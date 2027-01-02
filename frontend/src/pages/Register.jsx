import { useRef, useState } from "react";
import { Link, useNavigate } from "react-router-dom"; 
import {
  User,
  Mail,
  Phone,
  Lock,
  AlertCircle,
  UserPlus,
  Eye,
  EyeOff,
  ShieldCheck,
  LoaderCircle,
} from "lucide-react";

import API from "../api/axios";
import { useAuth } from "../context/useAuth";
import { useLanguage } from "../context/useLanguage";
import { getApiErrorMessage } from "../utils/localizedError";
import {
  isValidPhone,
  isWithinBcryptByteLimit,
} from "../utils/validation";

export default function Register() {
  const [formData, setFormData] = useState({
    name: "",
    email: "",
    phone: "",
    password: "",
    role: "user",
  });

  const [fieldErrors, setFieldErrors] = useState({});
  const [serverError, setServerError] = useState("");
  const [loading, setLoading] = useState(false);
  const [showPassword, setShowPassword] = useState(false);

  const submissionLock = useRef(false);

  const { login } = useAuth();
  const { t } = useLanguage();
  const navigate = useNavigate();

  const validate = () => {
    const errors = {};
    const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

    if (!formData.name.trim() || formData.name.trim().length < 3) {
      errors.name = t("register.nameRequired");
    } else if (formData.name.trim().length > 80) {
      errors.name = t("register.nameMax");
    }

    if (!formData.email.trim() || !emailRegex.test(formData.email.trim())) {
      errors.email = t("register.emailInvalid");
    }

    if (!isValidPhone(formData.phone)) {
      errors.phone = t("register.phoneInvalid");
    }

    if (!formData.password || formData.password.length < 8) {
      errors.password = t("register.passwordMin");
    } else if (formData.password.length > 128) {
      errors.password = t("register.passwordMax");
    } else if (!isWithinBcryptByteLimit(formData.password)) {
      errors.password = t("register.passwordBytesMax");
    }

    setFieldErrors(errors);

    return Object.keys(errors).length === 0;
  };

  const handleSubmit = async (event) => {
    event.preventDefault();

    if (submissionLock.current) return;

    setServerError("");

    if (!validate()) return;

    submissionLock.current = true;
    setLoading(true);

    try {
      const { data } = await API.post("/auth/register", {
        ...formData,
        name: formData.name.trim(),
        email: formData.email.trim().toLowerCase(),
        phone: formData.phone.trim(),
      });

      login(data);

      if (data.role === "agent") {
        navigate("/agent-approval", { replace: true });
      } else {
        navigate("/", { replace: true });
      }
    } catch (error) {
      setServerError(getApiErrorMessage(error, t, t("register.failed")));
    } finally {
      submissionLock.current = false;
      setLoading(false);
    }
  };

  const updateField = (field, value) => {
    setFormData((previous) => ({
      ...previous,
      [field]: value,
    }));

    setServerError("");

    if (fieldErrors[field]) {
      setFieldErrors((previous) => ({
        ...previous,
        [field]: null,
      }));
    }
  };

  const inputClass = (field) =>
    `w-full rounded-xl border bg-white py-3 pl-11 pr-4 text-sm text-brand-navy placeholder:text-slate-400 outline-none transition-all duration-200 ${
      fieldErrors[field]
        ? "border-red-400 bg-red-50/30 focus:border-red-500 focus:ring-4 focus:ring-red-100"
        : "border-slate-200 hover:border-slate-300 focus:border-brand-gold focus:ring-4 focus:ring-brand-gold/15"
    }`;

  const renderError = (field) =>
    fieldErrors[field] ? (
      <p
        id={`register-${field}-error`}
        className="mt-1.5 flex items-center gap-1.5 text-xs font-medium text-red-600"
      >
        <AlertCircle className="h-3.5 w-3.5 shrink-0" />
        {fieldErrors[field]}
      </p>
    ) : null;

  return (
    <main className="min-h-[calc(100vh-80px)] bg-brand-silver px-4 py-10 sm:py-14">
      <div className="mx-auto max-w-lg">
        <div className="overflow-hidden rounded-3xl border border-slate-200/80 bg-white shadow-xl shadow-brand-navy/5">
          {/* Header */}
          <div className="relative overflow-hidden bg-brand-navy px-6 py-9 text-center sm:px-10">
            <div className="pointer-events-none absolute -right-12 -top-16 h-48 w-48 rounded-full border border-white/10" />
            <div className="pointer-events-none absolute -bottom-24 -left-12 h-48 w-48 rounded-full border border-brand-gold/20" />

            <div className="relative mx-auto mb-4 flex h-14 w-14 items-center justify-center rounded-2xl border border-brand-gold/30 bg-brand-gold/15 text-brand-gold shadow-lg shadow-black/10">
              <UserPlus className="h-7 w-7" />
            </div>

            <h1 className="relative text-2xl font-extrabold tracking-tight text-white sm:text-3xl">
              {t("register.title")}
            </h1>

            <p className="relative mx-auto mt-2 max-w-sm text-sm leading-6 text-slate-300">
              {t("register.description")}
            </p>

            <div className="relative mx-auto mt-5 h-1 w-12 rounded-full bg-brand-gold" />
          </div>

          {/* Form */}
          <div className="px-5 py-7 sm:px-9 sm:py-9">
            <div className="mb-6 flex items-center gap-3 rounded-xl border border-brand-gold/20 bg-brand-gold/5 p-3.5">
              <ShieldCheck className="h-5 w-5 shrink-0 text-brand-gold" />

              <p className="text-xs leading-5 text-slate-600">
{t("register.intro")}
              </p>
            </div>

            {serverError && (
              <div
                role="alert"
                aria-live="assertive"
                className="mb-5 flex items-start gap-2.5 rounded-xl border border-red-200 bg-red-50 p-3.5 text-sm text-red-700"
              >
                <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
                <span>{serverError}</span>
              </div>
            )}

            <form onSubmit={handleSubmit} noValidate className="space-y-4">
              {/* Full name */}
              <div>
                <label
                  htmlFor="register-name"
                  className="mb-1.5 block text-sm font-semibold text-brand-navy"
                >
                  {t("register.name")}
                </label>

                <div className="relative">
                  <User className="absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />

                  <input
                    id="register-name"
                    name="name"
                    type="text"
                    placeholder="Abdikadir Ali"
                    value={formData.name}
                    maxLength={80}
                    autoComplete="name"
                    aria-invalid={Boolean(fieldErrors.name)}
                    aria-describedby={
                      fieldErrors.name ? "register-name-error" : undefined
                    }
                    onChange={(event) =>
                      updateField("name", event.target.value)
                    }
                    className={inputClass("name")}
                  />
                </div>

                {renderError("name")}
              </div>

              {/* Email */}
              <div>
                <label
                  htmlFor="register-email"
                  className="mb-1.5 block text-sm font-semibold text-brand-navy"
                >
                  {t("register.email")}
                </label>

                <div className="relative">
                  <Mail className="absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />

                  <input
                    id="register-email"
                    name="email"
                    type="email"
                    placeholder="example@gmail.com"
                    value={formData.email}
                    autoComplete="email"
                    maxLength={254}
                    aria-invalid={Boolean(fieldErrors.email)}
                    aria-describedby={
                      fieldErrors.email ? "register-email-error" : undefined
                    }
                    onChange={(event) =>
                      updateField("email", event.target.value)
                    }
                    className={inputClass("email")}
                  />
                </div>

                {renderError("email")}
              </div>

              {/* Phone */}
              <div>
                <label
                  htmlFor="register-phone"
                  className="mb-1.5 block text-sm font-semibold text-brand-navy"
                >
                  {t("register.phone")}
                </label>

                <div className="relative">
                  <Phone className="absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />

                  <input
                    id="register-phone"
                    name="phone"
                    type="tel"
                    placeholder="0634000000"
                    value={formData.phone}
                    autoComplete="tel"
                    maxLength={20}
                    aria-invalid={Boolean(fieldErrors.phone)}
                    aria-describedby={
                      fieldErrors.phone ? "register-phone-error" : undefined
                    }
                    onChange={(event) =>
                      updateField("phone", event.target.value)
                    }
                    className={inputClass("phone")}
                  />
                </div>

                {renderError("phone")}
              </div>

              {/* Password */}
              <div>
                <label
                  htmlFor="register-password"
                  className="mb-1.5 block text-sm font-semibold text-brand-navy"
                >
                  {t("register.password")}
                </label>

                <div className="relative">
                  <Lock className="absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />

                  <input
                    id="register-password"
                    name="password"
                    type={showPassword ? "text" : "password"}
                    placeholder={t("register.passwordPlaceholder")}
                    value={formData.password}
                    autoComplete="new-password"
                    minLength={8}
                    maxLength={128}
                    aria-invalid={Boolean(fieldErrors.password)}
                    aria-describedby={
                      fieldErrors.password
                        ? "register-password-error"
                        : undefined
                    }
                    onChange={(event) =>
                      updateField("password", event.target.value)
                    }
                    className="w-full rounded-xl border border-slate-200 bg-white py-3 pl-11 pr-12 text-sm text-brand-navy placeholder:text-slate-400 outline-none transition-all duration-200 hover:border-slate-300 focus:border-brand-gold focus:ring-4 focus:ring-brand-gold/15"
                  />

                  <button
                    type="button"
                    onClick={() => setShowPassword((previous) => !previous)}
                    aria-label={
                      showPassword ? t("register.hidePassword") : t("register.showPassword")
                    }
                    aria-pressed={showPassword}
                    className="absolute right-3.5 top-1/2 -translate-y-1/2 rounded-md p-1 text-slate-400 transition hover:text-brand-navy focus-visible:outline-2 focus-visible:outline-brand-gold"
                  >
                    {showPassword ? (
                      <EyeOff className="h-4 w-4" />
                    ) : (
                      <Eye className="h-4 w-4" />
                    )}
                  </button>
                </div>

                {renderError("password")}

                <p className="mt-1.5 text-xs text-slate-400">
                  {t("register.minimum8")}
                </p>
              </div>

              {/* Account role */}
              <div>
                <label
                  htmlFor="register-role"
                  className="mb-1.5 block text-sm font-semibold text-brand-navy"
                >
                  {t("register.role")}
                </label>

                <select
                  id="register-role"
                  name="role"
                  value={formData.role}
                  onChange={(event) => updateField("role", event.target.value)}
                  className="w-full rounded-xl border border-slate-200 bg-white px-4 py-3 text-sm text-brand-navy outline-none transition-all hover:border-slate-300 focus:border-brand-gold focus:ring-4 focus:ring-brand-gold/15"
                >
                  <option value="user">{t("register.customer")}</option>

                  <option value="agent">{t("register.agent")}</option>
                </select>

                {formData.role === "agent" && (
                  <p className="mt-2 rounded-lg bg-brand-gold/10 px-3 py-2 text-xs leading-5 text-slate-600">
{t("register.agentNotice")}
                  </p>
                )}
              </div>

              {/* Submit */}
              <button
                type="submit"
                disabled={loading}
                className="mt-3 flex w-full items-center justify-center gap-2 rounded-xl bg-brand-navy px-5 py-3.5 text-sm font-bold text-white shadow-lg shadow-brand-navy/15 transition-all duration-200 hover:bg-[#223653] hover:shadow-xl hover:shadow-brand-navy/20 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-gold disabled:cursor-not-allowed disabled:opacity-60"
              >
                {loading ? (
                  <>
                    <LoaderCircle className="h-4 w-4 animate-spin" />
                    {t("register.submitting")}
                  </>
                ) : (
                  <>
                    <UserPlus className="h-4 w-4" />
                    {t("register.submit")}
                  </>
                )}
              </button>
            </form>

            {/* Login link */}
            <div className="mt-7 border-t border-slate-100 pt-6 text-center">
              <p className="text-sm text-slate-500">
                {t("register.haveAccount")}{" "}
                <Link
                  to="/login"
                  className="font-bold text-brand-navy underline decoration-brand-gold decoration-2 underline-offset-4 transition hover:text-brand-gold"
                >
                  {t("register.login")}
                </Link>
              </p>
            </div>
          </div>
        </div>

        <p className="mt-5 text-center text-xs text-slate-400">
          {t("register.footer")}
        </p>
      </div>
    </main>
  );
}
