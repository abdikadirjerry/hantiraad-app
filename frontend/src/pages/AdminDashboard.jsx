import {
  useState,
  useEffect, 
  useMemo,
  useCallback,
  useRef,
  lazy,
  Suspense,
} from "react";
import API from "../api/axios";
import DashboardLayout from "../components/DashboardLayout";
import { useAuth } from "../context/useAuth";
import { useLanguage } from "../context/useLanguage";
import { getApiErrorKey } from "../utils/localizedError";
import { getPropertyMedia } from "../utils/propertyVideo";
import { formatUsdAmount } from "../utils/formatUsdAmount.js";

import {
  LayoutDashboard,
  Building2,
  Users,
  CheckCircle2,
  XCircle,
  Trash2,
  Clock,
  Search,
  UserCheck,
  UserX,
  RefreshCw,
  AlertCircle,
  CheckCircle,
  MessageSquare,
  Wallet,
} from "lucide-react";

const AdminCharts = lazy(() => import("../components/AdminCharts"));
const AdminFinance = lazy(() => import("../components/AdminFinance"));


const createInitialProcessingState = () => ({
  properties: [],
  users: [],
  agents: [],
  inquiries: [],
});

const emptyPagination = { page: 1, limit: 20, total: 0, totalPages: 0 };

export default function AdminDashboard() {
  const { user: currentUser } = useAuth();
  const { language, t } = useLanguage();

  const isEnglish = language === "en";
  const tr = (somali, english) => (isEnglish ? english : somali);

  const [activeTab, setActiveTab] = useState("overview");

  const [properties, setProperties] = useState([]);
  const [users, setUsers] = useState([]);
  const [inquiries, setInquiries] = useState([]);
  const [collectionPages, setCollectionPages] = useState({ properties: 1, users: 1, inquiries: 1 });
  const [collectionPagination, setCollectionPagination] = useState({ properties: emptyPagination, users: emptyPagination, inquiries: emptyPagination });
  const [collectionSummary, setCollectionSummary] = useState({ properties: {}, users: {}, inquiries: {} });
  const [documentPreview, setDocumentPreview] = useState(null);
  const [mediaPreview, setMediaPreview] = useState(null);

  const [processing, setProcessing] = useState(createInitialProcessingState);

  const processingLocksRef = useRef({
    properties: new Set(),
    users: new Set(),
    agents: new Set(),
    inquiries: new Set(),
  });

  const [inquiryError, setInquiryError] = useState("");
  const [inquirySuccess, setInquirySuccess] = useState("");
  const [inquiryFilter, setInquiryFilter] = useState("all");

  const [searchTerm, setSearchTerm] = useState("");
  const [statusFilter, setStatusFilter] = useState("all");

  const [userSearch, setUserSearch] = useState("");
  const [userRoleFilter, setUserRoleFilter] = useState("all");
  const [userStatusFilter, setUserStatusFilter] = useState("all");

  const changeCollectionPage = (collection, page) => setCollectionPages((previous) => ({ ...previous, [collection]: page }));
  const renderPagination = (collection) => {
    const meta = collectionPagination[collection];
    return (
      <div className="flex flex-col gap-3 border-t border-slate-200 px-5 py-4 text-sm text-slate-600 sm:flex-row sm:items-center sm:justify-between">
        <span>{tr("Bogga", "Page")} {meta.page} / {Math.max(meta.totalPages, 1)} · {meta.total} {tr("diiwaan", "records")}</span>
        <div className="flex gap-2">
          <button type="button" disabled={meta.page <= 1} onClick={() => changeCollectionPage(collection, meta.page - 1)} className="rounded-xl border border-slate-300 bg-white px-3 py-2 font-semibold transition hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-40">{tr("Hore", "Previous")}</button>
          <button type="button" disabled={meta.page >= meta.totalPages} onClick={() => changeCollectionPage(collection, meta.page + 1)} className="rounded-xl border border-slate-300 bg-white px-3 py-2 font-semibold transition hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-40">{tr("Xiga", "Next")}</button>
        </div>
      </div>
    );
  };

  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [pageError, setPageError] = useState("");
  const [actionMessage, setActionMessage] = useState(null);

  const [rejectionModal, setRejectionModal] = useState(null);
  const [rejectionReason, setRejectionReason] = useState("");
  const [rejectionError, setRejectionError] = useState("");

  const [confirmDialog, setConfirmDialog] = useState(null);

  const rejectionInputRef = useRef(null);
  const rejectionTriggerRef = useRef(null);
  const mountedRef = useRef(false);

  useEffect(() => () => {
    if (documentPreview?.url) URL.revokeObjectURL(documentPreview.url);
  }, [documentPreview]);

  const showMessage = useCallback((type, so, en) => {
    setActionMessage({ type, so, en });
  }, []);

  const toMessageState = useCallback(
    (error, so, en) => ({ key: getApiErrorKey(error), so, en }),
    [],
  );

  const showErrorMessage = useCallback(
    (type, error, so, en) => {
      setActionMessage({ type, key: getApiErrorKey(error), so, en });
    },
    [],
  );

  const renderMessage = (message) => {
    if (!message) return "";
    if (message.key) return t(message.key);
    return isEnglish ? message.en : message.so;
  };

  const setProcessingItem = useCallback((type, id, isProcessing) => {
    const locks = processingLocksRef.current[type];

    if (isProcessing) {
      locks.add(id);
    } else {
      locks.delete(id);
    }

    setProcessing((previous) => ({
      ...previous,
      [type]: Array.from(locks),
    }));
  }, []);

  const isProcessingItem = useCallback(
    (type, id) => processing[type].includes(id),
    [processing],
  );

  // Load all admin dashboard data from one source.
  const loadAdminData = useCallback(async () => {
    const [propRes, userRes, inquiryRes] = await Promise.all([
      API.get("/properties/admin/all", { params: { page: collectionPages.properties, limit: 20, search: searchTerm, status: statusFilter === "all" ? undefined : statusFilter } }),
      API.get("/auth/users", { params: { page: collectionPages.users, limit: 20, search: userSearch, role: userRoleFilter === "all" ? undefined : userRoleFilter, status: userStatusFilter === "all" ? undefined : userStatusFilter } }),
      API.get("/inquiries/agent", { params: { page: collectionPages.inquiries, limit: 20, status: inquiryFilter === "all" ? undefined : inquiryFilter } }),
    ]);

    setProperties(propRes.data.properties || []);
    setUsers(userRes.data.users || []);
    setInquiries(inquiryRes.data.inquiries || []);
    setCollectionPagination({ properties: propRes.data.pagination, users: userRes.data.pagination, inquiries: inquiryRes.data.pagination });
    setCollectionSummary({ properties: propRes.data.summary || {}, users: userRes.data.summary || {}, inquiries: inquiryRes.data.summary || {} });
  }, [collectionPages, searchTerm, statusFilter, userSearch, userRoleFilter, userStatusFilter, inquiryFilter]);

  // Initial data loading.
  useEffect(() => {
    let isActive = true;

    const fetchInitialData = async () => {
      setLoading(true);
      setPageError("");

      try {
        await loadAdminData();
      } catch (error) {
        if (!isActive) return;

        setPageError(
          toMessageState(
            error,
            "Dashboard-ka lama soo gelin karin. Fadlan isku day mar kale.",
            "The dashboard could not be loaded. Please try again.",
          ),
        );
      } finally {
        if (isActive) {
          setLoading(false);
        }
      }
    };

    fetchInitialData();

    return () => {
      isActive = false;
    };
  }, [loadAdminData, toMessageState]);

  useEffect(() => {
    mountedRef.current = true;

    return () => {
      mountedRef.current = false;
    };
  }, []);

  // Refresh data without replacing the entire dashboard with a loading screen.
  const refreshAdminData = useCallback(async () => {
    setRefreshing(true);
    setPageError("");

    try {
      await loadAdminData();
      return true;
    } catch (error) {
      showErrorMessage(
        "error",
        error,
        "Xogta lama cusboonaysiin karin.",
        "Data could not be refreshed.",
      );
      return false;
    } finally {
      setRefreshing(false);
    }
  }, [loadAdminData, showErrorMessage]);

  // Property moderation.
  const updateStatus = async (id, status, triggerElement) => {
    if (isProcessingItem("properties", id)) return;

    if (status === "rejected") {
      rejectionTriggerRef.current = triggerElement || null;
      setRejectionModal({ propertyId: id });
      setRejectionReason("");
      setRejectionError("");
      return;
    }

    setProcessingItem("properties", id, true);
    setActionMessage(null);

    try {
      await API.patch(`/properties/${id}/status`, { status });

      showMessage(
        "success",
        "Hantida si guul leh ayaa loo ansixiyay.",
        "Property approved successfully.",
      );

      await refreshAdminData();
    } catch (error) {
      showErrorMessage(
        "error",
        error,
        "Xaaladda hantida lama beddeli karin.",
        "Property status could not be updated.",
      );
    } finally {
      setProcessingItem("properties", id, false);
    }
  };

  const previewDocument = async (property, document) => {
    setDocumentPreview((current) => {
      if (current?.url) URL.revokeObjectURL(current.url);
      return { loading: true, filename: document.filename };
    });
    try {
      const response = await API.get(`/properties/documents/${property._id}/${document.documentId}`, { responseType: "blob" });
      setDocumentPreview({ url: URL.createObjectURL(response.data), mimeType: document.mimeType, filename: document.filename });
    } catch {
      setDocumentPreview(null);
      showMessage("error", "Dukumentiga lama furi karin. Fadlan mar kale isku day.", "The document could not be opened. Please try again.");
    }
  };

  const previewPropertyVideo = async (property) => {
    try {
      const { data } = await API.get(`/properties/videos/${property._id}`);
      setMediaPreview({ type: "video", url: data.url, name: property.video?.filename || tr("Fiidiyowga hantida", "Property video") });
    } catch {
      showMessage("error", "Fiidiyowga lama furi karin. Fadlan mar kale isku day.", "The property video could not be opened. Please try again.");
    }
  };

  const closeRejectionModal = useCallback(() => {
    if (processing.properties.length > 0) return;

    setRejectionModal(null);
    setRejectionReason("");
    setRejectionError("");

    requestAnimationFrame(() => {
      rejectionTriggerRef.current?.focus();
    });
  }, [processing.properties.length]);

  useEffect(() => {
    if (!rejectionModal) return;

    rejectionInputRef.current?.focus();

    const handleKeyDown = (event) => {
      if (event.key === "Escape") {
        closeRejectionModal();
      }
    };

    window.addEventListener("keydown", handleKeyDown);

    return () => {
      window.removeEventListener("keydown", handleKeyDown);
    };
  }, [rejectionModal, processing.properties.length, closeRejectionModal]);

  const submitRejection = async (event) => {
    event.preventDefault();

    const trimmedReason = rejectionReason.trim();

    if (trimmedReason.length < 5 || trimmedReason.length > 1000) {
      setRejectionError({
        so: "Sababta diidmada waa inay u dhexeysaa 5 ilaa 1000 xaraf.",
        en: "The rejection reason must contain between 5 and 1000 characters.",
      });
      return;
    }

    if (!rejectionModal) return;

    const propertyId = rejectionModal.propertyId;

    if (isProcessingItem("properties", propertyId)) return;

    setProcessingItem("properties", propertyId, true);
    setActionMessage(null);
    setRejectionError("");

    try {
      await API.patch(`/properties/${propertyId}/status`, {
        status: "rejected",
        rejectionReason: trimmedReason,
      });

      setRejectionModal(null);
      setRejectionReason("");

      showMessage(
        "success",
        "Hantida waa la diiday, sababtana waa la kaydiyay.",
        "Property rejected and the reason was saved.",
      );

      await refreshAdminData();
    } catch (error) {
      setRejectionError(
        toMessageState(
          error,
          "Hantida lama diidi karin. Fadlan mar kale isku day.",
          "The property could not be rejected. Please try again.",
        ),
      );
    } finally {
      setProcessingItem("properties", propertyId, false);
    }
  };

  const performDeleteProperty = async (id) => {

    setProcessingItem("properties", id, true);
    setActionMessage(null);

    try {
      await API.delete(`/properties/${id}`);

      showMessage(
        "success",
        "Hantida si guul leh ayaa loo tirtiray.",
        "Property deleted successfully.",
      );

      await refreshAdminData();
    } catch (error) {
      showErrorMessage(
        "error",
        error,
        "Hantida lama tirtiri karin.",
        "The property could not be deleted.",
      );
    } finally {
      setProcessingItem("properties", id, false);
    }
  };

  const deleteProperty = (id) => {
    if (isProcessingItem("properties", id)) return;

    setConfirmDialog({
      soTitle: "Tirtir hantida",
      enTitle: "Delete property",
      soMessage:
        "Ma hubtaa inaad si joogto ah u tirtirto hantidan? Ficilkan dib looma celin karo.",
      enMessage:
        "Are you sure you want to permanently delete this property? This cannot be undone.",
      onConfirm: () => performDeleteProperty(id),
    });
  };

  // User account management.
  const toggleUserStatus = async (targetUser) => {
    const userId = targetUser._id;

    if (isProcessingItem("users", userId)) return;

    const nextStatus = !targetUser.isActive;

    if (!nextStatus && userId === currentUser?._id) {
      showMessage(
        "error",
        "Ma joojin kartid akoonkaaga aad hadda isticmaalayso.",
        "You cannot deactivate the account you are currently using.",
      );
      return;
    }

    setConfirmDialog({
      soTitle: nextStatus ? "Dhaqaaji akoonka" : "Jooji akoonka",
      enTitle: nextStatus ? "Activate account" : "Deactivate account",
      soMessage: nextStatus
        ? `Ma hubtaa inaad dhaqaajiso akoonka ${targetUser.name}?`
        : `Ma hubtaa inaad joojiso akoonka ${targetUser.name}?`,
      enMessage: nextStatus
        ? `Are you sure you want to activate ${targetUser.name}'s account?`
        : `Are you sure you want to deactivate ${targetUser.name}'s account?`,
      onConfirm: () => performToggleUserStatus(targetUser, nextStatus),
    });
    return;
  };

  const performToggleUserStatus = async (targetUser, nextStatus) => {
    const userId = targetUser._id;

    setProcessingItem("users", userId, true);
    setActionMessage(null);

    try {
      const response = await API.patch(`/auth/users/${userId}/status`, {
        isActive: nextStatus,
      });

      setUsers((previousUsers) =>
        previousUsers.map((item) =>
          item._id === userId
            ? { ...item, isActive: response.data.user.isActive }
            : item,
        ),
      );

      showMessage(
        "success",
        nextStatus
          ? "Akoonka si guul leh ayaa loo dhaqaajiyay."
          : "Akoonka si guul leh ayaa loo joojiyay.",
        nextStatus
          ? "Account activated successfully."
          : "Account deactivated successfully.",
      );
    } catch (error) {
      showErrorMessage(
        "error",
        error,
        "Xaaladda akoonka lama beddeli karin.",
        "Account status could not be updated.",
      );
    } finally {
      setProcessingItem("users", userId, false);
    }
  };

  // Inquiry management.
  const updateInquiryStatus = async (id, status) => {
    if (isProcessingItem("inquiries", id)) return;

    setProcessingItem("inquiries", id, true);
    setInquiryError("");
    setInquirySuccess("");

    try {
      const { data } = await API.patch(`/inquiries/${id}/status`, {
        status,
      });

      setInquiries((previousInquiries) =>
        previousInquiries.map((inquiry) =>
          inquiry._id === id
            ? { ...inquiry, status: data.inquiry?.status || status }
            : inquiry,
        ),
      );

      setInquirySuccess(
        status === "closed"
          ? {
              so: "Codsiga si guul leh ayaa loo xiray.",
              en: "Inquiry closed successfully.",
            }
          : {
              so: "Codsiga waxaa loo calaamadeeyay in lala xiriiray.",
              en: "Inquiry marked as contacted.",
            },
      );
    } catch (error) {
      setInquiryError(
        toMessageState(
          error,
          "Xaaladda codsiga lama beddeli karin.",
          "Inquiry status could not be updated.",
        ),
      );
    } finally {
      setProcessingItem("inquiries", id, false);
    }
  };

  // Dashboard statistics.
  const stats = useMemo(() => {
    const propertySummary = collectionSummary.properties || {};
    const amountOrZero = (value) => {
      const amount = typeof value === "number" ? value : Number(value);
      return Number.isFinite(amount) && amount >= 0 ? amount : 0;
    };
    const countOrZero = (value) => Number.isInteger(value) && value >= 0 ? value : 0;
    const pendingCount = collectionSummary.properties.pendingCount || 0;

    const approvedCount = collectionSummary.properties.approvedCount || 0;

    const activeUsers = collectionSummary.users.activeUsers || 0;

    const inactiveUsers = collectionSummary.users.inactiveUsers || 0;

    const categoryData = [
      {
        name: isEnglish ? "House" : "Guryo",
        count: collectionSummary.properties.houses || 0,
      },
      {
        name: isEnglish ? "Land" : "Dhulal",
        count: collectionSummary.properties.lands || 0,
      },
      {
        name: isEnglish ? "Apartments" : "Apartment-yada",
        count: collectionSummary.properties.apartments || 0,
      },
    ];

    const typeData = [
      {
        name: isEnglish ? "Rent" : "Kiro",
        value: collectionSummary.properties.rent || 0,
      },
      {
        name: isEnglish ? "Sale" : "Iib",
        value: collectionSummary.properties.sale || 0,
      },
    ];

    const pendingInquiries = collectionSummary.inquiries.pending || 0;

    const contactedInquiries = collectionSummary.inquiries.contacted || 0;

    const closedInquiries = collectionSummary.inquiries.closed || 0;

    return {
      totalProperties: countOrZero(propertySummary.totalProperties),
      totalPropertiesPrice: amountOrZero(propertySummary.totalPropertiesPrice),
      totalSalePrice: amountOrZero(propertySummary.totalSalePrice),
      totalMonthlyRentPrice: amountOrZero(propertySummary.totalMonthlyRentPrice),
      pendingCount,
      approvedCount,
      activeUsers,
      inactiveUsers,
      categoryData,
      typeData,
      pendingInquiries,
      contactedInquiries,
      closedInquiries,
    };
  }, [collectionSummary, isEnglish]);

  const pendingAgents = useMemo(
    () =>
      users.filter(
        (item) =>
          item.role === "agent" && item.agentApprovalStatus === "pending",
      ),
    [users],
  );

  const updateAgentApproval = (agent, status) => {
    if (isProcessingItem("agents", agent._id)) return;

    setConfirmDialog({
      soTitle: status === "approved" ? "Ansixi codsiga" : "Diid codsiga",
      enTitle: status === "approved" ? "Approve application" : "Reject application",
      soMessage:
        status === "approved"
          ? `Ma hubtaa inaad ansixiso codsiga ${agent.name}?`
          : `Ma hubtaa inaad diiddo codsiga ${agent.name}?`,
      enMessage:
        status === "approved"
          ? `Are you sure you want to approve ${agent.name}'s application?`
          : `Are you sure you want to reject ${agent.name}'s application?`,
      onConfirm: () => performAgentApproval(agent, status),
    });
  };

  const performAgentApproval = async (agent, status) => {
    const agentId = agent._id;

    setProcessingItem("agents", agentId, true);
    setActionMessage(null);

    try {
      await API.patch(`/auth/users/${agentId}/agent-approval`, { status });

      setUsers((previousUsers) =>
        previousUsers.map((item) =>
          item._id === agentId
            ? { ...item, agentApprovalStatus: status }
            : item,
        ),
      );

      showMessage(
        "success",
        status === "approved"
          ? "Codsiga dilaalka waa la ansixiyey."
          : "Codsiga dilaalka waa la diiday.",
        status === "approved"
          ? "Agent application approved."
          : "Agent application rejected.",
      );
    } catch (error) {
      showErrorMessage(
        "error",
        error,
        "Codsiga lama cusboonaysiin karin.",
        "The application could not be updated.",
      );
    } finally {
      setProcessingItem("agents", agentId, false);
    }
  };

  // Navigation items.
  const menuItems = [
    {
      id: "overview",
      label: tr("Guudmar & Jaantusyo", "Overview & Charts"),
      icon: LayoutDashboard,
    },
    {
      id: "properties",
      label: tr("Maamulka Hantida", "Property Management"),
      icon: Building2,
      badge: stats.pendingCount,
    },
    {
      id: "agent-applications",
      label: tr("Codsiyada Dilaallada", "Agent Applications"),
      icon: UserCheck,
      badge: pendingAgents.length,
    },
    {
      id: "users",
      label: tr("Isticmaalayaasha", "Users"),
      icon: Users,
      badge: stats.inactiveUsers,
    },
    {
      id: "inquiries",
      label: tr("Maamulka Weydiimaha", "Inquiry Management"),
      icon: MessageSquare,
      badge: stats.pendingInquiries,
    },
    {
      id: "finance",
      label: tr("Maamulka Maaliyadda", "Finance Management"),
      icon: Wallet,
    },
  ];

  const sectionHeadings = {
    overview: [
      tr("Guudmar & Jaantusyo", "Overview & Charts"),
      tr("Dulmar kooban oo ku saabsan hantida iyo qiimaheeda.", "A snapshot of property activity and listed values."),
    ],
    properties: [
      tr("Maamulka Hantida", "Property Management"),
      tr("Raadi hantida oo dib u eeg xaaladdeeda iyo faylalkeeda.", "Search properties and review their status and submitted files."),
    ],
    "agent-applications": [
      tr("Codsiyada Dilaallada", "Agent Applications"),
      tr("Dib u eeg codsiyada sugaya ansixinta.", "Review agent applications awaiting a decision."),
    ],
    users: [
      tr("Isticmaalayaasha", "Users"),
      tr("Raadi akoonnada oo maamul doorkooda iyo xaaladdooda.", "Find accounts and manage their role and active status."),
    ],
    inquiries: [
      tr("Maamulka Weydiimaha", "Inquiry Management"),
      tr("La soco weydiimaha macaamiisha iyo xaaladda jawaabta.", "Review customer inquiries and update their response status."),
    ],
  }[activeTab];

  // Property filtering.
  const filteredProperties = useMemo(() => {
    const query = searchTerm.trim().toLowerCase();

    return properties.filter((property) => {
      const title = String(property.title || "").toLowerCase();
      const district = String(property.location?.district || "").toLowerCase();
      const agentName = String(property.agent?.name || "").toLowerCase();

      const matchesSearch =
        title.includes(query) ||
        district.includes(query) ||
        agentName.includes(query);

      const matchesStatus =
        statusFilter === "all" || property.status === statusFilter;

      return matchesSearch && matchesStatus;
    });
  }, [properties, searchTerm, statusFilter]);

  // User filtering.
  const filteredUsers = useMemo(() => {
    const query = userSearch.trim().toLowerCase();

    return users.filter((item) => {
      const matchesSearch =
        String(item.name || "")
          .toLowerCase()
          .includes(query) ||
        String(item.email || "")
          .toLowerCase()
          .includes(query) ||
        String(item.phone || "")
          .toLowerCase()
          .includes(query);

      const matchesRole =
        userRoleFilter === "all" || item.role === userRoleFilter;

      const matchesStatus =
        userStatusFilter === "all" ||
        (userStatusFilter === "active" && item.isActive !== false) ||
        (userStatusFilter === "inactive" && item.isActive === false);

      return matchesSearch && matchesRole && matchesStatus;
    });
  }, [users, userSearch, userRoleFilter, userStatusFilter]);

  // Inquiry filtering.
  const filteredInquiries = useMemo(
    () =>
      inquiries.filter(
        (inquiry) =>
          inquiryFilter === "all" || inquiry.status === inquiryFilter,
      ),
    [inquiries, inquiryFilter],
  );

  const formatDate = (date) => {
    if (!date) return "—";

    const parsedDate = new Date(date);

    return Number.isNaN(parsedDate.getTime())
      ? "—"
      : parsedDate.toLocaleDateString(isEnglish ? "en-US" : "so-SO");
  };

  return (
    <DashboardLayout
      title={tr("Qaybta Maamulka Guud", "Admin Dashboard")}
      menuItems={menuItems}
      activeTab={activeTab}
      setActiveTab={setActiveTab}
    >
      <div className="space-y-5">
        {actionMessage && (
          <div
            role="alert"
            className={`flex items-start gap-3 rounded-xl border p-4 ${
              actionMessage.type === "success"
                ? "border-emerald-200 bg-emerald-50 text-emerald-800"
                : "border-red-200 bg-red-50 text-red-800"
            }`}
          >
            {actionMessage.type === "success" ? (
              <CheckCircle className="mt-0.5 h-5 w-5 shrink-0" />
            ) : (
              <AlertCircle className="mt-0.5 h-5 w-5 shrink-0" />
            )}

            <p className="text-sm font-medium">{renderMessage(actionMessage)}</p>

            <button
              type="button"
              onClick={() => setActionMessage(null)}
              className="ml-auto text-sm font-bold"
              aria-label={tr("Xir fariinta", "Close message")}
            >
              ×
            </button>
          </div>
        )}

        {pageError && (
          <div
            role="alert"
            className="rounded-xl border border-red-200 bg-red-50 p-4 text-sm text-red-800"
          >
            <p className="font-semibold">{renderMessage(pageError)}</p>

            <button
              type="button"
              disabled={refreshing}
              onClick={refreshAdminData}
              className="mt-3 inline-flex items-center gap-2 font-bold underline disabled:opacity-50"
            >
              <RefreshCw
                className={`h-4 w-4 ${refreshing ? "animate-spin" : ""}`}
              />
              {tr("Mar kale isku day", "Try again")}
            </button>
          </div>
        )}

        {loading ? (
          <div className="flex flex-col items-center justify-center rounded-2xl border border-slate-200 bg-white p-12">
            <RefreshCw className="h-8 w-8 animate-spin text-emerald-600" />
            <p className="mt-4 text-sm text-slate-500">
              {tr(
                "Dashboard-ka waa la soo gelinayaa...",
                "Loading dashboard...",
              )}
            </p>
          </div>
        ) : (
          <>
            {refreshing && (
              <div
                role="status"
                className="flex items-center gap-2 text-sm font-medium text-slate-500"
              >
                <RefreshCw className="h-4 w-4 animate-spin" />
                {tr("Xogta waa la cusboonaysiinayaa...", "Refreshing data...")}
              </div>
            )}

            {sectionHeadings && (
              <header className="mb-6 rounded-2xl border border-slate-200 bg-gradient-to-br from-white via-white to-emerald-50/60 px-5 py-5 shadow-sm sm:px-7 sm:py-6">
                <p className="text-xs font-bold uppercase tracking-[0.16em] text-emerald-700">
                  {tr("Maamulka HantiRaad", "HantiRaad administration")}
                </p>
                <h2 className="mt-1 text-2xl font-extrabold tracking-tight text-slate-950 sm:text-3xl">
                  {sectionHeadings[0]}
                </h2>
                <p className="mt-2 max-w-3xl text-sm leading-6 text-slate-600">
                  {sectionHeadings[1]}
                </p>
              </header>
            )}

            {/* OVERVIEW & CHARTS */}
            {activeTab === "overview" && (
      <div className="space-y-7">
                <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
                  <div className="flex min-h-32 items-center justify-between rounded-2xl border border-slate-200 border-t-4 border-t-sky-500 bg-white p-5 shadow-sm transition hover:-translate-y-0.5 hover:shadow-md">
                    <div>
                      <p className="text-xs font-bold uppercase tracking-wider text-slate-500">
                        {tr("Wadarta Hantida", "Total Properties")}
                      </p>
                      <p className="mt-2 text-3xl font-extrabold tabular-nums tracking-tight text-slate-900">
                        {stats.totalProperties}
                      </p>
                    </div>
                    <div className="rounded-xl bg-sky-50 p-3.5 text-sky-700">
                      <Building2 className="h-6 w-6" />
                    </div>
                  </div>

                  <div className="flex min-h-32 items-center justify-between rounded-2xl border border-slate-200 border-t-4 border-t-amber-500 bg-white p-5 shadow-sm transition hover:-translate-y-0.5 hover:shadow-md">
                    <div>
                      <p className="text-xs font-bold uppercase tracking-wider text-slate-500">
                        {tr("Sugaya Ansixin", "Awaiting Approval")}
                      </p>
                      <p className="mt-2 text-3xl font-extrabold tabular-nums tracking-tight text-amber-600">
                        {stats.pendingCount}
                      </p>
                    </div>
                    <div className="rounded-xl bg-amber-50 p-3.5 text-amber-600">
                      <Clock className="h-6 w-6" />
                    </div>
                  </div>

                  <div className="flex min-h-32 items-center justify-between rounded-2xl border border-slate-200 border-t-4 border-t-violet-500 bg-white p-5 shadow-sm transition hover:-translate-y-0.5 hover:shadow-md">
                    <div>
                      <p className="text-xs font-bold uppercase tracking-wider text-slate-500">
                        {tr("Isticmaalayaasha", "Total Users")}
                      </p>
                      <p className="mt-2 text-3xl font-extrabold tabular-nums tracking-tight text-slate-900">
                        {users.length}
                      </p>
                      <p className="mt-1 text-xs text-emerald-700">
                        {stats.activeUsers} {tr("firfircoon", "active")}
                      </p>
                    </div>
                    <div className="rounded-xl bg-violet-50 p-3.5 text-violet-700">
                      <Users className="h-6 w-6" />
                    </div>
                  </div>

                  <div className="flex min-h-32 items-center justify-between rounded-2xl border border-slate-200 border-t-4 border-t-emerald-500 bg-white p-5 shadow-sm transition hover:-translate-y-0.5 hover:shadow-md">
                    <div>
                      <p className="text-xs font-bold uppercase tracking-wider text-slate-500">
                        {tr("Hantida La Ansixiyay", "Approved Properties")}
                      </p>
                      <p className="mt-2 text-3xl font-extrabold tabular-nums tracking-tight text-emerald-700">
                        {stats.approvedCount}
                      </p>
                      <p className="mt-1 text-xs text-slate-400">
                        {tr(
                          "Hantida maamulka ansixiyay",
                          "Properties approved by admin",
                        )}
                      </p>
                    </div>
                    <div className="rounded-xl bg-emerald-50 p-3.5 text-emerald-700">
                      <CheckCircle2 className="h-6 w-6" />
                    </div>
                  </div>
                </div>

                <section aria-label={tr("Qiimaha hantida", "Property price statistics")} className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-3">
                  {[
                    { key: "totalPropertiesPrice", label: tr("Wadarta Qiimaha Hantida", "Total Properties Price"), value: stats.totalPropertiesPrice },
                    { key: "totalSalePrice", label: tr("Wadarta Qiimaha Iibka", "Total Sale Price"), value: stats.totalSalePrice },
                    { key: "totalMonthlyRentPrice", label: tr("Wadarta Kirada Bishiiba", "Total Monthly Rent Price"), value: stats.totalMonthlyRentPrice },
                  ].map((item) => (
                    <article key={item.key} className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm transition hover:shadow-md">
                      <p className="text-xs font-bold uppercase tracking-wider text-slate-500">{item.label}</p>
                      <p className="mt-2 break-words text-2xl font-extrabold tabular-nums tracking-tight text-brand-navy">{formatUsdAmount(item.value, language)}</p>
                      <p className="mt-1 text-xs text-slate-500">
                        {tr("Dhammaan xaaladaha ansixinta iyo helitaanka", "All moderation and availability statuses")}
                      </p>
                    </article>
                  ))}
                </section>

                <Suspense
                  fallback={
                    <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
                      {[1, 2].map((item) => (
                        <div
                          key={item}
                          className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm"
                        >
                          <div className="mb-6 h-5 w-40 animate-pulse rounded bg-slate-100" />
                          <div className="h-72 animate-pulse rounded-xl bg-slate-50" />
                        </div>
                      ))}
                    </div>
                  }
                >
                  <AdminCharts stats={stats} tr={tr} />
                </Suspense>
              </div>
            )}

            {activeTab === "finance" && (
              <Suspense fallback={<div role="status" className="rounded-xl border bg-white p-10 text-center text-slate-500">{tr("Maaliyadda ayaa la soo rarayaa…", "Loading finance…")}</div>}>
                <AdminFinance language={language} />
              </Suspense>
            )}

            {/* PROPERTY MANAGEMENT */}
            {activeTab === "properties" && (
              <div className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm">
                <div className="flex flex-col justify-between gap-3 border-b border-slate-200 bg-slate-50/60 p-5 sm:flex-row sm:items-center">
                  <div className="relative max-w-md flex-1">
                    <Search className="absolute left-3.5 top-3 h-4 w-4 text-slate-400" />
                    <input
                      type="text"
                      placeholder={tr(
                        "Raadi hanti, xaafad, ama magaca dilaalka...",
                        "Search property, district, or agent name...",
                      )}
                      className="min-h-11 w-full rounded-xl border border-slate-300 bg-white py-2 pl-10 pr-4 text-sm outline-none transition focus:border-emerald-600 focus:ring-2 focus:ring-emerald-100"
                      value={searchTerm}
                      onChange={(event) => { setSearchTerm(event.target.value); changeCollectionPage("properties", 1); }}
                    />
                  </div>

                  <select
                    aria-label={tr("Xaaladda hantida", "Property status")}
                    className="min-h-11 rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm outline-none transition focus:border-emerald-600 focus:ring-2 focus:ring-emerald-100"
                    value={statusFilter}
                    onChange={(event) => { setStatusFilter(event.target.value); changeCollectionPage("properties", 1); }}
                  >
                    <option value="all">
                      {tr("Dhammaan Xaaladaha", "All Statuses")}
                    </option>
                    <option value="pending">
                      {tr("Sugaya Ansixin", "Pending Approval")}
                    </option>
                    <option value="approved">
                      {tr("La Ansixiyay", "Approved")}
                    </option>
                    <option value="rejected">
                      {tr("La Diiday", "Rejected")}
                    </option>
                  </select>

                </div>

                <div className="overflow-x-auto">
                  <table className="w-full min-w-[980px] border-collapse text-left text-sm">
                    <thead className="border-b bg-slate-50 text-[11px] font-bold uppercase tracking-wider text-slate-500">
                      <tr>
                        <th className="p-4">{tr("Hantida", "Property")}</th>
                        <th className="p-4">{tr("Dilaalka", "Agent")}</th>
                        <th className="p-4">{tr("Qiimaha", "Price")}</th>
                        <th className="p-4">{tr("Xaaladda", "Status")}</th>
                        <th className="p-4 text-right">
                          {tr("Go'aannada", "Actions")}
                        </th>
                      </tr>
                    </thead>

                    <tbody className="divide-y divide-slate-100 text-sm">
                      {filteredProperties.map((property) => {
                        const propertyMedia = getPropertyMedia(property);
                        const isProcessing = isProcessingItem(
                          "properties",
                          property._id,
                        );

                        return (
                          <tr
                            key={property._id}
                            className="align-top transition hover:bg-slate-50/80"
                          >
                            <td className="p-4">
                              <div className="flex min-w-56 items-center gap-3">
                                <img
                                  src={
                                    property.images?.[0] ||
                                    "https://placehold.co/60x60?text=No+Image"
                                  }
                                  alt={property.title || tr("Hanti", "Property")}
                                  loading="lazy"
                                  onError={(event) => {
                                    event.currentTarget.onerror = null;
                                    event.currentTarget.src =
                                      "https://placehold.co/60x60?text=No+Image";
                                  }}
                                  className="h-12 w-12 rounded-lg object-cover"
                                />

                                <div>
                                  <p className="font-bold text-slate-900">
                                    {property.title || "Untitled property"}
                                  </p>
                                  <p className="text-xs text-slate-500">
                                    {property.location?.district || "—"} •{" "}
                                    {property.propertyCategory || "—"}
                                  </p>
                                  <section className="mt-3 rounded-lg border border-slate-200 p-2" aria-label={tr("Kaydka Warbaahinta", "Media Gallery")}>
                                    <h3 className="mb-2 text-[11px] font-bold uppercase tracking-wide text-slate-600">{tr("Kaydka Warbaahinta", "Media Gallery")}</h3>
                                    {propertyMedia.isEmpty ? <p className="text-[11px] text-slate-400">{tr("Sawirro ama fiidiyow ma jiraan.", "No images or video uploaded.")}</p> : <>
                                      {propertyMedia.images.length > 0 && <div className="grid grid-cols-4 gap-1.5">
                                        {propertyMedia.images.map((image, index) => <button type="button" key={`${image}-${index}`} onClick={() => setMediaPreview({ type: "image", url: image, name: `${property.title || tr("Hanti", "Property")} ${index + 1}` })} aria-label={tr(`Fiiri sawirka ${index + 1}`, `Preview image ${index + 1}`)} className="h-12 overflow-hidden rounded border border-slate-200 focus-visible:outline-2 focus-visible:outline-emerald-600">
                                          <img src={image} alt="" loading="lazy" className="h-full w-full object-cover" />
                                        </button>)}
                                      </div>}
                                      {propertyMedia.video && <div className="mt-2 flex items-center justify-between gap-2 text-[11px]">
                                        <span className="min-w-0 truncate text-slate-600">{propertyMedia.video.filename}</span>
                                        <button type="button" onClick={() => previewPropertyVideo(property)} className="shrink-0 font-semibold text-emerald-700 underline">{tr("Daawo", "Play")}</button>
                                      </div>}
                                    </>}
                                  </section>
                                  <div className="mt-2 space-y-1">
                                    {(property.documents || []).length === 0 ? <p className="text-[11px] text-slate-400">{tr("Dukumenti ma jiraan", "No documents")}</p> : (property.documents || []).map((document) => <div key={document.documentId} className="flex items-center gap-2 text-[11px]">
                                      <span className="max-w-32 truncate text-slate-600" title={document.filename}>{document.filename} · {document.mimeType === "application/pdf" ? "PDF" : document.mimeType.split("/")[1]?.toUpperCase()} · {(document.size / (1024 * 1024)).toFixed(1)} MB</span>
                                      <button type="button" onClick={() => previewDocument(property, document)} className="font-semibold text-emerald-700 underline">{tr("Fiiri", "View")}</button>
                                    </div>)}
                                  </div>
                                </div>
                              </div>
                            </td>

                            <td className="p-4">
                              <p className="font-medium text-slate-800">
                                {property.agent?.name || "Unknown agent"}
                              </p>
                              <p className="text-xs text-slate-500">
                                {property.agent?.phone || "—"}
                              </p>
                            </td>

                            <td className="whitespace-nowrap p-4 font-bold text-emerald-700">
                              ${(Number(property.price) || 0).toLocaleString()}
                            </td>

                            <td className="p-4">
                              <span
                                className={`inline-flex rounded-full border px-2.5 py-1 text-xs font-bold ${
                                  property.status === "approved"
                                    ? "border-emerald-200 bg-emerald-50 text-emerald-800"
                                    : property.status === "rejected"
                                      ? "border-rose-200 bg-rose-50 text-rose-800"
                                      : "border-amber-200 bg-amber-50 text-amber-800"
                                }`}
                              >
                                {property.status === "approved"
                                  ? tr("La Ansixiyay", "Approved")
                                  : property.status === "rejected"
                                    ? tr("La Diiday", "Rejected")
                                    : property.status === "pending"
                                      ? tr("Sugaya Ansixin", "Pending")
                                      : tr("Lama yaqaan", "Unknown")}
                              </span>

                              {property.status === "rejected" &&
                                property.rejectionReason && (
                                  <p className="mt-2 max-w-48 text-xs text-red-600">
                                    {property.rejectionReason}
                                  </p>
                                )}

                            </td>

                            <td className="whitespace-nowrap p-4 text-right">
                              <div className="flex justify-end gap-1.5">
                                <button
                                  type="button"
                                  disabled={
                                    isProcessing ||
                                    property.status === "approved"
                                  }
                                  onClick={() =>
                                    updateStatus(property._id, "approved")
                                  }
                                  title={tr("Ansixi", "Approve")}
                                  aria-label={tr(
                                    `Ansixi ${property.title || "hantida"}`,
                                    `Approve ${property.title || "property"}`,
                                  )}
                                  className="rounded-lg bg-emerald-50 p-2 text-emerald-700 transition hover:bg-emerald-600 hover:text-white disabled:cursor-not-allowed disabled:opacity-40"
                                >
                                  {isProcessing ? (
                                    <RefreshCw className="h-4 w-4 animate-spin" />
                                  ) : (
                                    <CheckCircle2 className="h-4 w-4" />
                                  )}
                                </button>

                                <button
                                  type="button"
                                  disabled={
                                    isProcessing ||
                                    property.status === "rejected"
                                  }
                                  onClick={(event) =>
                                    updateStatus(
                                      property._id,
                                      "rejected",
                                      event.currentTarget,
                                    )
                                  }
                                  title={tr("Diid", "Reject")}
                                  aria-label={tr(
                                    `Diid ${property.title || "hantida"}`,
                                    `Reject ${property.title || "property"}`,
                                  )}
                                  className="rounded-lg bg-amber-50 p-2 text-amber-700 transition hover:bg-amber-600 hover:text-white disabled:cursor-not-allowed disabled:opacity-40"
                                >
                                  <XCircle className="h-4 w-4" />
                                </button>

                                <button
                                  type="button"
                                  disabled={isProcessing}
                                  onClick={() => deleteProperty(property._id)}
                                  title={tr("Tirtir", "Delete")}
                                  aria-label={tr(
                                    `Tirtir ${property.title || "hantida"}`,
                                    `Delete ${property.title || "property"}`,
                                  )}
                                  className="rounded-lg bg-red-50 p-2 text-red-700 transition hover:bg-red-600 hover:text-white disabled:cursor-not-allowed disabled:opacity-40"
                                >
                                  <Trash2 className="h-4 w-4" />
                                </button>
                              </div>
                            </td>
                          </tr>
                        );
                      })}

                      {filteredProperties.length === 0 && (
                        <tr>
                          <td
                            colSpan={5}
                            className="p-10 text-center text-slate-500"
                          >
                            {tr(
                              "Wax hanti ah lagama helin raadintaada.",
                              "No properties found matching your search.",
                            )}
                          </td>
                        </tr>
                      )}
                    </tbody>
                  </table>
                </div>
                {renderPagination("properties")}
              </div>
            )}

            {/* INQUIRY MANAGEMENT */}
            {activeTab === "inquiries" && (
              <div className="space-y-5">
                <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
                  <div className="rounded-2xl border border-amber-200 bg-white p-5 shadow-sm">
                    <p className="text-sm text-amber-700">
                      {tr("Codsiyada Sugaya", "Pending Inquiries")}
                    </p>
                    <p className="mt-2 text-3xl font-extrabold tabular-nums tracking-tight text-amber-700">
                      {stats.pendingInquiries}
                    </p>
                  </div>

                  <div className="rounded-2xl border border-sky-200 bg-white p-5 shadow-sm">
                    <p className="text-sm text-sky-700">
                      {tr("Codsiyada lala Xiriiray", "Contacted Inquiries")}
                    </p>
                    <p className="mt-2 text-3xl font-extrabold tabular-nums tracking-tight text-sky-700">
                      {stats.contactedInquiries}
                    </p>
                  </div>

                  <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
                    <p className="text-sm text-slate-600">
                      {tr("Codsiyada Xiran", "Closed Inquiries")}
                    </p>
                    <p className="mt-2 text-3xl font-extrabold tabular-nums tracking-tight text-slate-700">
                      {stats.closedInquiries}
                    </p>
                  </div>
                </div>

                <div className="flex flex-col items-stretch justify-between gap-4 rounded-2xl border border-slate-200 bg-white p-5 shadow-sm sm:flex-row sm:items-center">
                  <div>
                    <h2 className="font-bold text-slate-900">
                      {tr("Dhammaan Codsiyada", "All Inquiries")} (
                      {inquiries.length})
                    </h2>
                    <p className="mt-1 text-sm text-slate-500">
                      {tr(
                        "Maamul codsiyada ay macaamiishu u direen dilaallada.",
                        "Manage inquiries submitted by customers to agents.",
                      )}
                    </p>
                  </div>

                  <select
                    aria-label={tr("Filter codsiyada", "Filter inquiries")}
                    value={inquiryFilter}
                    onChange={(event) => { setInquiryFilter(event.target.value); changeCollectionPage("inquiries", 1); }}
                    className="min-h-11 rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm outline-none transition focus:border-emerald-600 focus:ring-2 focus:ring-emerald-100"
                  >
                    <option value="all">
                      {tr("Dhammaan xaaladaha", "All Statuses")}
                    </option>
                    <option value="pending">{tr("Sugaya", "Pending")}</option>
                    <option value="contacted">
                      {tr("Lala Xiriiray", "Contacted")}
                    </option>
                    <option value="closed">{tr("La Xiray", "Closed")}</option>
                  </select>
                </div>

                {inquiryError && (
                  <div
                    role="alert"
                    className="rounded-xl border border-red-200 bg-red-50 p-4 text-sm text-red-700"
                  >
                    {renderMessage(inquiryError)}
                  </div>
                )}

                {inquirySuccess && (
                  <div
                    role="status"
                    className="rounded-xl border border-emerald-200 bg-emerald-50 p-4 text-sm text-emerald-700"
                  >
                    {renderMessage(inquirySuccess)}
                  </div>
                )}

                {filteredInquiries.length === 0 ? (
                  <div className="rounded-2xl border border-slate-200 bg-white p-10 text-center text-slate-500">
                    {tr(
                      "Wax codsi ah lagama helin xaaladdan.",
                      "No inquiries found for this status.",
                    )}
                  </div>
                ) : (
                  filteredInquiries.map((inquiry) => {
                    const isProcessing = isProcessingItem(
                      "inquiries",
                      inquiry._id,
                    );

                    return (
                      <article
                        key={inquiry._id}
                        className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm"
                      >
                        <div className="flex flex-col justify-between gap-4 lg:flex-row">
                          <div className="min-w-0 flex-1">
                            <div className="flex flex-wrap items-center gap-2">
                              <h3 className="font-bold text-slate-900">
                                {inquiry.user?.name ||
                                  tr("Macmiil", "Customer")}
                              </h3>

                              <span className="text-sm text-slate-500">
                                {inquiry.user?.email || ""}
                              </span>

                              <span
                                  className={`inline-flex rounded-full border px-2.5 py-1 text-xs font-bold ${
                                  inquiry.status === "pending"
                                      ? "border-amber-200 bg-amber-50 text-amber-800"
                                    : inquiry.status === "contacted"
                                        ? "border-sky-200 bg-sky-50 text-sky-800"
                                        : "border-slate-200 bg-slate-50 text-slate-700"
                                }`}
                              >
                                {inquiry.status === "pending"
                                  ? tr("Sugaya", "Pending")
                                  : inquiry.status === "contacted"
                                    ? tr("Lala Xiriiray", "Contacted")
                                    : inquiry.status === "closed"
                                      ? tr("La Xiray", "Closed")
                                      : tr("Lama yaqaan", "Unknown")}
                              </span>
                            </div>

                            <div className="mt-2 grid grid-cols-1 gap-1 text-sm text-slate-600 sm:grid-cols-2">
                              <p>
                                {tr("Telefoonka Macmiilka:", "Customer Phone:")}{" "}
                                <strong className="text-slate-900">
                                  {inquiry.phone || inquiry.user?.phone || "—"}
                                </strong>
                              </p>

                              <p>
                                {tr("Dilaal:", "Agent:")}{" "}
                                <strong className="text-slate-900">
                                  {inquiry.agent?.name || "—"}
                                </strong>
                              </p>

                              <p className="sm:col-span-2">
                                {tr("Hanti:", "Property:")}{" "}
                                <strong className="text-slate-900">
                                  {inquiry.property?.title ||
                                    tr(
                                      "Hantida lama heli karo",
                                      "Property unavailable",
                                    )}
                                </strong>
                              </p>
                            </div>

                            <div className="mt-3 rounded-xl border border-slate-200 bg-slate-50/80 p-4 text-sm leading-6 text-slate-700">
                              {inquiry.message}
                            </div>

                            <p className="mt-2 text-xs text-slate-400">
                              {formatDate(inquiry.createdAt)}
                            </p>
                          </div>

                          <div className="flex flex-wrap items-center gap-2 lg:flex-col lg:items-end">
                            {inquiry.status === "pending" && (
                              <button
                                type="button"
                                disabled={isProcessing}
                                onClick={() =>
                                  updateInquiryStatus(inquiry._id, "contacted")
                                }
                                className="rounded-xl bg-emerald-700 px-4 py-2.5 text-sm font-bold text-white transition hover:bg-emerald-800 disabled:cursor-not-allowed disabled:opacity-50"
                              >
                                {isProcessing
                                  ? tr("Waa la fulinayaa...", "Processing...")
                                  : tr(
                                      "Calaamadee in lala xiriiray",
                                      "Mark Contacted",
                                    )}
                              </button>
                            )}

                            {inquiry.status === "contacted" && (
                              <button
                                type="button"
                                disabled={isProcessing}
                                onClick={() =>
                                  updateInquiryStatus(inquiry._id, "closed")
                                }
                                className="rounded-xl bg-slate-700 px-4 py-2.5 text-sm font-bold text-white transition hover:bg-slate-800 disabled:cursor-not-allowed disabled:opacity-50"
                              >
                                {isProcessing
                                  ? tr("Waa la fulinayaa...", "Processing...")
                                  : tr("Xir Codsiga", "Close Inquiry")}
                              </button>
                            )}

                            {inquiry.status === "closed" && (
                              <span className="text-xs font-semibold text-slate-500">
                                {tr("Codsiga waa la xiray", "Inquiry closed")}
                              </span>
                            )}
                          </div>
                        </div>
                      </article>
                    );
                  })
                )}
                {renderPagination("inquiries")}
              </div>
            )}

            {/* AGENT APPLICATIONS */}
            {activeTab === "agent-applications" && (
              <div className="space-y-5">
                <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
                  <div className="rounded-2xl border border-amber-200 bg-white p-5 shadow-sm">
                    <p className="text-sm text-amber-700">
                      {tr("Codsiyada Sugaya", "Pending Applications")}
                    </p>
                    <p className="mt-2 text-3xl font-extrabold tabular-nums tracking-tight text-amber-700">
                      {pendingAgents.length}
                    </p>
                  </div>

                  <div className="rounded-2xl border border-emerald-200 bg-white p-5 shadow-sm">
                    <p className="text-sm text-emerald-700">
                      {tr("Dilaallada La Ansixiyey", "Approved Agents")}
                    </p>
                    <p className="mt-2 text-3xl font-extrabold tabular-nums tracking-tight text-emerald-700">
                      {
                        users.filter(
                          (item) =>
                            item.role === "agent" &&
                            item.agentApprovalStatus === "approved",
                        ).length
                      }
                    </p>
                  </div>

                  <div className="rounded-2xl border border-rose-200 bg-white p-5 shadow-sm">
                    <p className="text-sm text-rose-700">
                      {tr("Codsiyada La Diiday", "Rejected Applications")}
                    </p>
                    <p className="mt-2 text-3xl font-extrabold tabular-nums tracking-tight text-rose-700">
                      {
                        users.filter(
                          (item) =>
                            item.role === "agent" &&
                            item.agentApprovalStatus === "rejected",
                        ).length
                      }
                    </p>
                  </div>
                </div>

                <div className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm">
                  <div className="border-b border-slate-200 bg-slate-50/60 p-5">
                    <div className="flex flex-wrap items-center justify-between gap-3">
                      <div>
                        <h3 className="font-bold text-slate-800">
                          {tr(
                            "Codsiyada Dilaallada Cusub",
                            "New Agent Applications",
                          )}
                        </h3>
                        <p className="mt-1 text-sm text-slate-500">
                          {tr(
                            "Hubi xogta codsadaha ka hor intaadan ansixin ama diidin.",
                            "Review applicant details before approving or rejecting.",
                          )}
                        </p>
                      </div>

                      <button
                        type="button"
                        disabled={refreshing}
                        onClick={refreshAdminData}
                        className="inline-flex items-center gap-2 rounded-xl border border-slate-300 px-3 py-2 text-sm font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-50"
                      >
                        <RefreshCw
                          className={`h-4 w-4 ${
                            refreshing ? "animate-spin" : ""
                          }`}
                        />
                        {tr("Cusboonaysii", "Refresh")}
                      </button>
                    </div>
                  </div>

                  {pendingAgents.length === 0 ? (
                    <div className="px-6 py-14 text-center">
                      <div className="mx-auto mb-3 flex h-12 w-12 items-center justify-center rounded-full bg-emerald-50 text-emerald-600">
                        <CheckCircle2 className="h-6 w-6" />
                      </div>
                      <h4 className="font-bold text-slate-800">
                        {tr(
                          "Ma jiraan codsiyo sugaya",
                          "No pending applications",
                        )}
                      </h4>
                      <p className="mt-1 text-sm text-slate-500">
                        {tr(
                          "Dhammaan codsiyada dilaallada waa la eegay.",
                          "All agent applications have been reviewed.",
                        )}
                      </p>
                    </div>
                  ) : (
                    <div className="divide-y divide-slate-100">
                      {pendingAgents.map((agent) => {
                        const isProcessing = isProcessingItem(
                          "agents",
                          agent._id,
                        );

                        return (
                          <article key={agent._id} className="p-5">
                            <div className="flex flex-col gap-4 md:flex-row md:items-center md:justify-between">
                              <div className="min-w-0">
                                <div className="flex flex-wrap items-center gap-2">
                                  <h4 className="font-bold text-slate-900">
                                    {agent.name ||
                                      tr("Magac lama hayo", "Name unavailable")}
                                  </h4>
                                  <span className="inline-flex rounded-full border border-amber-200 bg-amber-50 px-2.5 py-1 text-xs font-bold text-amber-800">
                                    {tr("Sugaya", "Pending")}
                                  </span>
                                </div>

                                <div className="mt-2 grid gap-1 text-sm text-slate-600 sm:grid-cols-2">
                                  <p>
                                    {tr("Email:", "Email:")}{" "}
                                    {agent.email || "—"}
                                  </p>
                                  <p>
                                    {tr("Telefoon:", "Phone:")}{" "}
                                    {agent.phone || "—"}
                                  </p>
                                  <p>
                                    {tr("La diiwaangeliyey:", "Registered:")}{" "}
                                    {formatDate(agent.createdAt)}
                                  </p>
                                  <p>
                                    {tr("Nooca akoonka:", "Account type:")}{" "}
                                    {tr("Dilaal", "Agent")}
                                  </p>
                                </div>
                              </div>

                              <div className="flex shrink-0 flex-wrap gap-2">
                                <button
                                  type="button"
                                  disabled={isProcessing}
                                  onClick={() =>
                                    updateAgentApproval(agent, "approved")
                                  }
                                  className="inline-flex items-center gap-2 rounded-xl bg-emerald-600 px-4 py-2.5 text-sm font-bold text-white transition hover:bg-emerald-700 disabled:cursor-not-allowed disabled:opacity-50"
                                >
                                  {isProcessing ? (
                                    <RefreshCw className="h-4 w-4 animate-spin" />
                                  ) : (
                                    <CheckCircle2 className="h-4 w-4" />
                                  )}
                                  {tr("Ansixi", "Approve")}
                                </button>

                                <button
                                  type="button"
                                  disabled={isProcessing}
                                  onClick={() =>
                                    updateAgentApproval(agent, "rejected")
                                  }
                                  className="inline-flex items-center gap-2 rounded-xl bg-rose-50 px-4 py-2.5 text-sm font-bold text-rose-700 transition hover:bg-rose-100 disabled:cursor-not-allowed disabled:opacity-50"
                                >
                                  <XCircle className="h-4 w-4" />
                                  {tr("Diid", "Reject")}
                                </button>
                              </div>
                            </div>
                          </article>
                        );
                      })}
                    </div>
                  )}
                  {renderPagination("users")}
                </div>
              </div>
            )}

            {/* USER MANAGEMENT */}
            {activeTab === "users" && (
              <div className="space-y-5">
                <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
                  <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
                    <p className="text-xs font-bold uppercase tracking-wider text-slate-500">
                      {tr("Dhammaan Isticmaalayaasha", "Total Users")}
                    </p>
                    <p className="mt-2 text-3xl font-extrabold tabular-nums tracking-tight text-slate-900">
                      {users.length}
                    </p>
                  </div>

                  <div className="rounded-2xl border border-emerald-200 bg-white p-5 shadow-sm">
                    <p className="text-xs font-bold uppercase tracking-wider text-emerald-700">
                      {tr("Akoonnada Firfircoon", "Active Accounts")}
                    </p>
                    <p className="mt-2 text-3xl font-extrabold tabular-nums tracking-tight text-emerald-700">
                      {stats.activeUsers}
                    </p>
                  </div>

                  <div className="rounded-2xl border border-rose-200 bg-white p-5 shadow-sm">
                    <p className="text-xs font-bold uppercase tracking-wider text-rose-700">
                      {tr("Akoonnada Aan Firfircoonayn", "Inactive Accounts")}
                    </p>
                    <p className="mt-2 text-3xl font-extrabold tabular-nums tracking-tight text-rose-700">
                      {stats.inactiveUsers}
                    </p>
                  </div>
                </div>

                <div className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm">
                  <div className="space-y-4 border-b border-slate-200 bg-slate-50/60 p-5">
                    <div>
                      <h3 className="font-bold text-slate-800">
                        {tr("Maamulka Isticmaalayaasha", "User Management")}
                      </h3>
                      <p className="mt-1 text-sm text-slate-500">
                        {tr(
                          "Maamul akoonnada iyo xaaladda isticmaalayaasha.",
                          "Manage user accounts and their status.",
                        )}
                      </p>
                    </div>

                    <div className="grid grid-cols-1 gap-3 md:grid-cols-3">
                      <div className="relative">
                        <Search className="absolute left-3.5 top-3 h-4 w-4 text-slate-400" />
                        <input
                          type="text"
                          placeholder={tr(
                            "Raadi magac, email ama telefoon...",
                            "Search name, email, or phone...",
                          )}
                          value={userSearch}
                          onChange={(event) => { setUserSearch(event.target.value); changeCollectionPage("users", 1); }}
                          className="min-h-11 w-full rounded-xl border border-slate-300 bg-white py-2.5 pl-10 pr-4 text-sm outline-none transition focus:border-emerald-600 focus:ring-2 focus:ring-emerald-100"
                        />
                      </div>

                      <select
                        aria-label={tr("Doorka", "Role")}
                        value={userRoleFilter}
                        onChange={(event) => { setUserRoleFilter(event.target.value); changeCollectionPage("users", 1); }}
                        className="min-h-11 rounded-xl border border-slate-300 bg-white px-3 py-2.5 text-sm outline-none transition focus:border-emerald-600 focus:ring-2 focus:ring-emerald-100"
                      >
                        <option value="all">
                          {tr("Dhammaan Doorarka", "All Roles")}
                        </option>
                        <option value="admin">{tr("Maamule", "Admin")}</option>
                        <option value="agent">{tr("Dilaal", "Agent")}</option>
                        <option value="user">{tr("Isticmaale", "User")}</option>
                      </select>

                      <select
                        aria-label={tr("Xaaladda account-ka", "Account status")}
                        value={userStatusFilter}
                        onChange={(event) => { setUserStatusFilter(event.target.value); changeCollectionPage("users", 1); }}
                        className="min-h-11 rounded-xl border border-slate-300 bg-white px-3 py-2.5 text-sm outline-none transition focus:border-emerald-600 focus:ring-2 focus:ring-emerald-100"
                      >
                        <option value="all">
                          {tr("Dhammaan Akoonnada", "All Accounts")}
                        </option>
                        <option value="active">
                          {tr("Firfircoon", "Active")}
                        </option>
                        <option value="inactive">
                          {tr("Aan Firfircoonayn", "Inactive")}
                        </option>
                      </select>
                    </div>
                  </div>

                  <div className="border-b border-slate-200 bg-slate-50 px-5 py-3">
                    <p className="text-xs font-medium text-slate-500">
                      {tr("Waxaa la helay", "Found")} {filteredUsers.length}{" "}
                      {tr("isticmaale.", "users.")}
                    </p>
                  </div>

                  <div className="overflow-x-auto">
                    <table className="w-full min-w-[850px] border-collapse text-left text-sm">
                      <thead className="border-b bg-slate-50 text-[11px] font-bold uppercase tracking-wider text-slate-500">
                        <tr>
                          <th className="p-4">{tr("Magaca", "Name")}</th>
                          <th className="p-4">{tr("Iimayl", "Email")}</th>
                          <th className="p-4">{tr("Telefoonka", "Phone")}</th>
                          <th className="p-4">{tr("Doorka", "Role")}</th>
                          <th className="p-4">
                            {tr("Xaaladda Akoonka", "Account Status")}
                          </th>
                          <th className="p-4">{tr("Taariikhda", "Date")}</th>
                          <th className="p-4 text-right">
                            {tr("Ficillada", "Actions")}
                          </th>
                        </tr>
                      </thead>

                      <tbody className="divide-y divide-slate-100">
                        {filteredUsers.map((item) => {
                          const isCurrentUser = item._id === currentUser?._id;
                          const isActive = item.isActive !== false;
                          const isProcessing = isProcessingItem(
                            "users",
                            item._id,
                          );

                          return (
                            <tr key={item._id} className="transition hover:bg-slate-50/80">
                              <td className="p-4">
                                <p className="font-bold text-slate-900">
                                  {item.name || tr("Lama yaqaan", "Unknown")}
                                </p>
                                {isCurrentUser && (
                                  <span className="text-xs font-medium text-emerald-700">
                                    {tr("Akoonkaaga", "Your account")}
                                  </span>
                                )}
                              </td>

                              <td className="p-4 text-slate-600">
                                {item.email || "—"}
                              </td>

                              <td className="whitespace-nowrap p-4 text-slate-600">
                                {item.phone || "—"}
                              </td>

                              <td className="p-4">
                                <span
                                  className={`inline-flex rounded-full border px-2.5 py-1 text-xs font-bold uppercase ${
                                    item.role === "admin"
                                      ? "border-amber-200 bg-amber-50 text-amber-800"
                                      : item.role === "agent"
                                        ? "border-emerald-200 bg-emerald-50 text-emerald-800"
                                        : "border-slate-200 bg-slate-50 text-slate-700"
                                  }`}
                                >
                                  {item.role === "admin"
                                    ? "Admin"
                                    : item.role === "agent"
                                      ? tr("Dilaal", "Agent")
                                      : item.role === "user"
                                        ? tr("Isticmaale", "User")
                                        : tr("Lama yaqaan", "Unknown")}
                                </span>
                              </td>

                              <td className="p-4">
                                <span
                                  className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-xs font-bold ${
                                    isActive
                                      ? "border border-emerald-200 bg-emerald-50 text-emerald-800"
                                      : "border border-rose-200 bg-rose-50 text-rose-800"
                                  }`}
                                >
                                  <span
                                    className={`h-1.5 w-1.5 rounded-full ${
                                      isActive ? "bg-emerald-600" : "bg-red-600"
                                    }`}
                                  />
                                  {isActive
                                    ? tr("Firfircoon", "Active")
                                    : tr("Aan Firfircoonayn", "Inactive")}
                                </span>
                              </td>

                              <td className="whitespace-nowrap p-4 text-slate-500">
                                {formatDate(item.createdAt)}
                              </td>

                              <td className="p-4 text-right">
                                <button
                                  type="button"
                                  disabled={isProcessing || isCurrentUser}
                                  onClick={() => toggleUserStatus(item)}
                                  title={
                                    isCurrentUser
                                      ? tr(
                                          "Ma beddeli kartid xaaladda akoonkaaga",
                                          "You cannot change your own account status",
                                        )
                                      : isActive
                                        ? tr(
                                            "Demi Akoonka",
                                            "Deactivate account",
                                          )
                                        : tr(
                                            "Dhaqaaji Akoonka",
                                            "Activate account",
                                          )
                                  }
                                  className={`inline-flex items-center justify-center gap-2 rounded-lg px-3 py-2 text-xs font-bold transition disabled:cursor-not-allowed disabled:opacity-40 ${
                                    isActive
                                      ? "bg-red-50 text-red-700 hover:bg-red-600 hover:text-white"
                                      : "bg-emerald-50 text-emerald-700 hover:bg-emerald-600 hover:text-white"
                                  }`}
                                >
                                  {isProcessing ? (
                                    <RefreshCw className="h-4 w-4 animate-spin" />
                                  ) : isActive ? (
                                    <UserX className="h-4 w-4" />
                                  ) : (
                                    <UserCheck className="h-4 w-4" />
                                  )}

                                  {isProcessing
                                    ? tr("Waa la fulinayaa...", "Processing...")
                                    : isActive
                                      ? tr("Demi Akoonka", "Deactivate")
                                      : tr("Dhaqaaji Akoonka", "Activate")}
                                </button>
                              </td>
                            </tr>
                          );
                        })}

                        {filteredUsers.length === 0 && (
                          <tr>
                            <td
                              colSpan={7}
                              className="p-10 text-center text-slate-500"
                            >
                              {tr(
                                "Wax isticmaale ah lagama helin raadintaada.",
                                "No users found matching your search.",
                              )}
                            </td>
                          </tr>
                        )}
                      </tbody>
                    </table>
                  </div>
                  {renderPagination("users")}
                </div>
              </div>
            )}
          </>
        )}
      </div>

      {/* GENERIC CONFIRMATION MODAL */}
      {confirmDialog && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-4 backdrop-blur-sm"
          onMouseDown={(event) => {
            if (event.target === event.currentTarget) setConfirmDialog(null);
          }}
        >
          <div
            role="alertdialog"
            aria-modal="true"
            aria-labelledby="confirm-dialog-title"
            aria-describedby="confirm-dialog-message"
            className="w-full max-w-md rounded-2xl bg-white p-6 shadow-2xl"
          >
            <h2 id="confirm-dialog-title" className="text-lg font-bold text-slate-900">
              {isEnglish ? confirmDialog.enTitle : confirmDialog.soTitle}
            </h2>
            <p id="confirm-dialog-message" className="mt-2 text-sm leading-6 text-slate-600">
              {isEnglish ? confirmDialog.enMessage : confirmDialog.soMessage}
            </p>
            <div className="mt-6 flex justify-end gap-3">
              <button
                type="button"
                onClick={() => setConfirmDialog(null)}
                className="rounded-xl border border-slate-300 px-4 py-2.5 text-sm font-semibold text-slate-700 transition hover:bg-slate-50"
              >
                {tr("Ka noqo", "Cancel")}
              </button>
              <button
                type="button"
                onClick={async () => {
                  const action = confirmDialog.onConfirm;
                  setConfirmDialog(null);
                  await action();
                }}
                className="rounded-xl bg-slate-900 px-5 py-2.5 text-sm font-bold text-white transition hover:bg-slate-800"
              >
                {tr("Xaqiiji", "Confirm")}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* PROPERTY REJECTION MODAL */}
      {rejectionModal && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-4 backdrop-blur-sm"
          onMouseDown={(event) => {
            if (
              event.target === event.currentTarget &&
              processing.properties.length === 0
            ) {
              closeRejectionModal();
            }
          }}
        >
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby="rejection-modal-title"
            aria-describedby="rejection-modal-description"
            className="w-full max-w-lg rounded-2xl bg-white p-6 shadow-2xl"
          >
            <div className="mb-5 flex items-start justify-between">
              <div>
                <div className="mb-3 flex h-11 w-11 items-center justify-center rounded-xl bg-red-100 text-red-600">
                  <AlertCircle className="h-6 w-6" />
                </div>

                <h2
                  id="rejection-modal-title"
                  className="text-xl font-bold text-slate-900"
                >
                  {tr("Diidmada Hantida", "Reject Property")}
                </h2>

                <p
                  id="rejection-modal-description"
                  className="mt-1 text-sm text-slate-500"
                >
                  {tr(
                    "Sharax sababta hantidan aan loo ansixin karin.",
                    "Explain why this property cannot be approved.",
                  )}
                </p>
              </div>

              <button
                type="button"
                disabled={processing.properties.length > 0}
                onClick={closeRejectionModal}
                className="rounded-lg p-2 text-slate-400 transition hover:bg-slate-100 hover:text-slate-700 disabled:opacity-40"
                aria-label={tr("Xir daaqadda", "Close modal")}
              >
                <XCircle className="h-5 w-5" />
              </button>
            </div>

            <form onSubmit={submitRejection}>
              <label
                htmlFor="rejection-reason"
                className="mb-2 block text-sm font-semibold text-slate-700"
              >
                {tr("Sababta diidmada", "Rejection reason")}
              </label>

              <textarea
                ref={rejectionInputRef}
                id="rejection-reason"
                value={rejectionReason}
                onChange={(event) => {
                  setRejectionReason(event.target.value);
                  setRejectionError("");
                }}
                rows={5}
                maxLength={1000}
                placeholder={tr(
                  "Tusaale: Sawirrada hantidu ma cadda, fadlan soo geli sawirro tayo leh...",
                  "Example: The property images are unclear. Please upload high-quality images...",
                )}
                disabled={processing.properties.length > 0}
                aria-invalid={Boolean(rejectionError)}
                aria-describedby={
                  rejectionError ? "rejection-error" : undefined
                }
                className="w-full resize-none rounded-xl border border-slate-300 p-4 text-sm outline-none transition placeholder:text-slate-400 focus:border-red-500 focus:ring-2 focus:ring-red-100 disabled:bg-slate-50"
              />

              <div className="mt-2 flex items-center justify-between">
                <span
                  className={`text-xs ${
                    rejectionReason.trim().length < 5
                      ? "text-red-500"
                      : "text-emerald-600"
                  }`}
                >
                  {rejectionReason.trim().length < 5
                    ? tr(
                        "Ugu yaraan 5 xaraf ayaa loo baahan yahay.",
                        "At least 5 characters are required.",
                      )
                    : tr("Sababtu waa diyaar.", "Reason is ready.")}
                </span>

                <span className="text-xs text-slate-500">
                  {rejectionReason.length}/1000
                </span>
              </div>

              {rejectionError && (
                <p
                  id="rejection-error"
                  role="alert"
                  className="mt-3 rounded-lg bg-red-50 p-3 text-sm text-red-700"
                >
                  {renderMessage(rejectionError)}
                </p>
              )}

              <div className="mt-6 flex justify-end gap-3">
                <button
                  type="button"
                  disabled={processing.properties.length > 0}
                  onClick={closeRejectionModal}
                  className="rounded-xl border border-slate-300 px-4 py-2.5 text-sm font-semibold text-slate-700 transition hover:bg-slate-50 disabled:opacity-50"
                >
                  {tr("Ka noqo", "Cancel")}
                </button>

                <button
                  type="submit"
                  disabled={
                    processing.properties.length > 0 ||
                    rejectionReason.trim().length < 5 ||
                    rejectionReason.trim().length > 1000
                  }
                  className="inline-flex items-center gap-2 rounded-xl bg-red-600 px-5 py-2.5 text-sm font-bold text-white transition hover:bg-red-700 disabled:cursor-not-allowed disabled:opacity-50"
                >
                  {processing.properties.length > 0 && (
                    <RefreshCw className="h-4 w-4 animate-spin" />
                  )}

                  {processing.properties.length > 0
                    ? tr("Waa la dirayaa...", "Submitting...")
                    : tr("Xaqiiji Diidmada", "Confirm Rejection")}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
      {documentPreview && <div className="fixed inset-0 z-[60] flex items-center justify-center bg-slate-950/70 p-4" role="dialog" aria-modal="true" aria-label={tr("Dukumentiga hantida", "Property document")}>
        <div className="flex max-h-[92vh] w-full max-w-5xl flex-col overflow-hidden rounded-2xl bg-white shadow-2xl">
          <div className="flex items-center justify-between gap-3 border-b border-slate-200 p-4">
            <h2 className="truncate font-bold text-slate-900">{documentPreview.filename}</h2>
            <div className="flex items-center gap-3">
              {documentPreview.url && <a href={documentPreview.url} download={documentPreview.filename} className="text-sm font-semibold text-emerald-700">{tr("Soo dejiso", "Download")}</a>}
              <button type="button" onClick={() => setDocumentPreview(null)} aria-label={tr("Xir", "Close")} className="rounded-lg p-2 text-slate-600 hover:bg-slate-100">×</button>
            </div>
          </div>
          <div className="min-h-80 flex-1 bg-slate-100">
            {documentPreview.loading ? <p className="p-8 text-center text-slate-600">{tr("Dukumentiga waa la soo gelinayaa...", "Loading document...")}</p> : documentPreview.mimeType?.startsWith("image/") ? <img src={documentPreview.url} alt={documentPreview.filename} className="mx-auto max-h-[78vh] max-w-full object-contain" /> : <iframe title={documentPreview.filename} src={documentPreview.url} className="h-[78vh] w-full" />}
          </div>
        </div>
      </div>}
      {mediaPreview && <div className="fixed inset-0 z-[60] flex items-center justify-center bg-slate-950/80 p-4" role="dialog" aria-modal="true" aria-label={tr("Kaydka Warbaahinta", "Property media preview")}>
        <div className="w-full max-w-5xl overflow-hidden rounded-2xl bg-white shadow-2xl">
          <div className="flex items-center justify-between gap-3 border-b border-slate-200 p-4">
            <h2 className="truncate font-bold text-slate-900">{mediaPreview.name}</h2>
            <button type="button" onClick={() => setMediaPreview(null)} aria-label={tr("Xir", "Close")} className="rounded-lg p-2 text-slate-600 hover:bg-slate-100">×</button>
          </div>
          {mediaPreview.type === "image" ? <img src={mediaPreview.url} alt={mediaPreview.name} className="mx-auto max-h-[78vh] max-w-full object-contain" /> : <video src={mediaPreview.url} controls autoPlay playsInline className="max-h-[78vh] w-full bg-black" onError={() => showMessage("error", "Fiidiyowga lama ciyaari karin.", "The video could not be played.")} />}
        </div>
      </div>}
    </DashboardLayout>
  );
}
