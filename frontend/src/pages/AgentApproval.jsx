import { useCallback, useEffect, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import {
  CheckCircle2,
  Clock3,
  XCircle,
  RefreshCw,
  LogOut,
  Home,
  ShieldCheck,
  AlertCircle,
} from "lucide-react";

import API from "../api/axios";
import { useAuth } from "../context/useAuth";
import { useLanguage } from "../context/useLanguage";
import LanguageSwitcher from "../components/LanguageSwitcher";
import { getApiErrorMessage } from "../utils/localizedError";

const statusContent = {
  pending: {
    icon: Clock3,
    title: "pendingTitle",
    description: "pendingDescription",
    badge: "pendingBadge",
  },
  approved: {
    icon: CheckCircle2,
    title: "approvedTitle",
    description: "approvedDescription",
    badge: "approvedBadge",
  },
  rejected: {
    icon: XCircle,
    title: "rejectedTitle",
    description: "rejectedDescription",
    badge: "rejectedBadge",
  },
};

const colorStyles = {
  pending: {
    icon: "bg-[#B99A68]/15 text-[#17243A]",
    badge: "bg-[#B99A68]/15 text-[#17243A]",
    border: "border-[#B99A68]/40",
  },
  approved: {
    icon: "bg-[#17243A]/10 text-[#17243A]",
    badge: "bg-[#17243A]/10 text-[#17243A]",
    border: "border-[#17243A]/30",
  },
  rejected: {
    icon: "bg-red-100 text-red-700",
    badge: "bg-red-100 text-red-800",
    border: "border-red-200",
  },
};

export default function AgentApproval() {
  const { user, login, logout } = useAuth();
  const { t } = useLanguage();
  const navigate = useNavigate();

  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");

  const approvalStatus = user?.agentApprovalStatus || "pending";
  const content = statusContent[approvalStatus] || statusContent.pending;
  const styles = colorStyles[approvalStatus] || colorStyles.pending;
  const StatusIcon = content.icon;

  const refreshStatus = useCallback(async () => {
    if (!user?.token || loading) return;

    setLoading(true);
    setError("");

    try {
      const { data } = await API.get("/auth/me");
      const latestUser = data.user || data;

      if (latestUser?.role !== "agent") {
        setError(t("agentApproval.loadError"));
        return;
      }

      const updatedUser = {
        ...user,
        ...latestUser,
        token: user.token,
      };

      login(updatedUser);

      if (
        updatedUser.agentApprovalStatus === "approved" ||
        updatedUser.agentApprovalStatus == null
      ) {
        navigate("/agent", { replace: true });
      }
    } catch (err) {
      console.error("Failed to refresh agent approval status:", err);

      setError(getApiErrorMessage(err, t, t("agentApproval.loadError")));
    } finally {
      setLoading(false);
    }
  }, [user, login, navigate, t, loading]);

  useEffect(() => {
    if (user?.role === "agent" && user.agentApprovalStatus == null) {
      navigate("/agent", { replace: true });
    }
  }, [user, navigate]);

  const handleLogout = async () => {
    try {
      await API.post("/auth/logout");
    } catch (err) {
      console.error("Server logout failed:", err);
    } finally {
      logout();
      navigate("/login", { replace: true });
    }
  };

  return (
    <div className="min-h-screen bg-[#E9EDF2] px-4 py-8 sm:py-14">
      <div className="mx-auto max-w-2xl">
        <header className="mb-8 flex items-center justify-between gap-4">
          <Link
            to="/"
            className="flex shrink-0 items-center"
          >
            <img
              src="/hantiraad-bg-white-logo.svg"
              alt="HantiRaad"
              className="h-auto w-32 object-contain sm:w-40"
            />
          </Link>

          <div className="flex items-center gap-2">
            <LanguageSwitcher />
          <button
            type="button"
            onClick={handleLogout}
            className="flex items-center gap-2 rounded-xl border border-[#DCE2E9] bg-white px-4 py-2.5 text-sm font-semibold text-[#64748B] transition hover:border-red-200 hover:bg-red-50 hover:text-red-600"
          >
            <LogOut className="h-4 w-4" />
            {t("agentApproval.logout")}
          </button>
          </div>
        </header>

        <main className="overflow-hidden rounded-3xl border border-[#DCE2E9] bg-white shadow-sm">
          <div className="border-b border-[#DCE2E9] px-6 py-8 text-center sm:px-10">
            <div className="mx-auto mb-5 flex h-16 w-16 items-center justify-center rounded-2xl bg-[#E9EDF2] text-[#17243A]">
              <ShieldCheck className="h-9 w-9 text-[#B99A68]" />
            </div>

            <p className="mb-2 text-sm font-bold uppercase tracking-wider text-[#B99A68]">
              {t("agentApproval.verificationEyebrow")}
            </p>

            <h1 className="text-2xl font-extrabold text-[#17243A] sm:text-3xl">
              {t("agentApproval.title")}
            </h1>

            <p className="mx-auto mt-3 max-w-lg text-sm leading-6 text-[#64748B]">
              {t("agentApproval.description")}
            </p>
          </div>

          <div className="px-6 py-9 sm:px-10">
            <div
              className={`rounded-2xl border ${styles.border} bg-[#E9EDF2]/70 p-6 text-center sm:p-8`}
            >
              <div
                className={`mx-auto mb-5 flex h-16 w-16 items-center justify-center rounded-full ${styles.icon}`}
              >
                <StatusIcon className="h-9 w-9" />
              </div>

              <span
                className={`inline-flex rounded-full px-4 py-1.5 text-xs font-bold ${styles.badge}`}
              >
                {t(`agentApproval.${content.badge}`)}
              </span>

              <h2 className="mt-5 text-xl font-extrabold text-[#17243A] sm:text-2xl">
                {t(`agentApproval.${content.title}`)}
              </h2>

              <p className="mx-auto mt-3 max-w-lg text-sm leading-7 text-[#64748B]">
                {t(`agentApproval.${content.description}`)}
              </p>
            </div>

            {error && (
              <div
                role="alert"
                className="mt-5 flex items-start gap-3 rounded-xl border border-red-200 bg-red-50 p-4 text-sm text-red-700"
              >
                <AlertCircle className="mt-0.5 h-5 w-5 shrink-0" />
                <p>{error}</p>
              </div>
            )}

            <div className="mt-7 flex flex-col gap-3 sm:flex-row">
              {approvalStatus === "approved" ? (
                <button
                  type="button"
                  onClick={() => navigate("/agent")}
                  className="flex flex-1 items-center justify-center gap-2 rounded-xl bg-[#17243A] px-5 py-3.5 font-bold text-white transition hover:bg-[#17243A]/90"
                >
                  <CheckCircle2 className="h-5 w-5 text-[#B99A68]" />
                  {t("agentApproval.dashboard")}
                </button>
              ) : (
                <button
                  type="button"
                  onClick={refreshStatus}
                  disabled={loading}
                  className="flex flex-1 items-center justify-center gap-2 rounded-xl bg-[#17243A] px-5 py-3.5 font-bold text-white transition hover:bg-[#17243A]/90 disabled:cursor-not-allowed disabled:opacity-60"
                >
                  <RefreshCw
                    className={`h-5 w-5 text-[#B99A68] ${loading ? "animate-spin" : ""}`}
                  />
                  {loading
                    ? t("agentApproval.loading")
                    : t("agentApproval.refresh")}
                </button>
              )}

              <Link
                to="/"
                className="flex flex-1 items-center justify-center gap-2 rounded-xl border border-[#DCE2E9] bg-white px-5 py-3.5 font-bold text-[#17243A] transition hover:bg-[#E9EDF2]"
              >
                <Home className="h-5 w-5 text-[#B99A68]" />
                {t("agentApproval.home")}
              </Link>
            </div>

            <div className="mt-8 border-t border-[#DCE2E9] pt-6 text-center">
              <p className="text-xs leading-6 text-[#64748B]">
                {t("agentApproval.supportMessage")}
              </p>
            </div>
          </div>
        </main>

        <p className="mt-6 text-center text-xs text-[#64748B]">
          © {new Date().getFullYear()} Hantiraad. {t("agentApproval.rightsReserved")}
        </p>
      </div>
    </div>
  );
}
