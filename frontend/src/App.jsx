import { lazy, Suspense } from "react";
import { BrowserRouter, Routes, Route, Navigate } from "react-router-dom";

import { AuthProvider } from "./context/AuthContext";
import { FavoritesProvider } from "./context/FavoritesContext";
import { LanguageProvider } from "./context/LanguageContext";
import { useAuth } from "./context/useAuth";
import { useLanguage } from "./context/useLanguage";

import Navbar from "./components/Navbar"; 
import Footer from "./components/Footer";

const Home = lazy(() => import("./pages/Home"));
const PropertyDetails = lazy(() => import("./pages/PropertyDetails"));
const Login = lazy(() => import("./pages/Login"));
const Register = lazy(() => import("./pages/Register"));
const Profile = lazy(() => import("./pages/Profile"));
const AgentDashboard = lazy(() => import("./pages/AgentDashboard"));
const AdminDashboard = lazy(() => import("./pages/AdminDashboard"));
const MyInquiries = lazy(() => import("./pages/MyInquiries"));
const Favorites = lazy(() => import("./pages/Favorites"));
const AgentApproval = lazy(() => import("./pages/AgentApproval"));

const PublicLayout = ({ children }) => (
  <div className="min-h-screen flex flex-col bg-slate-50 text-slate-900">
    <Navbar />
    <main className="flex-1">{children}</main>
    <Footer />
  </div>
);

const LoadingScreen = () => {
  const { t } = useLanguage();
  return (
    <div className="min-h-screen flex items-center justify-center bg-slate-50">
      <div className="flex flex-col items-center gap-3">
        <div className="h-10 w-10 animate-spin rounded-full border-4 border-slate-200 border-t-blue-600" />
        <p className="text-sm font-medium text-slate-600">{t("common.loading")}</p>
      </div>
    </div>
  );
};

const AuthFormRoute = ({ children }) => {
  const { loading } = useAuth();

  // Wait for an existing stored session to finish validating before allowing a
  // login or registration that would compete with the startup sync.
  if (loading) {
    return <LoadingScreen />;
  }

  return children;
};

const ProtectedRoute = ({ children, allowedRoles }) => {
  const { user, loading } = useAuth();

  if (loading) {
    return <LoadingScreen />;
  }

  if (!user) {
    return <Navigate to="/login" replace />;
  }

  if (allowedRoles && !allowedRoles.includes(user.role)) {
    return <Navigate to="/" replace />;
  }

  return children;
};

const AgentDashboardRoute = ({ children }) => {
  const { user, loading } = useAuth();

  if (loading) {
    return <LoadingScreen />;
  }

  if (!user) {
    return <Navigate to="/login" replace />;
  }

  if (user.role === "admin") {
    return children;
  }

  if (user.role !== "agent") {
    return <Navigate to="/" replace />;
  }

  const status = user.agentApprovalStatus;

  // Legacy Agents with null status remain compatible.
  if (status == null || status === "approved") {
    return children;
  }

  return <Navigate to="/agent-approval" replace />;
};

const AgentApprovalRoute = ({ children }) => {
  const { user, loading } = useAuth();

  if (loading) {
    return <LoadingScreen />;
  }

  if (!user) {
    return <Navigate to="/login" replace />;
  }

  if (user.role === "admin") {
    return <Navigate to="/admin" replace />;
  }

  if (user.role !== "agent") {
    return <Navigate to="/" replace />;
  }

  const status = user.agentApprovalStatus;

  // Approved and legacy Agents should use the dashboard.
  if (status == null || status === "approved") {
    return <Navigate to="/agent" replace />;
  }

  return children;
};

export default function App() {
  return (
    <LanguageProvider>
      <AuthProvider>
        <BrowserRouter>
          <FavoritesProvider>
            <Suspense fallback={<LoadingScreen />}>
              <Routes>
                <Route
                  path="/"
                  element={
                    <PublicLayout>
                      <Home />
                    </PublicLayout>
                  }
                />

                <Route
                  path="/property/:id"
                  element={
                    <PublicLayout>
                      <PropertyDetails />
                    </PublicLayout>
                  }
                />

                <Route
                  path="/login"
                  element={
                    <AuthFormRoute>
                      <PublicLayout>
                        <Login />
                      </PublicLayout>
                    </AuthFormRoute>
                  }
                />

                <Route
                  path="/register"
                  element={
                    <AuthFormRoute>
                      <PublicLayout>
                        <Register />
                      </PublicLayout>
                    </AuthFormRoute>
                  }
                />

                <Route
                  path="/profile"
                  element={
                    <ProtectedRoute>
                      <PublicLayout>
                        <Profile />
                      </PublicLayout>
                    </ProtectedRoute>
                  }
                />

                <Route
                  path="/my-inquiries"
                  element={
                    <ProtectedRoute allowedRoles={["user"]}>
                      <MyInquiries />
                    </ProtectedRoute>
                  }
                />

                <Route
                  path="/favorites"
                  element={
                    <ProtectedRoute allowedRoles={["user"]}>
                      <PublicLayout>
                        <Favorites />
                      </PublicLayout>
                    </ProtectedRoute>
                  }
                />

                <Route
                  path="/agent"
                  element={
                    <AgentDashboardRoute>
                      <AgentDashboard />
                    </AgentDashboardRoute>
                  }
                />

                <Route
                  path="/agent-approval"
                  element={
                    <AgentApprovalRoute>
                      <AgentApproval />
                    </AgentApprovalRoute>
                  }
                />

                <Route
                  path="/admin"
                  element={
                    <ProtectedRoute allowedRoles={["admin"]}>
                      <AdminDashboard />
                    </ProtectedRoute>
                  }
                />

                <Route path="*" element={<Navigate to="/" replace />} />
              </Routes>
            </Suspense>
          </FavoritesProvider>
        </BrowserRouter>
      </AuthProvider>
    </LanguageProvider>
  );
}
