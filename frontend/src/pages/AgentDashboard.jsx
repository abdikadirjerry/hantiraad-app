import { useState, useEffect, useMemo, useCallback, useRef } from "react";
import API from "../api/axios";
import {
  createAgentProperty,
  deleteAgentProperty,
  fetchAgentPropertyVideo,
  updateAgentProperty,
  updateAgentPropertyAvailability,
} from "../api/agentProperties.js";
import { fetchAgentDashboardData } from "../api/agentDashboard.js";
import DashboardLayout from "../components/DashboardLayout";
import { PropertyMap } from "../components/PropertyMap.jsx";
import { isValidCoordinates } from "../utils/propertyCoordinates.js";
import {
  clearCategoryDependentErrors,
  formatPropertyFieldError,
  mapPropertyFieldErrors,
  validatePropertyFields,
} from "../utils/propertyValidation.js";
import AccountContextSelector from "../components/AccountContextSelector.jsx";
import {
  shouldLoadAgentAccountContexts,
  useAgentAccountContext,
} from "../hooks/useAgentAccountContext.js";
import {
  runRevisionGuardedMutation,
} from "../utils/accountContextRevision.js";
import { useLanguage } from "../context/useLanguage";
import { useAuth } from "../context/useAuth.js";
import { getApiErrorKey, getApiErrorMessage } from "../utils/localizedError";
import {
  getAgentDashboardMetricCards,
  getCurrentAgentDashboardMetrics,
  parseAgentDashboardData,
} from "../utils/agentDashboardData";
import { formatUsdAmount } from "../utils/formatUsdAmount.js";
import { MAX_PROPERTY_IMAGES } from "../utils/propertyMediaLimits.js";
import { getAgentAvailabilityControl } from "../utils/propertyAvailability";
import {
  MAX_PROPERTY_VIDEO_SIZE,
  validatePropertyVideo,
} from "../utils/propertyVideo";
import {
  MAX_PROPERTY_DOCUMENTS,
  validatePropertyDocumentSelection,
} from "../utils/propertyDocuments";
import {
  PlusCircle,
  Building2,
  BarChart3,
  MessageSquare,
  Trash2,
  Upload,
  AlertCircle,
  CheckCircle2,
  Pencil,
  X,
  ImagePlus,
  MapPin,
  Home,
  DollarSign,
  CircleDollarSign,
  BadgeDollarSign,
  KeyRound,
  RefreshCw,
  CalendarDays,
  Send,
  Check,
  AlertTriangle,
  FileImage,
  Loader2,
} from "lucide-react";

const INITIAL_FORM = {
  title: "",
  description: "",
  price: "",
  listingType: "rent",
  propertyCategory: "house",
  district: "",
  landmark: "",
  coordinates: null,
  bedrooms: "",
  bathrooms: "",
  areaSize: "",
};

const MAX_IMAGE_SIZE = 5 * 1024 * 1024;
const ALLOWED_IMAGE_TYPES = ["image/jpeg", "image/png", "image/webp"];

const DEFAULT_PROPERTY_IMAGE =
  "https://images.unsplash.com/photo-1564013799919-ab600027ffc6?auto=format&fit=crop&w=400&q=80";

const STATUS_STYLES = {
  pending: "border-amber-200 bg-amber-50 text-amber-700",
  approved: "border-emerald-200 bg-emerald-50 text-emerald-700",
  rejected: "border-red-200 bg-red-50 text-red-700",
  contacted: "border-sky-200 bg-sky-50 text-sky-700",
  closed: "border-slate-200 bg-slate-100 text-slate-600",
};

function StatusBadge({ status, label }) {
  return (
    <span
      className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-1.5 text-[11px] font-bold ${STATUS_STYLES[status] || STATUS_STYLES.pending}`}
    >
      <span
        className={`h-1.5 w-1.5 rounded-full ${
          status === "approved"
            ? "bg-emerald-500"
            : status === "rejected"
              ? "bg-red-500"
              : status === "contacted"
                ? "bg-sky-500"
                : status === "closed"
                  ? "bg-slate-500"
                  : "bg-amber-500"
        }`}
      />
      {label}
    </span>
  );
}

const METRIC_VISUALS = {
  totalProperties: { icon: Building2, accent: "bg-sky-600", surface: "bg-sky-50", foreground: "text-sky-800" },
  totalPropertiesPrice: { icon: CircleDollarSign, accent: "bg-violet-600", surface: "bg-violet-50", foreground: "text-violet-800" },
  totalSaleProperties: { icon: Home, accent: "bg-emerald-600", surface: "bg-emerald-50", foreground: "text-emerald-800" },
  totalSalePrice: { icon: BadgeDollarSign, accent: "bg-indigo-600", surface: "bg-indigo-50", foreground: "text-indigo-800" },
  totalRentProperties: { icon: KeyRound, accent: "bg-amber-600", surface: "bg-amber-50", foreground: "text-amber-900" },
  totalMonthlyRentPrice: { icon: CalendarDays, accent: "bg-rose-600", surface: "bg-rose-50", foreground: "text-rose-800" },
};

function SummaryCard({ icon: Icon, label, value, description, visual }) {
  return (
    <div className="relative overflow-hidden rounded-2xl border border-slate-200 bg-white p-4 shadow-sm transition hover:-translate-y-0.5 hover:shadow-md sm:p-5">
      <span aria-hidden="true" className={`absolute inset-x-0 top-0 h-1 ${visual.accent}`} />
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <p className="text-xs font-bold uppercase tracking-wide text-slate-500">{label}</p>
          <p className="mt-2 break-words text-2xl font-extrabold tabular-nums tracking-tight text-brand-navy">
            {value}
          </p>
          {description && (
            <p className="mt-1 text-xs text-slate-400">{description}</p>
          )}
        </div>
        <div className={`shrink-0 rounded-xl p-3 ${visual.surface} ${visual.foreground}`}>
          <Icon className="h-5 w-5" />
        </div>
      </div>
    </div>
  );
}

function Field({ label, error, required, children }) {
  return (
    <div className="min-w-0">
      <label className="mb-2 block text-sm font-semibold text-brand-navy">
        {label}
        {required && <span className="ml-1 text-red-500">*</span>}
      </label>
      {children}
      {error && (
        <p role="alert" className="mt-1.5 text-xs leading-5 text-red-600">
          {error}
        </p>
      )}
    </div>
  );
}

const inputClass =
  "w-full rounded-xl border border-slate-200 bg-white px-3.5 py-3 text-sm text-brand-navy outline-none transition placeholder:text-slate-400 hover:border-slate-300 focus:border-brand-gold focus:ring-2 focus:ring-brand-gold/20 disabled:cursor-not-allowed disabled:bg-slate-100";

export default function AgentDashboard() {
  const { language, t } = useLanguage();
  const { user } = useAuth();
  const dashboardRole = user?.role;
  const isGlobalAdmin = dashboardRole === "admin";
  const accountContext = useAgentAccountContext({
    enabled: shouldLoadAgentAccountContexts(dashboardRole),
  });
  const selectedAccount = accountContext.selectedAccount;
  const maxImages = MAX_PROPERTY_IMAGES;
  const videoEnabled = true;
  const { selectAccount } = accountContext;
  const accountContextRef = useRef(accountContext);
  useEffect(() => {
    accountContextRef.current = accountContext;
  }, [accountContext]);
  const isEnglish = language === "en";

  const tr = useCallback(
    (somali, english) => (isEnglish ? english : somali),
    [isEnglish],
  );

  const trRef = useRef(tr);
  useEffect(() => {
    trRef.current = tr;
  }, [tr]);

  const toMessageState = useCallback(
    (error, so, en) => ({ key: getApiErrorKey(error), error, so, en }),
    [],
  );

  const renderMessage = (message) => {
    if (!message) return "";
    if (typeof message === "string") return message;
    if (message.error) {
      return getApiErrorMessage(message.error, t, isEnglish ? message.en : message.so);
    }
    if (message.key) return t(message.key);
    return isEnglish ? message.en : message.so;
  };

  const [activeTab, setActiveTab] = useState("add");
  const [myProperties, setMyProperties] = useState([]);
  const [inquiries, setInquiries] = useState([]);
  const [dashboardMetrics, setDashboardMetrics] = useState(null);
  const [dataLoading, setDataLoading] = useState(true);

  const [form, setForm] = useState(INITIAL_FORM);
  const [editingPropertyId, setEditingPropertyId] = useState(null);
  const [existingImages, setExistingImages] = useState([]);
  const [newImages, setNewImages] = useState([]);
  const [existingDocuments, setExistingDocuments] = useState([]);
  const [newDocuments, setNewDocuments] = useState([]);
  const [removedDocumentIds, setRemovedDocumentIds] = useState([]);
  const [existingVideo, setExistingVideo] = useState(null);
  const [newVideo, setNewVideo] = useState(null);
  const [removeExistingVideo, setRemoveExistingVideo] = useState(false);
  const [savedVideoUrl, setSavedVideoUrl] = useState("");
  const [videoLoading, setVideoLoading] = useState(false);

  const [uploading, setUploading] = useState(false);
  const [errors, setErrors] = useState({});
  const [pageError, setPageError] = useState("");

  const [processingInquiryIds, setProcessingInquiryIds] = useState(
    () => new Set(),
  );

  const [inquiryActionError, setInquiryActionError] = useState("");
  const [inquiryActionSuccess, setInquiryActionSuccess] = useState("");

  const [processingAvailabilityIds, setProcessingAvailabilityIds] = useState(
    () => new Set(),
  );

  const [processingDeleteIds, setProcessingDeleteIds] = useState(
    () => new Set(),
  );

  const [availabilityMessage, setAvailabilityMessage] = useState({
    type: "",
    so: "",
    en: "",
  });

  const [notification, setNotification] = useState(null);
  const [deleteTarget, setDeleteTarget] = useState(null);

  const submitLockRef = useRef(false);
  const deleteLocksRef = useRef(new Set());
  const inquiryLocksRef = useRef(new Set());
  const availabilityLocksRef = useRef(new Set());
  const isMountedRef = useRef(false);
  const notificationTimerRef = useRef(null);

  const isEditing = Boolean(editingPropertyId);

  const newImagePreviews = useMemo(
    () =>
      newImages.map((file) => ({
        file,
        url: URL.createObjectURL(file),
      })),
    [newImages],
  );
  const newVideoPreview = useMemo(
    () => (newVideo ? URL.createObjectURL(newVideo) : ""),
    [newVideo],
  );

  useEffect(() => {
    return () => {
      newImagePreviews.forEach((preview) => {
        URL.revokeObjectURL(preview.url);
      });
    };
  }, [newImagePreviews]);

  useEffect(() => () => {
    if (newVideoPreview) URL.revokeObjectURL(newVideoPreview);
  }, [newVideoPreview]);

  useEffect(() => {
    return () => {
      if (notificationTimerRef.current) {
        clearTimeout(notificationTimerRef.current);
      }
    };
  }, []);

  const scheduleNotificationClear = useCallback(() => {
    if (notificationTimerRef.current) {
      clearTimeout(notificationTimerRef.current);
    }

    notificationTimerRef.current = setTimeout(() => {
      setNotification(null);
    }, 5000);
  }, []);

  const showNotification = useCallback(
    (type, so, en) => {
      setNotification({ type, so, en });
      scheduleNotificationClear();
    },
    [scheduleNotificationClear],
  );

  const showErrorNotification = useCallback(
    (type, error, so, en) => {
      setNotification({ type, key: getApiErrorKey(error), error, so, en });
      scheduleNotificationClear();
    },
    [scheduleNotificationClear],
  );

  // LOAD DASHBOARD DATA

  const loadData = useCallback(async (
    accountId = accountContextRef.current.selectedAccountId,
    revision = accountContextRef.current.revision,
  ) => {
    if (!accountId && !isGlobalAdmin) {
      setDataLoading(false);
      return;
    }
    try {
      const { properties, inquiries: inquiryData, metrics: metricResponse } =
        await fetchAgentDashboardData({ role: dashboardRole, accountId });
      const currentContext = accountContextRef.current;
      const isCurrentContext =
        currentContext.revision === revision &&
        (isGlobalAdmin
          ? currentContext.selectedAccountId === null
          : currentContext.selectedAccountId === accountId);

      if (
        !isMountedRef.current ||
        !isCurrentContext
      ) return;

      const dashboardData = parseAgentDashboardData(properties, inquiryData, metricResponse);

      if (!dashboardData) {
        throw new Error(
          trRef.current(
            "Xogta dashboard-ka ma laha qaab sax ah.",
            "Dashboard data has an invalid format.",
          ),
        );
      }

      setMyProperties(dashboardData.properties);
      setInquiries(dashboardData.inquiries);
      setDashboardMetrics({ accountId, revision, metrics: dashboardData.metrics });
      setPageError("");
    } catch (error) {
      console.error("Failed to load agent dashboard:", error);

      const currentContext = accountContextRef.current;
      const isCurrentContext =
        currentContext.revision === revision &&
        (isGlobalAdmin
          ? currentContext.selectedAccountId === null
          : currentContext.selectedAccountId === accountId);
      if (
        isMountedRef.current &&
        isCurrentContext
      ) {
        setPageError(
          toMessageState(
            error,
            "Xogta dashboard-ka lama soo heli karin.",
            "Dashboard data could not be loaded.",
          ),
        );
      }
    } finally {
      const currentContext = accountContextRef.current;
      const isCurrentContext =
        currentContext.revision === revision &&
        (isGlobalAdmin
          ? currentContext.selectedAccountId === null
          : currentContext.selectedAccountId === accountId);
      if (
        isMountedRef.current &&
        isCurrentContext
      ) {
        setDataLoading(false);
      }
    }
  }, [toMessageState, dashboardRole, isGlobalAdmin]);

  useEffect(() => {
    isMountedRef.current = true;
    return () => {
      isMountedRef.current = false;
    };
  }, []);

  // FORM RESET

  const resetForm = useCallback(() => {
    setForm(INITIAL_FORM);
    setEditingPropertyId(null);
    setExistingImages([]);
    setNewImages([]);
    setExistingDocuments([]);
    setNewDocuments([]);
    setRemovedDocumentIds([]);
    setExistingVideo(null);
    setNewVideo(null);
    setRemoveExistingVideo(false);
    setSavedVideoUrl("");
    setVideoLoading(false);
    setErrors({});
  }, []);

  useEffect(() => {
    if (accountContext.loading) return;

    if (!accountContext.selectedAccount && !isGlobalAdmin) {
      Promise.resolve().then(() => {
        if (isMountedRef.current) setDataLoading(false);
      });
      return;
    }

    Promise.resolve().then(() => {
      loadData(accountContext.selectedAccount?._id || null, accountContext.revision);
    });
  }, [
    accountContext.loading,
    accountContext.selectedAccount,
    accountContext.revision,
    loadData,
    isGlobalAdmin,
  ]);

  const handleAccountSelect = useCallback((accountId) => {
    if (accountId === accountContextRef.current.selectedAccountId) return;
    const nextAccount = accountContextRef.current.accounts.find(
      (account) => account._id === accountId,
    );
    if (!nextAccount || nextAccount.status !== "active") {
      selectAccount(accountId);
      return;
    }
    accountContextRef.current = {
      ...accountContextRef.current,
      selectedAccountId: accountId,
      revision: accountContextRef.current.revision + 1,
      scopedData: {},
    };
    setMyProperties([]);
    setInquiries([]);
    setDashboardMetrics(null);
    setPageError("");
    setAvailabilityMessage({ type: "", so: "", en: "" });
    setProcessingAvailabilityIds(new Set());
    setProcessingDeleteIds(new Set());
    setUploading(false);
    submitLockRef.current = null;
    availabilityLocksRef.current.clear();
    deleteLocksRef.current.clear();
    setDataLoading(true);
    resetForm();
    selectAccount(accountId);
  }, [selectAccount, resetForm]);

  // FORM VALIDATION

  const validateForm = () => {
    const newErrors = Object.fromEntries(
      Object.entries(validatePropertyFields(form)).map(([field, code]) => [
        field,
        formatPropertyFieldError(code, tr),
      ]),
    );

    const totalImages = existingImages.length + newImages.length;

    if (totalImages < 1) {
      newErrors.images = tr(
        "Ugu yaraan hal sawir ayaa loo baahan yahay.",
        "At least one image is required.",
      );
    }

    if (totalImages > maxImages) {
      newErrors.images = tr(
        `Qorshaha akoonkan wuxuu oggol yahay ugu badnaan ${maxImages} sawir.`,
        `A property can have up to ${maxImages} images.`,
      );
    }

    setErrors(newErrors);

    return Object.keys(newErrors).length === 0;
  };

  // FORM FIELD UPDATES

  const updateField = (field, value) => {
    setForm((current) => ({
      ...current,
      [field]: value,
    }));

    setErrors((current) => ({
      ...current,
      [field]: null,
    }));
  };

  const handleCategoryChange = (category) => {
    setForm((current) => ({
      ...current,
      propertyCategory: category,
      listingType: category === "land" ? "sale" : current.listingType,
      bedrooms: category === "land" ? "" : current.bedrooms,
      bathrooms: category === "land" ? "" : current.bathrooms,
    }));

    setErrors((current) => clearCategoryDependentErrors(current));
  };

  // IMAGE VALIDATION

  const handleImageChange = (event) => {
    const selectedFiles = Array.from(event.target.files || []);
    event.target.value = "";

    if (selectedFiles.length === 0) return;

    const remainingSlots =
      maxImages - existingImages.length - newImages.length;

    if (remainingSlots <= 0) {
      setErrors((current) => ({
        ...current,
        images: tr(
          `Waxaad gaartay xadka ${maxImages} sawir ee qorshahaaga hadda.`,
          `A property can have up to ${maxImages} images.`,
        ),
      }));
      return;
    }

    const acceptedFiles = [];
    const invalidTypes = [];
    const oversizedFiles = [];

    selectedFiles.forEach((file) => {
      if (!ALLOWED_IMAGE_TYPES.includes(file.type)) {
        invalidTypes.push(file);
        return;
      }

      if (file.size > MAX_IMAGE_SIZE) {
        oversizedFiles.push(file);
        return;
      }

      acceptedFiles.push(file);
    });

    const filesToAdd = acceptedFiles.slice(0, remainingSlots);
    const exceededLimit = acceptedFiles.length > remainingSlots;

    if (filesToAdd.length > 0) {
      setNewImages((current) => [...current, ...filesToAdd]);
    }

    const messages = [];

    if (invalidTypes.length > 0) {
      messages.push(
        tr(
          `${invalidTypes.length} sawir ayaa la diiday. Isticmaal JPG, PNG ama WebP.`,
          `${invalidTypes.length} image(s) rejected. Use JPG, PNG, or WebP.`,
        ),
      );
    }

    if (oversizedFiles.length > 0) {
      messages.push(
        tr(
          `${oversizedFiles.length} sawir ayaa ka weyn 5MB.`,
          `${oversizedFiles.length} image(s) exceed the 5MB limit.`,
        ),
      );
    }

    if (exceededLimit) {
      messages.push(
        tr(
          `Qaar ka mid ah sawirrada lama darin sababtoo ah xadka guud waa ${maxImages}.`,
          `Some images were not added because the total limit is ${maxImages}.`,
        ),
      );
    }

    setErrors((current) => ({
      ...current,
      images: messages.length > 0 ? messages.join(" ") : null,
    }));
  };

  const removeNewImage = (index) => {
    setNewImages((current) =>
      current.filter((_, currentIndex) => currentIndex !== index),
    );

    setErrors((current) => ({ ...current, images: null }));
  };

  const removeExistingImage = (publicId) => {
    setExistingImages((current) =>
      current.filter((image) => image.publicId !== publicId),
    );

    setErrors((current) => ({ ...current, images: null }));
  };

  const handleDocumentChange = (event) => {
    const selectedFiles = Array.from(event.target.files || []);
    event.target.value = "";
    if (!selectedFiles.length) return;
    const result = validatePropertyDocumentSelection(
      selectedFiles,
      existingDocuments.length + newDocuments.length,
    );
    if (result.files.length) setNewDocuments((current) => [...current, ...result.files]);
    const messages = [];
    if (result.invalidTypes.length) messages.push(tr("Dukumentiyada waa inay noqdaan PDF, JPG ama PNG.", "Documents must be PDF, JPG or PNG files."));
    if (result.oversized.length) messages.push(tr("Dukumenti kasta waa inuu ka yar yahay 10MB.", "Each document must be 10MB or smaller."));
    if (result.exceededLimit) messages.push(tr("Ugu badnaan 5 dukumenti ayaa la oggol yahay.", "A maximum of 5 documents is allowed."));
    setErrors((current) => ({ ...current, documents: messages.length ? messages.join(" ") : null }));
  };

  const removeNewDocument = (index) => {
    setNewDocuments((current) => current.filter((_, currentIndex) => currentIndex !== index));
  };

  const removeExistingDocument = (document) => {
    setExistingDocuments((current) => current.filter((item) => item.documentId !== document.documentId));
    setRemovedDocumentIds((current) => [...current, document.documentId]);
  };

  const handleVideoChange = (event) => {
    const selectedFile = event.target.files?.[0];
    event.target.value = "";
    if (!selectedFile) return;
    const validation = validatePropertyVideo(selectedFile);
    if (!validation.valid) {
      setErrors((current) => ({
        ...current,
        video: validation.error === "size"
          ? tr("Fiidiyowgu kama badnaan karo 50MB.", "Video must be 50MB or smaller.")
          : tr("Isticmaal fiidiyow MP4 ama QuickTime oo sax ah.", "Choose a valid MP4 or QuickTime video."),
      }));
      return;
    }
    setNewVideo(selectedFile);
    setRemoveExistingVideo(false);
    setErrors((current) => ({ ...current, video: null }));
  };

  const removeNewVideo = () => setNewVideo(null);

  // EDIT PROPERTY

  const startEditing = async (property) => {
    const accountId = accountContextRef.current.selectedAccountId;
    const revision = accountContextRef.current.revision;
    const images = Array.isArray(property.images) ? property.images : [];
    const publicIds = Array.isArray(property.imagePublicIds)
      ? property.imagePublicIds
      : [];

    const mappedImages = images.map((url, index) => ({
      url,
      publicId: publicIds[index] || null,
      legacy: !publicIds[index],
    }));

    setExistingImages(mappedImages);
    setNewImages([]);
    setExistingDocuments(Array.isArray(property.documents) ? property.documents : []);
    setNewDocuments([]);
    setRemovedDocumentIds([]);
    setExistingVideo(property.video || null);
    setNewVideo(null);
    setRemoveExistingVideo(false);
    setSavedVideoUrl("");

    const isLand = property.propertyCategory === "land";

    setForm({
      title: property.title || "",
      description: property.description || "",
      price: String(property.price ?? ""),
      listingType: property.listingType || "rent",
      propertyCategory: property.propertyCategory || "house",
      district: property.location?.district || "",
      landmark: property.location?.landmark || "",
      coordinates: isValidCoordinates(property.location?.coordinates)
        ? property.location.coordinates
        : null,
      bedrooms: isLand ? "" : String(property.specifications?.bedrooms ?? ""),
      bathrooms: isLand
        ? ""
        : String(property.specifications?.bathrooms ?? ""),
      areaSize: property.specifications?.areaSize || "",
    });

    setEditingPropertyId(property._id);
    setErrors({});
    setActiveTab("add");

    if (property.video?.videoId) {
      setVideoLoading(true);
      try {
        const { data } = await fetchAgentPropertyVideo(
          dashboardRole,
          accountId,
          property._id,
        );
        if (
          isMountedRef.current &&
          accountContextRef.current.selectedAccountId === accountId &&
          accountContextRef.current.revision === revision
        ) setSavedVideoUrl(data.url || "");
      } catch (error) {
        if (
          accountContextRef.current.selectedAccountId === accountId &&
          accountContextRef.current.revision === revision
        ) showErrorNotification("error", error, "Fiidiyowga lama soo bandhigi karin.", "The current video could not be previewed.");
      } finally {
        if (
          isMountedRef.current &&
          accountContextRef.current.selectedAccountId === accountId &&
          accountContextRef.current.revision === revision
        ) setVideoLoading(false);
      }
    }

    window.scrollTo({ top: 0, behavior: "smooth" });
  };

  // CREATE / UPDATE PROPERTY

  const handleSubmit = async (event) => {
    event.preventDefault();

    if (submitLockRef.current || !validateForm()) return;

    const submissionToken = Symbol("property-submission");
    submitLockRef.current = submissionToken;
    setUploading(true);

    await runRevisionGuardedMutation({
      contextRef: accountContextRef,
      task: async ({ accountId }) => {
        const formData = new FormData();

        formData.append("title", form.title.trim());
        formData.append("description", form.description.trim());
        formData.append("price", form.price);
        formData.append("listingType", form.listingType);
        formData.append("propertyCategory", form.propertyCategory);

        formData.append(
          "location",
          JSON.stringify({
            district: form.district.trim(),
            landmark: form.landmark.trim(),
            ...(form.coordinates ? { coordinates: form.coordinates } : {}),
          }),
        );

        const isLand = form.propertyCategory === "land";
        formData.append(
          "specifications",
          JSON.stringify({
            bedrooms: isLand ? 0 : Number(form.bedrooms) || 0,
            bathrooms: isLand ? 0 : Number(form.bathrooms) || 0,
            areaSize: form.areaSize.trim(),
          }),
        );

        if (isEditing) {
          const retainedPublicIds = existingImages
            .filter((image) => image.publicId)
            .map((image) => image.publicId);
          formData.append("keepImagePublicIds", JSON.stringify(retainedPublicIds));
          if (removedDocumentIds.length) {
            formData.append("removeDocumentIds", JSON.stringify(removedDocumentIds));
          }
        }

        newImages.forEach((file) => formData.append("images", file));
        newDocuments.forEach((file) => formData.append("documents", file));
        if (newVideo) formData.append("video", newVideo);
        else if (isEditing && removeExistingVideo) formData.append("removeVideo", "true");

        if (isEditing) {
          return updateAgentProperty(
            dashboardRole,
            accountId,
            editingPropertyId,
            formData,
          );
        }
        return createAgentProperty(dashboardRole, accountId, formData);
      },
      onSuccess: (_response, snapshot) => {
        if (!isMountedRef.current) return;
        showNotification(
          "success",
          isEditing
            ? "Hantida waa la cusboonaysiiyay. Waxay sugaysaa ansixinta Admin-ka."
            : "Hantidaada si guul leh ayaa loo diray! Waxay sugaysaa ansixinta Admin-ka.",
          isEditing
            ? "Property updated successfully. It is waiting for admin approval."
            : "Your property was submitted successfully! It is waiting for admin approval.",
        );
        resetForm();
        void loadData(snapshot.accountId, snapshot.revision);
        setActiveTab("list");
      },
      onError: (error) => {
        if (!isMountedRef.current) return;
        console.error("Property submission failed:", error);
        const fieldErrors = error?.response?.data?.fieldErrors;
        const { mappedErrors, hasUnmappedError } = mapPropertyFieldErrors(
          fieldErrors,
          tr,
          form.propertyCategory,
        );
        if (Object.keys(mappedErrors).length > 0) {
          setErrors((current) => ({ ...current, ...mappedErrors }));
        }
        if (hasUnmappedError) {
          showErrorNotification(
            "error",
            error,
            "Khalad ayaa dhacay. Fadlan mar kale isku day.",
            "Something went wrong. Please try again.",
          );
        }
      },
      onFinally: ({ current }) => {
        if (submitLockRef.current === submissionToken) {
          submitLockRef.current = null;
        }
        if (current && isMountedRef.current) setUploading(false);
      },
    });
  };

  // DELETE PROPERTY

  const handleDelete = async (id) => {
    if (deleteLocksRef.current.has(id)) return;

    deleteLocksRef.current.add(id);
    setProcessingDeleteIds((current) => new Set(current).add(id));

    await runRevisionGuardedMutation({
      contextRef: accountContextRef,
      task: ({ accountId }) =>
        deleteAgentProperty(dashboardRole, accountId, id),
      onSuccess: (_response, snapshot) => {
        if (!isMountedRef.current) return;
        void loadData(snapshot.accountId, snapshot.revision);
        showNotification(
          "success",
          "Hantida si guul leh ayaa loo tirtiray.",
          "Property deleted successfully.",
        );
      },
      onError: (error) => {
        if (!isMountedRef.current) return;
        showErrorNotification(
          "error",
          error,
          "Hantida lama tirtiri karin.",
          "The property could not be deleted.",
        );
      },
      onFinally: ({ current }) => {
        deleteLocksRef.current.delete(id);

        if (current && isMountedRef.current) {
          setProcessingDeleteIds((current) => {
            const next = new Set(current);
            next.delete(id);
            return next;
          });
        }
      },
    });
  };

  // UPDATE PROPERTY AVAILABILITY

  const handleAvailabilityChange = async (property, availability) => {
    const id = property._id;
    if (!isGlobalAdmin && !accountContextRef.current.selectedAccountId) return;
    const availabilityControl = getAgentAvailabilityControl(property);

    if (
      availabilityControl.disabled ||
      !availabilityControl.values.includes(availability) ||
      property.availability === availability ||
      availabilityLocksRef.current.has(id)
    ) {
      return;
    }

    availabilityLocksRef.current.add(id);
    setProcessingAvailabilityIds((current) => new Set(current).add(id));

    setAvailabilityMessage({ type: "", so: "", en: "" });

    await runRevisionGuardedMutation({
      contextRef: accountContextRef,
      task: ({ accountId }) =>
        updateAgentPropertyAvailability(
          dashboardRole,
          accountId,
          id,
          availability,
        ),
      onSuccess: (response) => {
        const updatedAvailability =
          response.data.property?.availability || availability;

        setMyProperties((currentProperties) =>
          currentProperties.map((currentProperty) =>
            currentProperty._id === id
              ? { ...currentProperty, availability: updatedAvailability }
              : currentProperty,
          ),
        );

        const soLabel = {
          available: "La heli karo",
          rented: "La kireeyay",
          sold: "La iibiyay",
        };
        const enLabel = {
          available: "Available",
          rented: "Rented",
          sold: "Sold",
        };

        setAvailabilityMessage({
          type: "success",
          so: `Xaaladda "${property.title}" si guul leh ayaa loogu beddelay "${soLabel[availability] || availability}".`,
          en: `"${property.title}" availability was successfully changed to "${enLabel[availability] || availability}".`,
        });
      },
      onError: (error) => {
        setAvailabilityMessage({
          type: "error",
          ...toMessageState(
            error,
            "Xaaladda hantida lama beddeli karin. Fadlan mar kale isku day.",
            "Property availability could not be updated. Please try again.",
          ),
        });
      },
      onFinally: ({ current }) => {
        availabilityLocksRef.current.delete(id);
        if (current && isMountedRef.current) {
          setProcessingAvailabilityIds((currentIds) => {
            const next = new Set(currentIds);
            next.delete(id);
            return next;
          });
        }
      },
    });
  };

  // UPDATE INQUIRY STATUS

  const handleInquiryStatus = async (id, status) => {
    if (inquiryLocksRef.current.has(id)) return;

    inquiryLocksRef.current.add(id);
    setProcessingInquiryIds((current) => new Set(current).add(id));

    setInquiryActionError("");
    setInquiryActionSuccess("");

    try {
      await API.patch(`/inquiries/${id}/status`, { status });

      setInquiries((previousInquiries) =>
        previousInquiries.map((inquiry) =>
          inquiry._id === id ? { ...inquiry, status } : inquiry,
        ),
      );

      setInquiryActionSuccess(
        status === "contacted"
          ? {
              so: "Codsiga waxaa loo beddelay in lala xiriiray macmiilka.",
              en: "Inquiry status changed to contacted.",
            }
          : {
              so: "Codsiga si guul leh ayaa loo xiray.",
              en: "Inquiry closed successfully.",
            },
      );
    } catch (error) {
      setInquiryActionError(
        toMessageState(
          error,
          "Xaaladda codsiga lama beddeli karin.",
          "Inquiry status could not be updated.",
        ),
      );
    } finally {
      inquiryLocksRef.current.delete(id);

      if (isMountedRef.current) {
        setProcessingInquiryIds((current) => {
          const next = new Set(current);
          next.delete(id);
          return next;
        });
      }
    }
  };

  // DASHBOARD DATA

  const pendingInquiries = inquiries.filter(
    (inquiry) => inquiry.status === "pending",
  ).length;

  const contactedInquiries = inquiries.filter(
    (inquiry) => inquiry.status === "contacted",
  ).length;

  const closedInquiries = inquiries.filter(
    (inquiry) => inquiry.status === "closed",
  ).length;

  const currentDashboardMetrics = isGlobalAdmin
    ? null
    : getCurrentAgentDashboardMetrics(
        dashboardMetrics,
        selectedAccount?._id,
        accountContext.revision,
      );
  const dashboardMetricCards = getAgentDashboardMetricCards(currentDashboardMetrics, selectedAccount?.role);

  const menuItems = [
    {
      id: "add",
      label: isEditing
        ? tr("Wax ka beddel hantida", "Edit Property")
        : tr("Soo Geli Hanti Cusub", "Add New Property"),
      icon: PlusCircle,
    },
    {
      id: "list",
      label: tr("Hantidayda", "My Properties"),
      icon: Building2,
    },
    ...(dashboardRole === "agent"
      ? [{
          id: "statistics",
          label: t("agentDashboardMetrics.title"),
          icon: BarChart3,
        }]
      : []),
    {
      id: "inquiries",
      label: tr("Codsiyada Macaamiisha", "Customer Inquiries"),
      icon: MessageSquare,
      badge: pendingInquiries,
    },
  ];

  const getStatusLabel = (status) => {
    const labels = {
      pending: tr("Sugaya", "Pending"),
      approved: tr("La ansixiyay", "Approved"),
      rejected: tr("La diiday", "Rejected"),
      contacted: tr("Lala xiriiray", "Contacted"),
      closed: tr("La xiray", "Closed"),
    };

    return labels[status] || status;
  };

  // const getAvailabilityLabel = (availability) => {
  //   const labels = {
  //     available: tr("La heli karo", "Available"),
  //     rented: tr("La kireeyay", "Rented"),
  //     sold: tr("La iibiyay", "Sold"),
  //   };

  //   return labels[availability] || availability;
  // };

  const changeTab = (tab) => {
    if (isEditing && tab !== "add") {
      resetForm();
    }

    setActiveTab(tab);
  };

  return (
    <DashboardLayout
      title={tr("Xarunta Dilaalka", "Agent Dashboard")}
      menuItems={menuItems}
      activeTab={activeTab}
      setActiveTab={changeTab}
    >
      <div className="space-y-6">
        {!isGlobalAdmin && (
          <div className="flex justify-end">
            <AccountContextSelector
              accounts={accountContext.accounts}
              selectedAccountId={accountContext.selectedAccountId}
              onSelect={handleAccountSelect}
              loading={accountContext.loading}
              error={accountContext.error}
              errorKey={accountContext.errorKey}
            />
          </div>
        )}

        {/* NOTIFICATION */}
        {notification && (
          <div
            role={notification.type === "error" ? "alert" : "status"}
            className={`flex items-start gap-3 rounded-2xl border p-4 shadow-sm ${
              notification.type === "success"
                ? "border-emerald-200 bg-emerald-50 text-emerald-800"
                : "border-red-200 bg-red-50 text-red-800"
            }`}
          >
            {notification.type === "success" ? (
              <CheckCircle2 className="mt-0.5 h-5 w-5 shrink-0" />
            ) : (
              <AlertCircle className="mt-0.5 h-5 w-5 shrink-0" />
            )}

            <p className="flex-1 text-sm font-medium leading-6">
              {renderMessage(notification)}
            </p>

            <button
              type="button"
              onClick={() => setNotification(null)}
              aria-label={tr("Xir", "Dismiss")}
              className="rounded-lg p-1 opacity-70 transition hover:bg-black/5 hover:opacity-100"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        )}

        {/* PAGE ERROR */}
        {pageError && (
          <div
            role="alert"
            className="flex items-start gap-3 rounded-2xl border border-red-200 bg-white p-4 text-sm text-red-700"
          >
            <AlertCircle className="mt-0.5 h-5 w-5 shrink-0" />
            <div className="flex-1">
              <p className="font-semibold">
                {tr(
                  "Xogta dashboard-ka lama heli karin",
                  "Dashboard data unavailable",
                )}
              </p>
              <p className="mt-1 leading-6">{renderMessage(pageError)}</p>
            </div>
            <button
              type="button"
              onClick={() => {
                setDataLoading(true);
                loadData();
              }}
              className="inline-flex shrink-0 items-center gap-1.5 rounded-lg border border-red-200 px-3 py-2 text-xs font-bold hover:bg-red-50"
            >
              <RefreshCw className="h-3.5 w-3.5" />
              {tr("Mar kale", "Retry")}
            </button>
          </div>
        )}

        {/* AGENT STATISTICS */}
        {activeTab === "statistics" && dashboardRole === "agent" && currentDashboardMetrics ? (
          <section aria-labelledby="agent-statistics-title" className="space-y-4">
            <header className="flex flex-col gap-3 rounded-2xl border border-slate-200 bg-gradient-to-br from-white via-white to-brand-silver/50 p-5 shadow-sm sm:flex-row sm:items-center sm:justify-between sm:p-6">
              <div>
                <h2 id="agent-statistics-title" className="text-xl font-extrabold tracking-tight text-brand-navy sm:text-2xl">
                  {t("agentDashboardMetrics.title")}
                </h2>
                <p className="mt-1.5 max-w-2xl text-sm leading-6 text-slate-600">
                  {tr("Kaadhadhani waxay soo koobayaan waxqabadka hantidaada iyo macaamiisha.", "These cards summarize your property and customer activity.")}
                </p>
              </div>
              <button
                type="button"
                onClick={() => { setDataLoading(true); loadData(); }}
                disabled={dataLoading}
                className="inline-flex items-center gap-2 rounded-xl border border-slate-200 bg-white px-4 py-2.5 text-sm font-semibold text-brand-navy transition hover:border-brand-gold disabled:opacity-50"
              >
                <RefreshCw className={`h-4 w-4 ${dataLoading ? "animate-spin" : ""}`} />
                {tr("Cusboonaysii", "Refresh")}
              </button>
            </header>
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-3">
              {dashboardMetricCards.map((card) => (
                <SummaryCard
                  key={card.labelKey}
                  icon={METRIC_VISUALS[card.labelKey]?.icon || Building2}
                  visual={METRIC_VISUALS[card.labelKey] || METRIC_VISUALS.totalProperties}
                  label={t(`agentDashboardMetrics.${card.labelKey}`)}
                  value={card.amount ? formatUsdAmount(card.value, language) : card.value}
                />
              ))}
            </div>
          </section>
        ) : activeTab === "statistics" && dashboardRole === "agent" ? (
          <section role="status" className="rounded-2xl border border-amber-200 bg-white p-4 text-sm text-slate-600 shadow-sm">
            <div className="mb-3 flex items-center justify-between gap-3">
              <h2 className="font-bold text-brand-navy">{t("agentDashboardMetrics.title")}</h2>
              <button type="button" onClick={() => { setDataLoading(true); loadData(); }} disabled={dataLoading} className="inline-flex items-center gap-2 rounded-lg border px-3 py-2 text-xs font-bold disabled:opacity-50">
                <RefreshCw className={`h-3.5 w-3.5 ${dataLoading ? "animate-spin" : ""}`} />
                {tr("Mar kale", "Retry")}
              </button>
            </div>
            {accountContext.loading || dataLoading
              ? t("agentDashboardMetrics.loading")
              : t("agentDashboardMetrics.metricsUnavailable")}
          </section>
        ) : null}

        {/* TAB CONTENT */}
        {activeTab === "add" && (
          <section className="overflow-hidden rounded-3xl border border-slate-200 bg-white shadow-sm">
            <div className="border-b border-slate-200 bg-gradient-to-br from-white via-white to-brand-silver/50 p-5 sm:p-7">
              <div className="flex items-start justify-between gap-4">
                <div className="flex items-start gap-3">
                  <div className="rounded-xl border border-emerald-100 bg-emerald-50 p-3 text-emerald-700">
                    {isEditing ? (
                      <Pencil className="h-5 w-5" />
                    ) : (
                      <PlusCircle className="h-5 w-5" />
                    )}
                  </div>
                  <div>
                    <h2 className="text-lg font-bold text-brand-navy sm:text-xl">
                      {isEditing
                        ? tr(
                            "Wax ka beddel xogta hantida",
                            "Edit Property Details",
                          )
                        : tr(
                            "Diiwaangeli Guri ama Dhul Cusub",
                            "Register a New Property",
                          )}
                    </h2>
                    <p className="mt-1 text-sm leading-6 text-slate-500">
                      {isEditing
                        ? tr(
                            "Cusboonaysii xogta hantidaada iyo sawirradeeda.",
                            "Update your property details and images.",
                          )
                        : tr(
                            "Buuxi dhammaan xogta muhiimka ah si macmiilku u helo xog sax ah.",
                            "Complete all important details so customers receive accurate information.",
                          )}
                    </p>
                  </div>
                </div>

                {isEditing && (
                  <button
                    type="button"
                    onClick={() => {
                      resetForm();
                      setActiveTab("list");
                    }}
                    className="inline-flex shrink-0 items-center gap-1.5 rounded-xl border border-slate-200 px-3 py-2 text-xs font-bold text-slate-600 transition hover:bg-slate-50"
                  >
                    <X className="h-4 w-4" />
                    {tr("Jooji", "Cancel")}
                  </button>
                )}
              </div>
            </div>

            <form
              onSubmit={handleSubmit}
              noValidate
              className="space-y-7 p-5 sm:p-7"
            >
              {/* BASIC DETAILS */}
              <div>
                <div className="mb-4 flex items-center gap-2">
                  <div className="rounded-lg bg-brand-silver p-2 text-brand-navy">
                    <Home className="h-4 w-4" />
                  </div>
                  <h3 className="text-sm font-bold text-brand-navy">
                    {tr("Xogta Aasaasiga ah", "Basic Information")}
                  </h3>
                </div>

                <div className="grid grid-cols-1 gap-5 md:grid-cols-2">
                  <Field
                    label={tr("Cinwaanka Hantida", "Property Title")}
                    required
                    error={errors.title}
                  >
                    <input
                      type="text"
                      value={form.title}
                      onChange={(event) =>
                        updateField("title", event.target.value)
                      }
                      placeholder={tr(
                        "Tusaale: Guri Villa ah oo 4 qol leh",
                        "Example: Four-bedroom villa",
                      )}
                      maxLength={120}
                      className={inputClass}
                    />
                  </Field>

                  <Field
                    label={tr("Qiimaha (USD)", "Price (USD)")}
                    required
                    error={errors.price}
                  >
                    <div className="relative">
                      <DollarSign className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-brand-gold" />
                      <input
                        type="number"
                        min="1"
                        max="100000000000"
                        step="any"
                        value={form.price}
                        onChange={(event) =>
                          updateField("price", event.target.value)
                        }
                        placeholder="450"
                        className={`${inputClass} pl-9`}
                      />
                    </div>
                  </Field>

                  <Field
                    label={tr("Ujeedada", "Listing Purpose")}
                    error={errors.listingType}
                  >
                    <select
                      value={form.listingType}
                      onChange={(event) =>
                        updateField("listingType", event.target.value)
                      }
                      disabled={form.propertyCategory === "land"}
                      className={inputClass}
                    >
                      <option value="rent">{tr("Kiro", "Rent")}</option>
                      <option value="sale">{tr("Iib", "Sale")}</option>
                    </select>
                  </Field>

                  <Field label={tr("Nooca Hantida", "Property Category")} error={errors.propertyCategory}>
                    <select
                      value={form.propertyCategory}
                      onChange={(event) =>
                        handleCategoryChange(event.target.value)
                      }
                      className={inputClass}
                    >
                      <option value="house">{tr("Guri", "House")}</option>
                      <option value="land">{tr("Dhul", "Land")}</option>
                      <option value="apartment">
                        {tr("Apartment", "Apartment")}
                      </option>
                    </select>
                  </Field>
                </div>
                <div className="mt-5 space-y-3">
                  <p className="text-sm font-semibold text-brand-navy">{tr("Dooro goobta khariidadda (ikhtiyaari)", "Select location on map (optional)")}</p>
                  <PropertyMap
                    selectable
                    coordinates={form.coordinates}
                    onSelect={(coordinates) => {
                      setForm((current) => ({ ...current, coordinates }));
                      setErrors((current) => ({ ...current, coordinates: null }));
                    }}
                  />
                  <div className="flex flex-wrap items-center justify-between gap-3 text-sm text-slate-600">
                    {form.coordinates ? (
                      <p aria-live="polite">{tr("Latitude", "Latitude")}: {form.coordinates.latitude.toFixed(6)} · {tr("Longitude", "Longitude")}: {form.coordinates.longitude.toFixed(6)}</p>
                    ) : <p>{tr("Guji khariidadda si aad goob u doorato.", "Click the map to select a location.")}</p>}
                    <button type="button" onClick={() => { setForm((current) => ({ ...current, coordinates: null })); setErrors((current) => ({ ...current, coordinates: null })); }} disabled={!form.coordinates} className="rounded-lg border border-slate-200 px-3 py-2 text-xs font-semibold text-slate-600 disabled:cursor-not-allowed disabled:opacity-50">{tr("Nadiifi goobta", "Clear location")}</button>
                  </div>
                  {errors.coordinates && <p role="alert" className="text-xs text-red-600">{errors.coordinates}</p>}
                </div>
              </div>

              <div className="h-px bg-slate-100" />

              {/* LOCATION */}
              <div>
                <div className="mb-4 flex items-center gap-2">
                  <div className="rounded-lg bg-brand-silver p-2 text-brand-navy">
                    <MapPin className="h-4 w-4" />
                  </div>
                  <h3 className="text-sm font-bold text-brand-navy">
                    {tr("Goobta Hantida", "Property Location")}
                  </h3>
                </div>

                <div className="grid grid-cols-1 gap-5 md:grid-cols-2">
                  <Field
                    label={tr("Xaafadda", "District")}
                    required
                    error={errors.district}
                  >
                    <input
                      type="text"
                      maxLength={100}
                      value={form.district}
                      onChange={(event) =>
                        updateField("district", event.target.value)
                      }
                      placeholder={tr(
                        "Tusaale: Jigjiga Yar",
                        "Example: Jigjiga Yar",
                      )}
                      className={inputClass}
                    />
                  </Field>

                  <Field
                    label={tr("Meel caan ah oo u dhow", "Nearby Landmark")}
                    error={errors.landmark}
                  >
                    <input
                      type="text"
                      value={form.landmark}
                      onChange={(event) =>
                        updateField("landmark", event.target.value)
                      }
                      placeholder={tr(
                        "Tusaale: Agagaarka Masjidka...",
                        "Example: Near the mosque...",
                      )}
                      className={inputClass}
                    />
                  </Field>
                </div>
              </div>

              <div className="h-px bg-slate-100" />

              {/* SPECIFICATIONS */}
              <div>
                <div className="mb-4 flex items-center gap-2">
                  <div className="rounded-lg bg-brand-silver p-2 text-brand-navy">
                    <Building2 className="h-4 w-4" />
                  </div>
                  <h3 className="text-sm font-bold text-brand-navy">
                    {tr("Faahfaahinta Hantida", "Property Specifications")}
                  </h3>
                </div>

                {form.propertyCategory !== "land" ? (
                  <div className="grid grid-cols-1 gap-5 sm:grid-cols-2">
                    <Field
                      label={tr("Tirada Qolalka", "Bedrooms")}
                      required
                      error={errors.bedrooms}
                    >
                      <input
                        type="number"
                        min="0"
                        max="100"
                        step="1"
                        value={form.bedrooms}
                        onChange={(event) =>
                          updateField("bedrooms", event.target.value)
                        }
                        placeholder="4"
                        className={inputClass}
                      />
                    </Field>

                    <Field
                      label={tr("Tirada Suuliyada", "Bathrooms")}
                      required
                      error={errors.bathrooms}
                    >
                      <input
                        type="number"
                        min="0"
                        max="100"
                        step="1"
                        value={form.bathrooms}
                        onChange={(event) =>
                          updateField("bathrooms", event.target.value)
                        }
                        placeholder="2"
                        className={inputClass}
                      />
                    </Field>
                  </div>
                ) : (
                  <Field
                    label={tr("Cabbirka Dhulka", "Land Area")}
                    required
                    error={errors.areaSize}
                  >
                    <input
                      type="text"
                      maxLength={100}
                      value={form.areaSize}
                      onChange={(event) =>
                        updateField("areaSize", event.target.value)
                      }
                      placeholder={tr(
                        "Tusaale: 20m x 20m (1 Baloodh)",
                        "Example: 20m x 20m (one plot)",
                      )}
                      className={inputClass}
                    />
                  </Field>
                )}
              </div>

              <div className="h-px bg-slate-100" />

              {/* EXISTING IMAGES */}
              {isEditing && (
                <div>
                  <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <FileImage className="h-4 w-4 text-brand-gold" />
                      <h3 className="text-sm font-bold text-brand-navy">
                        {tr("Sawirrada Hadda Jira", "Existing Images")}
                      </h3>
                    </div>
                    <span className="text-xs text-slate-500">
                      {existingImages.length}{" "}
                      {tr("sawir ayaa la hayaa", "images retained")}
                    </span>
                  </div>

                  {existingImages.length === 0 ? (
                    <p className="rounded-xl border border-amber-200 bg-amber-50 p-4 text-sm leading-6 text-amber-800">
                      {tr(
                        "Sawirradii hore waa laga saaray. Waa inaad ku dartaa sawir cusub.",
                        "Previous images have been removed. You must add a new image.",
                      )}
                    </p>
                  ) : (
                    <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 md:grid-cols-5">
                      {existingImages.map((image, index) => (
                        <div
                          key={image.publicId || `${image.url}-${index}`}
                          className="group relative overflow-hidden rounded-xl border border-slate-200"
                        >
                          <img
                            src={image.url}
                            alt={`${tr("Sawirka hantida", "Property image")} ${index + 1}`}
                            className="h-28 w-full object-cover"
                          />
                          {image.legacy ? (
                            <span className="block bg-slate-50 px-2 py-1.5 text-center text-[10px] text-slate-500">
                              {tr("Sawir hore", "Legacy image")}
                            </span>
                          ) : (
                            <button
                              type="button"
                              onClick={() =>
                                removeExistingImage(image.publicId)
                              }
                              className="absolute right-2 top-2 rounded-lg bg-red-600 p-1.5 text-white shadow transition hover:bg-red-700"
                              title={tr(
                                "Ka saar sawirkan",
                                "Remove this image",
                              )}
                            >
                              <X className="h-3.5 w-3.5" />
                            </button>
                          )}
                        </div>
                      ))}
                    </div>
                  )}

                  <p className="mt-3 text-xs leading-5 text-slate-500">
                    {tr(
                      "Sawirrada Legacy-ga ah lagama saari karo qaybtaan sababtoo ah lama hayo Cloudinary ID-gooda.",
                      "Legacy images cannot be removed here because their Cloudinary IDs are unavailable.",
                    )}
                  </p>
                </div>
              )}

              {/* IMAGE UPLOAD */}
              <div>
                <div className="mb-3 flex items-center justify-between gap-3">
                  <div className="flex items-center gap-2">
                    <ImagePlus className="h-4 w-4 text-brand-gold" />
                    <h3 className="text-sm font-bold text-brand-navy">
                      {isEditing
                        ? tr("Ku dar Sawirro Cusub", "Add New Images")
                        : tr("Sawirrada Hantida", "Property Images")}
                    </h3>
                  </div>
                  <span className="text-xs font-semibold text-slate-500">
                    {existingImages.length + newImages.length}/{maxImages}
                  </span>
                </div>

                <label
                  className={`flex cursor-pointer flex-col items-center justify-center rounded-2xl border-2 border-dashed p-7 text-center transition ${
                    errors.images
                      ? "border-red-300 bg-red-50/50"
                      : "border-brand-gold/40 bg-brand-silver/40 hover:border-brand-gold hover:bg-brand-silver"
                  } ${
                    existingImages.length + newImages.length >= maxImages
                      ? "cursor-not-allowed opacity-60"
                      : ""
                  }`}
                >
                  <div className="mb-3 rounded-2xl bg-white p-3 text-brand-navy shadow-sm">
                    <Upload className="h-6 w-6" />
                  </div>
                  <span className="text-sm font-bold text-brand-navy">
                    {tr("Guji halkan si aad u doorato sawirro", "Click to select property images")}
                  </span>
                  <span className="mt-1 text-xs leading-5 text-slate-500">
                    JPG, PNG, WebP · {tr(`Ugu badnaan ${maxImages} sawir`, `Maximum ${maxImages} images`)} · 5MB
                  </span>
                  <input
                    type="file"
                    multiple
                    accept="image/jpeg,image/png,image/webp"
                    className="hidden"
                    onChange={handleImageChange}
                    disabled={
                      existingImages.length + newImages.length >= maxImages
                    }
                  />
                </label>

                {errors.images && (
                  <p
                    role="alert"
                    className="mt-2 flex items-start gap-2 text-xs leading-5 text-red-600"
                  >
                    <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
                    {errors.images}
                  </p>
                )}

                {newImages.length > 0 && (
                  <div className="mt-4">
                    <p className="mb-3 text-xs font-bold text-brand-navy">
                      {tr("Sawirrada Cusub", "New Images")} ({newImages.length})
                    </p>
                    <div className="flex flex-wrap gap-3">
                      {newImagePreviews.map((preview, index) => (
                        <div
                          key={`${preview.file.name}-${preview.file.lastModified}-${index}`}
                          className="relative h-24 w-28 overflow-hidden rounded-xl border border-slate-200"
                        >
                          <img
                            src={preview.url}
                            alt={preview.file.name}
                            className="h-full w-full object-cover"
                          />
                          <button
                            type="button"
                            onClick={() => removeNewImage(index)}
                            className="absolute right-2 top-2 rounded-lg bg-red-600 p-1.5 text-white shadow hover:bg-red-700"
                            title={tr("Ka saar sawirkan", "Remove this image")}
                          >
                            <X className="h-3.5 w-3.5" />
                          </button>
                        </div>
                      ))}
                    </div>
                  </div>
                )}
              </div>

              <div>
                <div className="mb-3 flex items-center justify-between gap-3">
                  <h3 className="text-sm font-bold text-brand-navy">{tr("Dukumentiyada Taageerada", "Supporting Documents")}</h3>
                  <span className="text-xs font-semibold text-slate-500">{existingDocuments.length + newDocuments.length}/{MAX_PROPERTY_DOCUMENTS}</span>
                </div>
                <label className="flex cursor-pointer flex-col items-center justify-center rounded-2xl border-2 border-dashed border-brand-gold/40 bg-brand-silver/40 p-5 text-center transition hover:border-brand-gold">
                  <Upload className="mb-2 h-5 w-5 text-brand-navy" />
                  <span className="text-sm font-bold text-brand-navy">{tr("Dooro dukumentiyo", "Select documents")}</span>
                  <span className="mt-1 text-xs text-slate-500">PDF, JPG, PNG · {tr(`Ugu badnaan ${MAX_PROPERTY_DOCUMENTS} fayl, 10MB midkiiba`, `Up to ${MAX_PROPERTY_DOCUMENTS} files, 10MB each`)}</span>
                  <input type="file" multiple accept="application/pdf,image/jpeg,image/png" className="hidden" onChange={handleDocumentChange} disabled={existingDocuments.length + newDocuments.length >= MAX_PROPERTY_DOCUMENTS || uploading} />
                </label>
                {errors.documents && <p role="alert" className="mt-2 text-xs text-red-600">{errors.documents}</p>}
                {(existingDocuments.length > 0 || newDocuments.length > 0) && <ul className="mt-3 space-y-2">
                  {existingDocuments.map((document) => <li key={document.documentId} className="flex items-center justify-between gap-3 rounded-lg border border-slate-200 px-3 py-2 text-xs">
                    <span className="truncate">{document.filename} · {(document.size / (1024 * 1024)).toFixed(1)} MB</span>
                    <button type="button" disabled={uploading} onClick={() => removeExistingDocument(document)} className="shrink-0 text-red-600">{tr("Ka saar", "Remove")}</button>
                  </li>)}
                  {newDocuments.map((document, index) => <li key={`${document.name}-${document.lastModified}-${index}`} className="flex items-center justify-between gap-3 rounded-lg border border-slate-200 px-3 py-2 text-xs">
                    <span className="truncate">{document.name} · {(document.size / (1024 * 1024)).toFixed(1)} MB</span>
                    <button type="button" disabled={uploading} onClick={() => removeNewDocument(index)} className="shrink-0 text-red-600">{tr("Ka saar", "Remove")}</button>
                  </li>)}
                </ul>}
                <p className="mt-2 text-xs text-slate-500">{tr("Dukumentiyada waxaa arki kara adiga iyo maamulka oo keliya.", "Documents are visible only to you and administrators.")}</p>
              </div>

              <div>
                <h3 className="mb-3 text-sm font-bold text-brand-navy">{tr("Fiidiyowga Hantida", "Property Video")}</h3>
                <label className="flex cursor-pointer flex-col items-center justify-center rounded-2xl border-2 border-dashed border-brand-gold/40 bg-brand-silver/40 p-5 text-center transition hover:border-brand-gold">
                  <Upload className="mb-2 h-5 w-5 text-brand-navy" />
                  <span className="text-sm font-bold text-brand-navy">{existingVideo ? tr("Beddel Fiidiyowga", "Replace Video") : tr("Dooro Fiidiyow", "Select Video")}</span>
                  <span className="mt-1 text-xs text-slate-500">MP4, QuickTime · {tr("Hal fiidiyow, ugu badnaan 50MB", "One video, up to 50MB")}</span>
                  <input type="file" accept="video/mp4,video/quicktime" className="hidden" onChange={handleVideoChange} disabled={uploading || !videoEnabled} />
                </label>
                {errors.video && <p role="alert" className="mt-2 text-xs text-red-600">{errors.video}</p>}
                {existingVideo && <div className="mt-3 flex flex-wrap items-center justify-between gap-2 rounded-lg border border-slate-200 px-3 py-2 text-xs">
                  <span className="truncate">{existingVideo.filename} · {(existingVideo.size / (1024 * 1024)).toFixed(1)} MB · {tr("Fiidiyow jira", "Current video")}</span>
                  {!removeExistingVideo ? <button type="button" disabled={uploading} onClick={() => { setRemoveExistingVideo(true); setSavedVideoUrl(""); setNewVideo(null); }} className="shrink-0 text-red-600">{tr("Tirtir fiidiyowga", "Delete video")}</button> : <button type="button" disabled={uploading} onClick={() => setRemoveExistingVideo(false)} className="shrink-0 text-emerald-700">{tr("Soo celi", "Keep video")}</button>}
                </div>}
                {newVideo && <div className="mt-3 rounded-lg border border-slate-200 p-3">
                  <div className="mb-2 flex items-center justify-between gap-2 text-xs">
                    <span className="truncate">{newVideo.name} · {(newVideo.size / (1024 * 1024)).toFixed(1)} MB · {existingVideo ? tr("Beddel cusub", "Replacement") : tr("Fiidiyow cusub", "New video")}</span>
                    <button type="button" disabled={uploading} onClick={removeNewVideo} className="shrink-0 text-red-600">{tr("Ka saar", "Remove")}</button>
                  </div>
                  <video src={newVideoPreview} controls playsInline className="max-h-64 w-full rounded-lg bg-black" />
                </div>}
                {!newVideo && existingVideo && !removeExistingVideo && <div className="mt-3">
                  {videoLoading ? <p className="text-xs text-slate-500">{tr("Fiidiyowga waa la soo rarayaa...", "Loading video preview...")}</p> : savedVideoUrl ? <video src={savedVideoUrl} controls playsInline className="max-h-64 w-full rounded-lg bg-black" /> : <p className="text-xs text-slate-500">{tr("Fiidiyowga diyaar uma aha daawasho hadda.", "The video preview is currently unavailable.")}</p>}
                </div>}
                <p className="mt-2 text-xs text-slate-500">{tr(`Xadka fiidiyowgu waa ${Math.round(MAX_PROPERTY_VIDEO_SIZE / (1024 * 1024))}MB.`, `Video size limit: ${Math.round(MAX_PROPERTY_VIDEO_SIZE / (1024 * 1024))}MB.`)}</p>
              </div>

              <div className="h-px bg-slate-100" />

              {/* DESCRIPTION */}
              <Field
                label={tr("Faahfaahin Buuxda", "Full Description")}
                required
                error={errors.description}
              >
                <textarea
                  rows={5}
                  value={form.description}
                  onChange={(event) =>
                    updateField("description", event.target.value)
                  }
                  maxLength={5000}
                  placeholder={tr(
                    "Sharaxaad ka bixi guriga ama dhulka, biyaha, korontada, waddada...",
                    "Describe the property, water supply, electricity, road access...",
                  )}
                  className={`${inputClass} resize-y`}
                />
                <p className="mt-1 text-right text-xs text-slate-400">
                  {form.description.length}/5000
                </p>
              </Field>

              {isEditing && (
                <div className="flex items-start gap-3 rounded-xl border border-amber-200 bg-amber-50 p-4 text-sm leading-6 text-amber-800">
                  <AlertTriangle className="mt-0.5 h-5 w-5 shrink-0" />
                  <p>
                    {tr(
                      "Marka aad kaydiso isbeddelada, hantida waxaa dib loogu celin doonaa Pending si Admin-ku u ansixiyo.",
                      "After saving your changes, the property will return to Pending status and require admin approval again.",
                    )}
                  </p>
                </div>
              )}

              <div className="flex flex-col-reverse gap-3 border-t border-slate-100 pt-5 sm:flex-row sm:justify-end">
                {isEditing && (
                  <button
                    type="button"
                    onClick={() => {
                      resetForm();
                      setActiveTab("list");
                    }}
                    disabled={uploading}
                    className="rounded-xl border border-slate-200 px-5 py-3 text-sm font-semibold text-slate-600 transition hover:bg-slate-50 disabled:opacity-50"
                  >
                    {tr("Jooji", "Cancel")}
                  </button>
                )}

                <button
                  type="submit"
                  disabled={uploading}
                  className="inline-flex items-center justify-center gap-2 rounded-xl bg-brand-navy px-6 py-3.5 text-sm font-bold text-white shadow-md transition hover:bg-slate-800 disabled:cursor-not-allowed disabled:bg-slate-400"
                >
                  {uploading ? (
                    <>
                      <Loader2 className="h-4 w-4 animate-spin" />
                      {tr("Fadlan sug...", "Please wait...")}
                    </>
                  ) : isEditing ? (
                    <>
                      <CheckCircle2 className="h-4 w-4" />
                      {tr("Kaydi Isbeddelada", "Save Changes")}
                    </>
                  ) : (
                    <>
                      <Send className="h-4 w-4" />
                      {tr("Gudbi Hantida", "Submit Property")}
                    </>
                  )}
                </button>
              </div>
            </form>
          </section>
        )}

        {/* MY PROPERTIES */}
        {activeTab === "list" && (
          <section className="space-y-4">
            {availabilityMessage.so && (
              <div
                role={availabilityMessage.type === "error" ? "alert" : "status"}
                className={`flex items-start gap-2 rounded-xl border p-4 text-sm leading-6 ${
                  availabilityMessage.type === "success"
                    ? "border-emerald-200 bg-emerald-50 text-emerald-700"
                    : "border-red-200 bg-red-50 text-red-700"
                }`}
              >
                {availabilityMessage.type === "success" ? (
                  <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0" />
                ) : (
                  <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
                )}
                {renderMessage(availabilityMessage)}
              </div>
            )}

            <div className="flex flex-col items-stretch justify-between gap-4 rounded-2xl border border-slate-200 bg-white p-5 shadow-sm sm:flex-row sm:items-center">
              <div>
                <h2 className="text-lg font-bold text-brand-navy">
                  {tr("Hantida Aad Soo Gelisay", "Your Listed Properties")}
                  <span className="ml-2 rounded-full bg-brand-silver px-2.5 py-1 text-xs font-bold">
                    {myProperties.length}
                  </span>
                </h2>
                <p className="mt-1 text-sm text-slate-500">
                  {tr(
                    "Maamul hantidaada iyo xaaladdeeda.",
                    "Manage your listings and their status.",
                  )}
                </p>
              </div>

              <button
                type="button"
                onClick={() => {
                  resetForm();
                  setActiveTab("add");
                }}
                className="inline-flex min-h-11 items-center justify-center gap-2 rounded-xl bg-brand-navy px-4 py-2.5 text-sm font-bold text-white shadow-sm transition hover:bg-slate-800 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-gold"
              >
                <PlusCircle className="h-4 w-4" />
                {tr("Hanti Cusub", "Add Property")}
              </button>
            </div>

            {dataLoading ? (
              <div
                role="status"
                className="rounded-2xl border border-slate-200 bg-white p-10 text-center"
              >
                <Loader2 className="mx-auto h-7 w-7 animate-spin text-brand-gold" />
                <p className="mt-3 text-sm text-slate-500">
                  {tr(
                    "Xogta waa la soo rarayaa...",
                    "Loading your properties...",
                  )}
                </p>
              </div>
            ) : myProperties.length === 0 ? (
              <div className="rounded-2xl border border-slate-200 bg-white px-6 py-12 text-center shadow-sm">
                <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl bg-brand-silver text-brand-navy">
                  <Building2 className="h-7 w-7" />
                </div>
                <h3 className="mt-4 font-bold text-brand-navy">
                  {tr(
                    "Weli wax hanti ah maadan soo gelin.",
                    "You have not listed any properties yet.",
                  )}
                </h3>
                <p className="mt-2 text-sm text-slate-500">
                  {tr(
                    "Bilow adigoo soo gelinaya hantidaada koowaad.",
                    "Start by adding your first property.",
                  )}
                </p>
                <button
                  type="button"
                  onClick={() => setActiveTab("add")}
                  className="mt-5 inline-flex items-center gap-2 rounded-xl bg-brand-navy px-5 py-3 text-sm font-bold text-white hover:bg-slate-800"
                >
                  <PlusCircle className="h-4 w-4" />
                  {tr("Soo Geli Hanti", "Add a Property")}
                </button>
              </div>
            ) : (
              <>
                {/* DESKTOP TABLE */}
                <div className="hidden overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm lg:block">
                  <div className="overflow-x-auto">
                    <table className="w-full min-w-[900px] border-collapse text-left text-sm">
                      <thead className="border-b border-slate-200 bg-brand-silver/70 text-[11px] uppercase tracking-wide text-slate-600">
                        <tr>
                          <th className="p-4">{tr("Hantida", "Property")}</th>
                          <th className="p-4">{tr("Qiimaha", "Price")}</th>
                          <th className="p-4">{tr("Xaafadda", "District")}</th>
                          <th className="p-4">{tr("Ansixinta", "Approval")}</th>
                          <th className="p-4">
                            {tr("Xaaladda", "Availability")}
                          </th>
                          <th className="p-4 text-right">
                            {tr("Hawlaha", "Actions")}
                          </th>
                        </tr>
                      </thead>

                      <tbody className="divide-y divide-slate-100">
                        {myProperties.map((property) => (
                          <tr
                            key={property._id}
                            className="transition hover:bg-slate-50/80"
                          >
                            <td className="p-4">
                              <div className="flex min-w-52 items-center gap-3">
                                <img
                                  src={
                                    property.images?.[0] ||
                                    DEFAULT_PROPERTY_IMAGE
                                  }
                                  alt={property.title || tr("Hanti", "Property")}
                                  onError={(event) => {
                                    event.currentTarget.onerror = null;
                                    event.currentTarget.src =
                                      DEFAULT_PROPERTY_IMAGE;
                                  }}
                                  className="h-12 w-14 rounded-lg object-cover"
                                />
                                <span className="max-w-48 font-bold text-brand-navy">
                                  {property.title}
                                </span>
                              </div>
                            </td>

                            <td className="whitespace-nowrap p-4 font-bold text-brand-gold">
                              ${(Number(property.price) || 0).toLocaleString()}
                            </td>

                            <td className="p-4 text-slate-600">
                              {property.location?.district || "—"}
                            </td>

                            <td className="p-4">
                              <div className="space-y-2">
                                <StatusBadge
                                  status={property.status}
                                  label={getStatusLabel(property.status)}
                                />
                                {property.status === "rejected" && (
                                  <div className="max-w-64 rounded-lg border border-red-200 bg-red-50 p-3">
                                    <p className="mb-1 text-xs font-bold text-red-800">
                                      {tr(
                                        "Sababta loo diiday:",
                                        "Rejection reason:",
                                      )}
                                    </p>
                                    <p className="whitespace-normal break-words text-xs leading-relaxed text-red-700">
                                      {property.rejectionReason ||
                                        tr(
                                          "Ma jirto sabab la diiwaangeliyay.",
                                          "No reason was recorded.",
                                        )}
                                    </p>
                                  </div>
                                )}
                              </div>
                            </td>

                            <td className="p-4">
                              <select
                                value={property.availability || "available"}
                                disabled={processingAvailabilityIds.has(
                                  property._id,
                                ) || getAgentAvailabilityControl(property).disabled}
                                onChange={(event) =>
                                  handleAvailabilityChange(
                                    property,
                                    event.target.value,
                                  )
                                }
                                className="min-w-32 rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs font-semibold text-brand-navy outline-none focus:border-brand-gold disabled:opacity-50"
                                aria-label={`${tr("Beddel xaaladda", "Change availability")} ${property.title}`}
                              >
                                {getAgentAvailabilityControl(property).values.map(
                                  (value) => (
                                    <option key={value} value={value}>
                                      {value === "available"
                                        ? tr("La heli karo", "Available")
                                        : value === "rented"
                                          ? tr("La kireeyay", "Rented")
                                          : tr("La iibiyay", "Sold")}
                                    </option>
                                  ),
                                )}
                              </select>
                              {getAgentAvailabilityControl(property).reason && (
                                <p className="mt-1 max-w-48 text-xs text-slate-500">
                                  {getAgentAvailabilityControl(property).reason === "approval"
                                    ? tr(
                                        "Sug ansixinta maamulka ka hor intaadan beddelin xaaladda.",
                                        "Wait for admin approval before changing availability.",
                                      )
                                    : getAgentAvailabilityControl(property).reason === "sold"
                                      ? tr(
                                          "Hanti la iibiyay dib looma furi karo.",
                                          "Sold properties cannot be reopened.",
                                        )
                                      : tr(
                                          "Xaaladdan kama waafaqsana nooca hantida.",
                                          "This status does not match the property listing type.",
                                        )}
                                </p>
                              )}
                              {processingAvailabilityIds.has(property._id) && (
                                <p className="mt-1 text-xs text-brand-gold">
                                  {tr(
                                    "Waa la cusboonaysiinayaa...",
                                    "Updating...",
                                  )}
                                </p>
                              )}
                            </td>

                            <td className="p-4">
                              <div className="flex justify-end gap-1.5">
                                <button
                                  type="button"
                                  onClick={() => startEditing(property)}
                                  className="rounded-lg p-2 text-brand-navy transition hover:bg-brand-silver"
                                  title={tr("Wax ka beddel", "Edit")}
                                  aria-label={`${tr("Wax ka beddel", "Edit")} ${property.title}`}
                                >
                                  <Pencil className="h-4 w-4" />
                                </button>
                                <button
                                  type="button"
                                  onClick={() => setDeleteTarget(property)}
                                  disabled={processingDeleteIds.has(
                                    property._id,
                                  )}
                                  className="rounded-lg p-2 text-red-600 transition hover:bg-red-50 disabled:opacity-50"
                                  title={tr("Tirtir", "Delete")}
                                  aria-label={`${tr("Tirtir", "Delete")} ${property.title}`}
                                >
                                  <Trash2 className="h-4 w-4" />
                                </button>
                              </div>
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </div>

                {/* MOBILE PROPERTY CARDS */}
                <div className="grid grid-cols-1 gap-4 lg:hidden">
                  {myProperties.map((property) => (
                    <article
                      key={property._id}
                      className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm"
                    >
                      <div className="flex gap-3 p-4">
                        <img
                          src={property.images?.[0] || DEFAULT_PROPERTY_IMAGE}
                          alt={property.title || tr("Hanti", "Property")}
                          onError={(event) => {
                            event.currentTarget.onerror = null;
                            event.currentTarget.src = DEFAULT_PROPERTY_IMAGE;
                          }}
                          className="h-24 w-28 shrink-0 rounded-xl object-cover"
                        />
                        <div className="min-w-0 flex-1">
                          <h3 className="break-words font-bold text-brand-navy">
                            {property.title}
                          </h3>
                          <p className="mt-1 font-bold text-brand-gold">
                            ${(Number(property.price) || 0).toLocaleString()}
                          </p>
                          <p className="mt-1 flex items-center gap-1 text-xs text-slate-500">
                            <MapPin className="h-3.5 w-3.5" />
                            {property.location?.district || "—"}
                          </p>
                        </div>
                      </div>

                      <div className="space-y-3 border-t border-slate-100 p-4">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <span className="text-xs font-semibold text-slate-500">
                            {tr("Ansixinta", "Approval")}
                          </span>
                          <StatusBadge
                            status={property.status}
                            label={getStatusLabel(property.status)}
                          />
                        </div>

                        {property.status === "rejected" && (
                          <div className="rounded-lg border border-red-200 bg-red-50 p-3 text-xs leading-5 text-red-700">
                            <strong>
                              {tr("Sababta loo diiday:", "Rejection reason:")}
                            </strong>
                            <p className="mt-1">
                              {property.rejectionReason ||
                                tr(
                                  "Ma jirto sabab la diiwaangeliyay.",
                                  "No reason was recorded.",
                                )}
                            </p>
                          </div>
                        )}

                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <label
                            htmlFor={`availability-${property._id}`}
                            className="text-xs font-semibold text-slate-500"
                          >
                            {tr("Xaaladda hantida", "Availability")}
                          </label>
                          <select
                            id={`availability-${property._id}`}
                            value={property.availability || "available"}
                            disabled={processingAvailabilityIds.has(
                              property._id,
                            ) || getAgentAvailabilityControl(property).disabled}
                            onChange={(event) =>
                              handleAvailabilityChange(
                                property,
                                event.target.value,
                              )
                            }
                            className="max-w-44 rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs font-semibold text-brand-navy outline-none focus:border-brand-gold disabled:opacity-50"
                          >
                            {getAgentAvailabilityControl(property).values.map(
                              (value) => (
                                <option key={value} value={value}>
                                  {value === "available"
                                    ? tr("La heli karo", "Available")
                                    : value === "rented"
                                      ? tr("La kireeyay", "Rented")
                                      : tr("La iibiyay", "Sold")}
                                </option>
                              ),
                            )}
                          </select>
                          {getAgentAvailabilityControl(property).reason && (
                            <p className="w-full text-xs text-slate-500">
                              {getAgentAvailabilityControl(property).reason === "approval"
                                ? tr(
                                    "Sug ansixinta maamulka ka hor intaadan beddelin xaaladda.",
                                    "Wait for admin approval before changing availability.",
                                  )
                                : getAgentAvailabilityControl(property).reason === "sold"
                                  ? tr(
                                      "Hanti la iibiyay dib looma furi karo.",
                                      "Sold properties cannot be reopened.",
                                    )
                                  : tr(
                                      "Xaaladdan kama waafaqsana nooca hantida.",
                                      "This status does not match the property listing type.",
                                    )}
                            </p>
                          )}
                        </div>

                        <div className="flex gap-2 border-t border-slate-100 pt-3">
                          <button
                            type="button"
                            onClick={() => startEditing(property)}
                            className="inline-flex flex-1 items-center justify-center gap-2 rounded-xl border border-slate-200 px-3 py-2.5 text-xs font-bold text-brand-navy transition hover:bg-brand-silver"
                          >
                            <Pencil className="h-3.5 w-3.5" />
                            {tr("Wax ka beddel", "Edit")}
                          </button>
                          <button
                            type="button"
                            onClick={() => setDeleteTarget(property)}
                            disabled={processingDeleteIds.has(property._id)}
                            className="inline-flex flex-1 items-center justify-center gap-2 rounded-xl border border-red-200 px-3 py-2.5 text-xs font-bold text-red-600 transition hover:bg-red-50 disabled:opacity-50"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                            {tr("Tirtir", "Delete")}
                          </button>
                        </div>
                      </div>
                    </article>
                  ))}
                </div>
              </>
            )}
          </section>
        )}

        {/* CUSTOMER INQUIRIES */}
        {activeTab === "inquiries" && (
          <section className="space-y-4">
            {!dataLoading && (
              <div className="grid grid-cols-2 gap-3 xl:grid-cols-4">
                {[
                  { value: inquiries.length, label: tr("Guudmar", "Overview"), tone: "slate" },
                  { value: pendingInquiries, label: tr("Sugaya", "Pending"), tone: "amber" },
                  { value: contactedInquiries, label: tr("Lala xiriiray", "Contacted"), tone: "sky" },
                  { value: closedInquiries, label: tr("La xiray", "Closed"), tone: "emerald" },
                ].map((item) => <article key={item.label} className={`rounded-2xl border border-slate-200 border-t-4 ${item.tone === "amber" ? "border-t-amber-500" : item.tone === "sky" ? "border-t-sky-500" : item.tone === "emerald" ? "border-t-emerald-500" : "border-t-brand-gold"} bg-white p-4 shadow-sm`}>
                  <p className="text-xs font-bold uppercase tracking-wide text-slate-500">{item.label}</p>
                  <p className={`mt-2 text-2xl font-extrabold tabular-nums ${item.tone === "amber" ? "text-amber-700" : item.tone === "sky" ? "text-sky-700" : item.tone === "emerald" ? "text-emerald-700" : "text-brand-navy"}`}>{item.value}</p>
                </article>)}
              </div>
            )}
            {inquiryActionError && (
              <div
                role="alert"
                className="flex items-start gap-2 rounded-xl border border-rose-200 bg-rose-50 p-4 text-sm text-rose-800"
              >
                <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
                {renderMessage(inquiryActionError)}
              </div>
            )}

            {inquiryActionSuccess && (
              <div
                role="status"
                className="flex items-start gap-2 rounded-xl border border-emerald-200 bg-emerald-50 p-4 text-sm text-emerald-700"
              >
                <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0" />
                {renderMessage(inquiryActionSuccess)}
              </div>
            )}

            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h2 className="text-lg font-bold text-brand-navy">
                  {tr("Codsiyada Macaamiisha", "Customer Inquiries")}
                  <span className="ml-2 rounded-full bg-brand-silver px-2.5 py-1 text-xs font-bold">
                    {inquiries.length}
                  </span>
                </h2>
                <p className="mt-1 text-sm text-slate-500">
                  {tr(
                    "Maamul fariimaha ay macaamiishu kaaga soo direen hantidaada.",
                    "Manage messages customers have sent about your properties.",
                  )}
                </p>
              </div>

              <button
                type="button"
                onClick={loadData}
                disabled={dataLoading}
                className="inline-flex items-center gap-2 rounded-xl border border-slate-200 bg-white px-4 py-2.5 text-sm font-semibold text-brand-navy transition hover:border-brand-gold disabled:opacity-50"
              >
                <RefreshCw
                  className={`h-4 w-4 ${dataLoading ? "animate-spin" : ""}`}
                />
                {tr("Cusboonaysii", "Refresh")}
              </button>
            </div>

            {dataLoading ? (
              <div
                role="status"
                className="rounded-2xl border border-slate-200 bg-white p-10 text-center"
              >
                <Loader2 className="mx-auto h-7 w-7 animate-spin text-brand-gold" />
                <p className="mt-3 text-sm text-slate-500">
                  {tr(
                    "Codsiyada waa la soo rarayaa...",
                    "Loading inquiries...",
                  )}
                </p>
              </div>
            ) : inquiries.length === 0 ? (
              <div className="rounded-2xl border border-slate-200 bg-white px-6 py-12 text-center shadow-sm">
                <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl bg-brand-silver text-brand-navy">
                  <MessageSquare className="h-7 w-7" />
                </div>
                <h3 className="mt-4 font-bold text-brand-navy">
                  {tr(
                    "Weli wax codsi ah laguma soo dirin.",
                    "You have not received any inquiries yet.",
                  )}
                </h3>
                <p className="mt-2 text-sm text-slate-500">
                  {tr(
                    "Codsiyada macaamiishu halkan ayay ka muuqan doonaan.",
                    "Customer inquiries will appear here.",
                  )}
                </p>
              </div>
            ) : (
              <div className="space-y-4">
                {inquiries.map((inquiry) => {
                  const isProcessing = processingInquiryIds.has(inquiry._id);

                  return (
                    <article
                      key={inquiry._id}
                      className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm transition hover:border-brand-gold/40 hover:shadow-md sm:p-5"
                    >
                      <div className="flex flex-col gap-4">
                        <div className="flex flex-wrap items-start justify-between gap-3">
                          <div className="min-w-0">
                            <div className="flex flex-wrap items-center gap-2">
                              <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-brand-silver text-brand-navy">
                                <MessageSquare className="h-4 w-4" />
                              </div>
                              <div>
                                <p className="font-bold text-brand-navy">
                                  {inquiry.user?.name || tr("Macmiil", "Customer")}
                                </p>
                                <p className="text-xs text-slate-500">
                                  {inquiry.phone ||
                                    inquiry.user?.phone ||
                                    tr(
                                      "Telefoon lama hayo",
                                      "Phone unavailable",
                                    )}
                                </p>
                              </div>
                            </div>
                          </div>

                          <StatusBadge
                            status={inquiry.status}
                            label={getStatusLabel(inquiry.status)}
                          />
                        </div>

                        <div className="rounded-xl bg-brand-silver/60 p-3">
                          <p className="text-xs font-semibold text-slate-500">
                            {tr("Hantida:", "Property:")}
                          </p>
                          <p className="mt-1 text-sm font-bold text-brand-navy">
                            {inquiry.property?.title ||
                              tr(
                                "Hantida lama heli karo",
                                "Property unavailable",
                              )}
                          </p>
                        </div>

                        <div className="rounded-xl border border-slate-100 bg-slate-50 p-4">
                          <div className="mb-2 flex items-center gap-2 text-xs font-bold uppercase tracking-wide text-slate-500">
                            <MessageSquare className="h-3.5 w-3.5 text-brand-gold" />
                            {tr("Fariinta Macmiilka", "Customer Message")}
                          </div>
                          <p className="whitespace-pre-line break-words text-sm leading-6 text-slate-700">
                            {inquiry.message}
                          </p>
                        </div>

                        <div className="flex flex-wrap items-center justify-between gap-3 border-t border-slate-100 pt-3">
                          <p className="flex items-center gap-1.5 text-xs text-slate-400">
                            <CalendarDays className="h-3.5 w-3.5" />
                            {inquiry.createdAt
                              ? new Date(inquiry.createdAt).toLocaleString(
                                  isEnglish ? "en-US" : "so-SO",
                                )
                              : tr("Taariikh lama hayo", "Date unavailable")}
                          </p>

                          <div className="flex flex-wrap items-center gap-2">
                            {inquiry.status === "pending" && (
                              <button
                                type="button"
                                disabled={isProcessing}
                                onClick={() =>
                                  handleInquiryStatus(inquiry._id, "contacted")
                                }
                                className="inline-flex items-center gap-2 rounded-xl bg-brand-navy px-4 py-2.5 text-xs font-bold text-white transition hover:bg-slate-800 disabled:cursor-not-allowed disabled:opacity-50"
                              >
                                {isProcessing ? (
                                  <Loader2 className="h-4 w-4 animate-spin" />
                                ) : (
                                  <CheckCircle2 className="h-4 w-4" />
                                )}
                                {tr("Waan la hadlay", "Mark as Contacted")}
                              </button>
                            )}

                            {inquiry.status === "contacted" && (
                              <button
                                type="button"
                                disabled={isProcessing}
                                onClick={() =>
                                  handleInquiryStatus(inquiry._id, "closed")
                                }
                                className="inline-flex items-center gap-2 rounded-xl border border-slate-200 bg-white px-4 py-2.5 text-xs font-bold text-slate-700 transition hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-50"
                              >
                                {isProcessing ? (
                                  <Loader2 className="h-4 w-4 animate-spin" />
                                ) : (
                                  <Check className="h-4 w-4" />
                                )}
                                {tr("Xir codsiga", "Close Inquiry")}
                              </button>
                            )}

                            {inquiry.status === "closed" && (
                              <span className="text-xs font-semibold text-slate-500">
                                {tr(
                                  "Codsigan waa la xiray.",
                                  "This inquiry has been closed.",
                                )}
                              </span>
                            )}
                          </div>
                        </div>
                      </div>
                    </article>
                  );
                })}
              </div>
            )}
          </section>
        )}

      </div>

      {/* DELETE CONFIRMATION MODAL */}
      {deleteTarget && (
        <div
          className="fixed inset-0 z-[100] flex items-center justify-center bg-slate-950/60 p-4 backdrop-blur-sm"
          role="presentation"
          onMouseDown={(event) => {
            if (event.target === event.currentTarget) {
              setDeleteTarget(null);
            }
          }}
        >
          <div
            role="alertdialog"
            aria-modal="true"
            aria-labelledby="delete-property-title"
            aria-describedby="delete-property-description"
            className="w-full max-w-md rounded-3xl border border-slate-200 bg-white p-6 shadow-2xl"
          >

                    <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl bg-red-50 text-red-600">
              <Trash2 className="h-7 w-7" />
            </div>

            <h2
              id="delete-property-title"
              className="mt-5 text-center text-lg font-bold text-brand-navy"
            >
              {tr("Ma hubtaa inaad tirtirto?", "Delete this property?")}
            </h2>

            <p
              id="delete-property-description"
              className="mt-2 text-center text-sm leading-6 text-slate-500"
            >
              {tr(
                "Waxaad tirtiraysaa hantidan:",
                "You are about to delete this property:",
              )}
              <strong className="mt-1 block text-brand-navy">
                {deleteTarget.title}
              </strong>
              {tr(
                " Ficilkan dib looma celin karo.",
                " This action cannot be undone.",
              )}
            </p>

            <div className="mt-6 flex flex-col-reverse gap-3 sm:flex-row">
              <button
                type="button"
                onClick={() => setDeleteTarget(null)}
                className="flex-1 rounded-xl border border-slate-200 px-4 py-3 text-sm font-semibold text-slate-600 transition hover:bg-slate-50"
              >
                {tr("Jooji", "Cancel")}
              </button>

              <button
                type="button"
                disabled={processingDeleteIds.has(deleteTarget._id)}
                onClick={async () => {
                  const target = deleteTarget;
                  setDeleteTarget(null);
                  await handleDelete(target._id);
                }}
                className="flex-1 rounded-xl bg-red-600 px-4 py-3 text-sm font-bold text-white transition hover:bg-red-700 disabled:opacity-50"
              >
                {tr("Haa, tirtir", "Yes, delete")}
              </button>
            </div>
          </div>
        </div>
      )}
    </DashboardLayout>
  );
}

