import { useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import {
  Home,
  LogOut,
  Menu,
  X,
  ShieldCheck,
  Building2,
  UserCheck,
  UserCircle,
} from "lucide-react";

import { useAuth } from "../context/useAuth";
import { useLanguage } from "../context/useLanguage";
import API from "../api/axios";
import LanguageSwitcher from "./LanguageSwitcher";

export default function DashboardLayout({
  title,
  menuItems,
  activeTab,
  setActiveTab,
  children,
}) {
  const { user, logout } = useAuth();
  const { language } = useLanguage();
  const navigate = useNavigate();
  const [sidebarOpen, setSidebarOpen] = useState(false);

  const isEnglish = language === "en";

  const labels = {
    admin: isEnglish ? "Administrator" : "Maamule Guud",
    agent: isEnglish ? "Agent / Seller" : "Dilaal / Iibiye",
    user: isEnglish ? "Customer" : "Macmiil",
    profile: isEnglish ? "My Profile" : "Profile-kayga",
    home: isEnglish ? "Public Homepage" : "Bogga Hore",
    logout: isEnglish ? "Log Out" : "Ka Bax System-ka",
    close: isEnglish ? "Close sidebar" : "Xir qaybta dhinaca",
    open: isEnglish ? "Open sidebar" : "Fur qaybta dhinaca",
    systemName: isEnglish
      ? "Hantiraad Real Estate System"
      : "Nidaamka Hantiraad",
  };

  const handleLogout = async () => {
    try {
      await API.post("/auth/logout");
    } catch (error) {
      console.error("Server logout failed:", error);
    } finally {
      logout();
      navigate("/login", { replace: true });
    }
  };

  const roleBadge = {
    admin: {
      label: labels.admin,
      color: "bg-[#B99A68]/20 text-[#B99A68] border-[#B99A68]/35",
      icon: ShieldCheck,
    },
    agent: {
      label: labels.agent,
      color: "bg-white/10 text-white border-[#DCE2E9]/25",
      icon: Building2,
    },
    user: {
      label: labels.user,
      color: "bg-[#E9EDF2]/15 text-[#E9EDF2] border-[#DCE2E9]/25",
      icon: UserCheck,
    },
  }[user?.role || "user"];

  const RoleIcon = roleBadge.icon;

  return (
    <div className="flex min-h-screen bg-[#E9EDF2]">
      {sidebarOpen && (
        <div
          onClick={() => setSidebarOpen(false)}
          className="fixed inset-0 z-40 bg-[#17243A]/60 lg:hidden"
        />
      )}

      <aside
        className={`fixed inset-y-0 left-0 z-50 flex h-screen w-72 flex-col bg-[#17243A] text-white transition-transform duration-300 lg:sticky lg:top-0 lg:shrink-0 ${
          sidebarOpen ? "translate-x-0" : "-translate-x-full lg:translate-x-0"
        }`}
      >
        <div className="flex h-16 items-center justify-between border-b border-white/10 px-6">
          <Link
            to="/"
            className="flex items-center gap-2.5 text-xl font-extrabold tracking-tight text-white"
          >
            <img
              src="/hantiraad-bg-navy-logo.svg"
              alt="HantiRaad"
              className="h-auto w-40 max-w-full object-contain sm:w-44"
            />
          </Link>

          <button
            type="button"
            onClick={() => setSidebarOpen(false)}
            className="text-[#64748B] hover:text-white lg:hidden"
            aria-label={labels.close}
          >
            <X className="h-6 w-6" />
          </button>
        </div>

        <div className="border-b border-white/10 p-5">
          <div className="flex items-center gap-3">
            <div className="flex h-11 w-11 items-center justify-center rounded-full bg-[#B99A68] text-lg font-bold text-[#17243A]">
              {user?.name?.charAt(0).toUpperCase()}
            </div>

            <div className="overflow-hidden">
              <p className="truncate text-sm font-semibold text-white">
                {user?.name}
              </p>
              <p className="truncate text-xs text-[#E9EDF2]/70">{user?.email}</p>
            </div>
          </div>

          <div
            className={`mt-3 inline-flex items-center gap-1.5 rounded-md border px-2.5 py-1 text-xs font-medium ${roleBadge.color}`}
          >
            <RoleIcon className="h-3.5 w-3.5" />
            <span>{roleBadge.label}</span>
          </div>
        </div>

        <nav className="flex-1 space-y-1.5 overflow-y-auto px-4 py-6">
          {menuItems.map((item) => {
            const Icon = item.icon;
            const isActive = activeTab === item.id;

            return (
              <button
                type="button"
                key={item.id}
                onClick={() => {
                  setActiveTab(item.id);
                  setSidebarOpen(false);
                }}
                className={`flex w-full items-center justify-between rounded-xl px-4 py-3 text-sm font-medium transition ${
                  isActive
                    ? "bg-[#B99A68] text-[#17243A] shadow-lg shadow-black/20"
                    : "text-[#E9EDF2]/80 hover:bg-white/10 hover:text-white"
                }`}
              >
                <span className="flex items-center gap-3">
                  <Icon className="h-5 w-5" />
                  {item.label}
                </span>

                {item.badge > 0 && (
                  <span
                    className={`rounded-full px-2 py-0.5 text-xs font-bold ${
                      isActive
                        ? "bg-[#17243A] text-white"
                        : "bg-[#B99A68] text-[#17243A]"
                    }`}
                  >
                    {item.badge}
                  </span>
                )}
              </button>
            );
          })}
        </nav>

        <div className="space-y-2 border-t border-white/10 p-4">
          <Link
            to="/profile"
            onClick={() => setSidebarOpen(false)}
            className="flex w-full items-center gap-3 rounded-xl px-4 py-2.5 text-sm text-[#E9EDF2]/80 transition hover:bg-white/10 hover:text-white"
          >
            <UserCircle className="h-4 w-4" />
            {labels.profile}
          </Link>

          <Link
            to="/"
            onClick={() => setSidebarOpen(false)}
            className="flex w-full items-center gap-3 rounded-xl px-4 py-2.5 text-sm text-[#E9EDF2]/80 transition hover:bg-white/10 hover:text-white"
          >
            <Home className="h-4 w-4" />
            {labels.home}
          </Link>

          <button
            type="button"
            onClick={handleLogout}
            className="flex w-full items-center gap-3 rounded-xl px-4 py-2.5 text-sm text-red-400 transition hover:bg-red-500/10"
          >
            <LogOut className="h-4 w-4" />
            {labels.logout}
          </button>
        </div>
      </aside>

      <div className="flex min-w-0 flex-1 flex-col">
        <header className="sticky top-0 z-30 flex h-16 items-center justify-between border-b border-[#DCE2E9] bg-white px-6">
          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={() => setSidebarOpen(true)}
              className="rounded-lg p-2 text-[#64748B] hover:bg-[#E9EDF2] lg:hidden"
              aria-label={labels.open}
            >
              <Menu className="h-6 w-6" />
            </button>

            <h1 className="text-xl font-bold text-[#17243A]">{title}</h1>
          </div>

          <div className="flex items-center gap-3">
            <span className="hidden text-xs font-medium text-[#64748B] md:inline sm:text-sm">
              {labels.systemName}
            </span>
            <LanguageSwitcher />
          </div>
        </header>

        <main className="mx-auto w-full max-w-7xl flex-1 p-6">{children}</main>
      </div>
    </div>
  );
}
