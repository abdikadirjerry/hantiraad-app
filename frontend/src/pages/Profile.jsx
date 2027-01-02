import { useEffect, useRef, useState } from "react";
import { useNavigate } from "react-router-dom";
import {
  User,
  Mail,
  Phone,
  Lock,
  Save,
  ShieldCheck,
  AlertCircle,
  CheckCircle,
  Loader2,
  KeyRound,
  Eye,
  EyeOff,
  UserRound,
} from "lucide-react";

import API from "../api/axios";
import { useAuth } from "../context/useAuth";
import { useLanguage } from "../context/useLanguage";
import { getApiErrorKey } from "../utils/localizedError";
import {
  isValidPhone,
  isWithinBcryptByteLimit,
} from "../utils/validation";

const translate = (language, somali, english) =>
  language === "en" ? english : somali;

export default function Profile() {
  const { updateUser, logout } = useAuth();
  const { language, t } = useLanguage();
  const navigate = useNavigate();

  const languageRef = useRef(language);
  const profileSubmitLock = useRef(false);
  const passwordSubmitLock = useRef(false);

  useEffect(() => {
    languageRef.current = language;
  }, [language]);

  const tr = (somali, english) => translate(language, somali, english);

  const pair = (so, en) => ({ so, en });
  const toMessageState = (error, so, en) => ({ key: getApiErrorKey(error), so, en });
  const renderMessage = (message) => {
    if (!message) return "";
    if (typeof message === "string") return message;
    if (message.key) return t(message.key);
    return language === "en" ? message.en : message.so;
  };

  const [profile, setProfile] = useState({
    name: "",
    email: "",
    phone: "",
    role: "",
  });

  const [profileLoading, setProfileLoading] = useState(true);
  const [profileSaving, setProfileSaving] = useState(false);
  const [passwordSaving, setPasswordSaving] = useState(false);

  const [profileError, setProfileError] = useState("");
  const [profileSuccess, setProfileSuccess] = useState("");

  const [passwordError, setPasswordError] = useState("");
  const [passwordSuccess, setPasswordSuccess] = useState("");

  const [showPasswords, setShowPasswords] = useState({
    current: false,
    new: false,
    confirm: false,
  });

  const [passwordData, setPasswordData] = useState({
    currentPassword: "",
    newPassword: "",
    confirmPassword: "",
  });

  useEffect(() => {
    let isMounted = true;

    const loadProfile = async () => {
      try {
        const { data } = await API.get("/auth/me");

        if (!isMounted) return;

        setProfile({
          name: data.name || "",
          email: data.email || "",
          phone: data.phone || "",
          role: data.role || "",
        });
      } catch (error) {
        if (!isMounted) return;

        setProfileError(
          toMessageState(
            error,
            "Profile-ka lama soo akhrin karin.",
            "Unable to load your profile.",
          ),
        );
      } finally {
        if (isMounted) {
          setProfileLoading(false);
        }
      }
    };

    loadProfile();

    return () => {
      isMounted = false;
    };
  }, []);

  const handleProfileChange = (event) => {
    const { name, value } = event.target;

    setProfile((current) => ({
      ...current,
      [name]: value,
    }));

    setProfileError("");
    setProfileSuccess("");
  };

  const handleProfileSubmit = async (event) => {
    event.preventDefault();

    if (profileSubmitLock.current) return;

    setProfileError("");
    setProfileSuccess("");

    const name = profile.name.trim();
    const phone = profile.phone.trim();

    if (name.length < 3 || name.length > 80) {
      setProfileError(
        pair(
          "Magacu waa inuu u dhexeeyaa 3 ilaa 80 xaraf.",
          "Name must be between 3 and 80 characters.",
        ),
      );
      return;
    }

    if (!isValidPhone(phone)) {
      setProfileError(
        pair("Fadlan geli telefoon sax ah.", "Please enter a valid phone number."),
      );
      return;
    }

    profileSubmitLock.current = true;
    setProfileSaving(true);

    try {
      const { data } = await API.put("/auth/me", {
        name,
        phone,
      });

      updateUser(data.user);

      setProfile((current) => ({
        ...current,
        name: data.user.name,
        phone: data.user.phone,
      }));

      setProfileSuccess(
        pair(
          "Profile-ka waa la cusboonaysiiyey.",
          "Your profile has been updated.",
        ),
      );
    } catch (error) {
      setProfileError(
        toMessageState(
          error,
          "Profile-ka lama cusboonaysiin karin.",
          "Unable to update your profile.",
        ),
      );
    } finally {
      profileSubmitLock.current = false;
      setProfileSaving(false);
    }
  };

  const handlePasswordChange = (event) => {
    const { name, value } = event.target;

    setPasswordData((current) => ({
      ...current,
      [name]: value,
    }));

    setPasswordError("");
    setPasswordSuccess("");
  };

  const handlePasswordSubmit = async (event) => {
    event.preventDefault();

    if (passwordSubmitLock.current) return;

    setPasswordError("");
    setPasswordSuccess("");

    if (!passwordData.currentPassword) {
      setPasswordError(
        pair("Geli password-kaaga hadda.", "Enter your current password."),
      );
      return;
    }

    if (
      passwordData.newPassword.length < 8 ||
      passwordData.newPassword.length > 128
    ) {
      setPasswordError(
        pair(
          "Password-ka cusub waa inuu ahaadaa 8 ilaa 128 xaraf.",
          "The new password must be between 8 and 128 characters.",
        ),
      );
      return;
    }

    if (!isWithinBcryptByteLimit(passwordData.newPassword)) {
      setPasswordError(
        pair(
          "Password-ka cusub kama badnaan karo 72 byte.",
          "The new password cannot exceed 72 bytes.",
        ),
      );
      return;
    }

    if (passwordData.newPassword !== passwordData.confirmPassword) {
      setPasswordError(
        pair("Password-yada cusub isma laha.", "The new passwords do not match."),
      );
      return;
    }

    if (passwordData.currentPassword === passwordData.newPassword) {
      setPasswordError(
        pair(
          "Password-ka cusub waa inuu ka duwanaadaa kii hore.",
          "The new password must be different from the current password.",
        ),
      );
      return;
    }

    passwordSubmitLock.current = true;
    setPasswordSaving(true);

    try {
      await API.patch("/auth/me/password", {
        currentPassword: passwordData.currentPassword,
        newPassword: passwordData.newPassword,
      });

      setPasswordSuccess(
        pair(
          "Password-ka waa la beddelay. Fadlan dib u soo gal.",
          "Password changed successfully. Please log in again.",
        ),
      );

      setPasswordData({
        currentPassword: "",
        newPassword: "",
        confirmPassword: "",
      });

      setShowPasswords({
        current: false,
        new: false,
        confirm: false,
      });

      // The backend invalidates the previous authentication token.
      logout();

      navigate("/login", {
        replace: true,
        state: { messageKey: "login.passwordChanged" },
      });
    } catch (error) {
      setPasswordError(
        toMessageState(
          error,
          "Password-ka lama beddeli karin.",
          "Unable to change your password.",
        ),
      );
    } finally {
      passwordSubmitLock.current = false;
      setPasswordSaving(false);
    }
  };

  const togglePassword = (field) => {
    setShowPasswords((current) => ({
      ...current,
      [field]: !current[field],
    }));
  };

  const roleLabels = {
    user: tr("Macmiil", "Customer"),
    agent: tr("Dilaal / Iibiye", "Agent / Seller"),
    admin: tr("Maamule", "Administrator"),
  };

  const passwordFields = [
    {
      id: "current-password",
      name: "currentPassword",
      label: tr("Password-ka hadda", "Current Password"),
      field: "current",
      placeholder: tr("Geli password-ka hadda", "Enter current password"),
      autoComplete: "current-password",
    },
    {
      id: "new-password",
      name: "newPassword",
      label: tr("Password-ka cusub", "New Password"),
      field: "new",
      placeholder: tr("Geli password cusub", "Enter new password"),
      autoComplete: "new-password",
      minLength: 8,
      maxLength: 128,
    },
    {
      id: "confirm-password",
      name: "confirmPassword",
      label: tr("Xaqiiji password-ka cusub", "Confirm New Password"),
      field: "confirm",
      placeholder: tr("Mar kale geli password-ka", "Enter password again"),
      autoComplete: "new-password",
    },
  ];

  if (profileLoading) {
    return (
      <main className="flex min-h-[60vh] items-center justify-center bg-brand-silver px-4">
        <div className="flex items-center gap-3 rounded-2xl border border-slate-200 bg-white px-6 py-5 shadow-sm">
          <Loader2 className="h-6 w-6 animate-spin text-brand-gold" />
          <span className="text-sm font-medium text-brand-navy">
            {tr(
              "Profile-ka waa la soo akhrinayaa...",
              "Loading your profile...",
            )}
          </span>
        </div>
      </main>
    );
  }

  return (
    <main className="min-h-screen bg-brand-silver px-4 py-8 sm:py-12">
      <div className="mx-auto max-w-6xl">
        {/* Page heading */}
        <header className="mb-8">
          <div className="mb-3 flex items-center gap-2 text-xs font-bold uppercase tracking-[0.16em] text-brand-gold">
            <ShieldCheck className="h-4 w-4" />
            {tr("Dejinta Akoonka", "Account Settings")}
          </div>

          <h1 className="text-3xl font-extrabold tracking-tight text-brand-navy sm:text-4xl">
            {tr("Profile-kayga", "My Profile")}
          </h1>

          <p className="mt-2 max-w-2xl text-sm leading-6 text-slate-500 sm:text-base">
            {tr(
              "Maamul xogtaada gaarka ah iyo amniga akoonkaaga.",
              "Manage your personal information and account security.",
            )}
          </p>

          <div className="mt-5 h-1 w-16 rounded-full bg-brand-gold" />
        </header>

        <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
          {/* Account summary */}
          <aside className="h-fit overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm lg:sticky lg:top-6 lg:col-span-4">
            <div className="relative overflow-hidden bg-brand-navy px-6 pb-7 pt-8">
              <div className="pointer-events-none absolute -right-10 -top-12 h-36 w-36 rounded-full border border-white/10" />
              <div className="pointer-events-none absolute -bottom-16 -left-8 h-36 w-36 rounded-full border border-brand-gold/20" />

              <div
                className="relative flex h-20 w-20 items-center justify-center rounded-2xl border border-brand-gold/30 bg-brand-gold/15 text-3xl font-extrabold text-brand-gold shadow-lg"
                aria-hidden="true"
              >
                {profile.name.charAt(0).toUpperCase() || (
                  <UserRound className="h-9 w-9" />
                )}
              </div>

              <h2 className="relative mt-5 break-words text-xl font-bold text-white">
                {profile.name}
              </h2>

              <p className="relative mt-1 break-all text-sm text-slate-300">
                {profile.email}
              </p>
            </div>

            <div className="p-6">
              <div className="flex items-center gap-2 rounded-xl border border-brand-gold/25 bg-brand-gold/10 px-4 py-3 text-sm font-bold text-brand-navy">
                <ShieldCheck className="h-5 w-5 shrink-0 text-brand-gold" />
                <span>{roleLabels[profile.role] || profile.role}</span>
              </div>

              <div className="mt-5 space-y-4">
                <div>
                  <p className="text-xs font-semibold uppercase tracking-wide text-slate-400">
                    {tr("Email-ka", "Email Address")}
                  </p>
                  <p className="mt-1 break-all text-sm font-medium text-brand-navy">
                    {profile.email || "—"}
                  </p>
                </div>

                <div>
                  <p className="text-xs font-semibold uppercase tracking-wide text-slate-400">
                    {tr("Telefoonka", "Phone Number")}
                  </p>
                  <p className="mt-1 text-sm font-medium text-brand-navy">
                    {profile.phone || "—"}
                  </p>
                </div>
              </div>

              <div className="mt-6 border-t border-slate-100 pt-5">
                <p className="text-xs leading-5 text-slate-500">
                  {tr(
                    "Akoonkaaga iyo doorkaaga waxaa maamula HantiRaad.",
                    "Your account and role are managed by HantiRaad.",
                  )}
                </p>
              </div>
            </div>
          </aside>

          {/* Main settings */}
          <div className="space-y-6 lg:col-span-8">
            {/* Profile information */}
            <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm sm:p-7">
              <div className="mb-6 flex items-center gap-3">
                <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-brand-navy text-brand-gold">
                  <User className="h-5 w-5" />
                </div>

                <div>
                  <h2 className="text-lg font-bold text-brand-navy">
                    {tr("Xogta Profile-ka", "Profile Information")}
                  </h2>
                  <p className="mt-0.5 text-sm text-slate-500">
                    {tr(
                      "Cusboonaysii magacaaga iyo telefoonkaaga.",
                      "Update your name and phone number.",
                    )}
                  </p>
                </div>
              </div>

              {profileError && (
                <div
                  role="alert"
                  aria-live="assertive"
                  className="mb-5 flex items-start gap-2.5 rounded-xl border border-red-200 bg-red-50 p-3.5 text-sm text-red-700"
                >
                  <AlertCircle className="mt-0.5 h-5 w-5 shrink-0" />
                  <span>{renderMessage(profileError)}</span>
                </div>
              )}

              {profileSuccess && (
                <div
                  role="status"
                  aria-live="polite"
                  className="mb-5 flex items-start gap-2.5 rounded-xl border border-emerald-200 bg-emerald-50 p-3.5 text-sm text-emerald-700"
                >
                  <CheckCircle className="mt-0.5 h-5 w-5 shrink-0" />
                  <span>{renderMessage(profileSuccess)}</span>
                </div>
              )}

              <form onSubmit={handleProfileSubmit} className="space-y-5">
                <div>
                  <label
                    htmlFor="profile-name"
                    className="mb-2 block text-sm font-semibold text-brand-navy"
                  >
                    {tr("Magaca oo buuxa", "Full Name")}
                  </label>

                  <div className="relative">
                    <User className="absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />

                    <input
                      id="profile-name"
                      type="text"
                      name="name"
                      value={profile.name}
                      onChange={handleProfileChange}
                      minLength={3}
                      maxLength={80}
                      autoComplete="name"
                      required
                      className="w-full rounded-xl border border-slate-200 bg-white py-3 pl-11 pr-4 text-sm text-brand-navy outline-none transition hover:border-slate-300 focus:border-brand-gold focus:ring-4 focus:ring-brand-gold/15"
                    />
                  </div>
                </div>

                <div>
                  <label
                    htmlFor="profile-email"
                    className="mb-2 block text-sm font-semibold text-brand-navy"
                  >
                    {tr("Email-ka", "Email Address")}
                  </label>

                  <div className="relative">
                    <Mail className="absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />

                    <input
                      id="profile-email"
                      type="email"
                      value={profile.email}
                      readOnly
                      aria-readonly="true"
                      className="w-full cursor-not-allowed rounded-xl border border-slate-200 bg-slate-50 py-3 pl-11 pr-4 text-sm text-slate-500"
                    />
                  </div>

                  <p className="mt-2 text-xs text-slate-400">
                    {tr(
                      "Email-ka lagama beddeli karo qaybtaan.",
                      "Your email address cannot be changed here.",
                    )}
                  </p>
                </div>

                <div>
                  <label
                    htmlFor="profile-phone"
                    className="mb-2 block text-sm font-semibold text-brand-navy"
                  >
                    {tr("Lambarka telefoonka", "Phone Number")}
                  </label>

                  <div className="relative">
                    <Phone className="absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />

                    <input
                      id="profile-phone"
                      type="tel"
                      name="phone"
                      value={profile.phone}
                      onChange={handleProfileChange}
                      maxLength={20}
                      autoComplete="tel"
                      required
                      className="w-full rounded-xl border border-slate-200 bg-white py-3 pl-11 pr-4 text-sm text-brand-navy outline-none transition hover:border-slate-300 focus:border-brand-gold focus:ring-4 focus:ring-brand-gold/15"
                    />
                  </div>
                </div>

                <div className="border-t border-slate-100 pt-5">
                  <button
                    type="submit"
                    disabled={profileSaving}
                    className="inline-flex w-full items-center justify-center gap-2 rounded-xl bg-brand-navy px-6 py-3 text-sm font-bold text-white shadow-lg shadow-brand-navy/10 transition hover:bg-[#223653] disabled:cursor-not-allowed disabled:opacity-60 sm:w-auto"
                  >
                    {profileSaving ? (
                      <Loader2 className="h-4 w-4 animate-spin" />
                    ) : (
                      <Save className="h-4 w-4" />
                    )}

                    {profileSaving
                      ? tr("Waa la kaydinayaa...", "Saving...")
                      : tr("Kaydi isbeddellada", "Save Changes")}
                  </button>
                </div>
              </form>
            </section>

            {/* Password security */}
            <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm sm:p-7">
              <div className="mb-6 flex items-center gap-3">
                <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-brand-gold/15 text-brand-gold">
                  <KeyRound className="h-5 w-5" />
                </div>

                <div>
                  <h2 className="text-lg font-bold text-brand-navy">
                    {tr("Amniga Password-ka", "Password Security")}
                  </h2>
                  <p className="mt-0.5 text-sm text-slate-500">
                    {tr(
                      "Beddel password-ka si aad u ilaaliso akoonkaaga.",
                      "Change your password to keep your account secure.",
                    )}
                  </p>
                </div>
              </div>

              {passwordError && (
                <div
                  role="alert"
                  aria-live="assertive"
                  className="mb-5 flex items-start gap-2.5 rounded-xl border border-red-200 bg-red-50 p-3.5 text-sm text-red-700"
                >
                  <AlertCircle className="mt-0.5 h-5 w-5 shrink-0" />
                  <span>{renderMessage(passwordError)}</span>
                </div>
              )}

              {passwordSuccess && (
                <div
                  role="status"
                  aria-live="polite"
                  className="mb-5 flex items-start gap-2.5 rounded-xl border border-emerald-200 bg-emerald-50 p-3.5 text-sm text-emerald-700"
                >
                  <CheckCircle className="mt-0.5 h-5 w-5 shrink-0" />
                  <span>{renderMessage(passwordSuccess)}</span>
                </div>
              )}

              <form onSubmit={handlePasswordSubmit} className="space-y-5">
                {passwordFields.map((field) => (
                  <div key={field.id}>
                    <label
                      htmlFor={field.id}
                      className="mb-2 block text-sm font-semibold text-brand-navy"
                    >
                      {field.label}
                    </label>

                    <div className="relative">
                      <Lock className="absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />

                      <input
                        id={field.id}
                        type={showPasswords[field.field] ? "text" : "password"}
                        name={field.name}
                        value={passwordData[field.name]}
                        onChange={handlePasswordChange}
                        placeholder={field.placeholder}
                        autoComplete={field.autoComplete}
                        minLength={field.minLength}
                        maxLength={field.maxLength}
                        required
                        className="w-full rounded-xl border border-slate-200 bg-white py-3 pl-11 pr-12 text-sm text-brand-navy outline-none transition placeholder:text-slate-400 hover:border-slate-300 focus:border-brand-gold focus:ring-4 focus:ring-brand-gold/15"
                      />

                      <button
                        type="button"
                        onClick={() => togglePassword(field.field)}
                        aria-label={
                          showPasswords[field.field]
                            ? tr("Qari password-ka", "Hide password")
                            : tr("Muuji password-ka", "Show password")
                        }
                        aria-pressed={showPasswords[field.field]}
                        className="absolute right-3.5 top-1/2 -translate-y-1/2 rounded-md p-1 text-slate-400 transition hover:text-brand-navy focus-visible:outline-2 focus-visible:outline-brand-gold"
                      >
                        {showPasswords[field.field] ? (
                          <EyeOff className="h-4 w-4" />
                        ) : (
                          <Eye className="h-4 w-4" />
                        )}
                      </button>
                    </div>

                    {field.name === "newPassword" && (
                      <p className="mt-2 text-xs text-slate-400">
                        {tr(
                          "Waa inuu ka koobnaadaa 8 ilaa 128 xaraf.",
                          "Must contain between 8 and 128 characters.",
                        )}
                      </p>
                    )}
                  </div>
                ))}

                <div className="rounded-xl border border-brand-gold/20 bg-brand-gold/5 p-3.5">
                  <div className="flex items-start gap-2.5">
                    <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0 text-brand-gold" />
                    <p className="text-xs leading-5 text-slate-600">
                      {tr(
                        "Markaad beddesho password-ka, waxaa lagaa saarayaa akoonka si aad mar kale ugu soo gasho password-ka cusub.",
                        "Changing your password will sign you out. You will need to log in again using your new password.",
                      )}
                    </p>
                  </div>
                </div>

                <div className="border-t border-slate-100 pt-5">
                  <button
                    type="submit"
                    disabled={passwordSaving}
                    className="inline-flex w-full items-center justify-center gap-2 rounded-xl bg-brand-navy px-6 py-3 text-sm font-bold text-white shadow-lg shadow-brand-navy/10 transition hover:bg-[#223653] disabled:cursor-not-allowed disabled:opacity-60 sm:w-auto"
                  >
                    {passwordSaving ? (
                      <Loader2 className="h-4 w-4 animate-spin" />
                    ) : (
                      <Lock className="h-4 w-4" />
                    )}

                    {passwordSaving
                      ? tr("Waa la beddelayaa...", "Changing...")
                      : tr("Beddel password-ka", "Change Password")}
                  </button>
                </div>
              </form>
            </section>
          </div>
        </div>
      </div>
    </main>
  );
}
