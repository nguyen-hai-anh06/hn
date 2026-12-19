"use client";

import {
  ArrowLeft,
  Check,
  CheckCircle2,
  ExternalLink,
  Flag,
  Image as ImageIcon,
  Loader2,
  LogIn,
  PlusCircle,
  RefreshCw,
  Search,
  ShieldAlert,
  ShieldCheck,
  Sparkles,
  Trash2,
} from "lucide-react";
import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import { HnLogoMark } from "@/components/brand/HnLogoMark";
import { useAuth } from "@/contexts/AuthContext";
import {
  ApiClientError,
  createAdminAnimal,
  fetchAdminAnimalDetail,
  fetchAdminAnimals,
  fetchAdminReports,
  invalidateAdminAnimalCache,
  updateAdminAnimal,
  updateAdminReportStatus,
} from "@/lib/api-client";
import type {
  AdminAnimalDetail,
  AdminAnimalSummary,
  AdminReportItem,
  ConservationStatus,
  RegionalAlias,
} from "@/types/animal";

type AdminTab = "reports" | "editor" | "create";

const CONSERVATION_OPTIONS: ConservationStatus[] = [
  "LC",
  "NT",
  "VU",
  "EN",
  "CR",
  "EW",
  "EX",
  "DOMESTIC",
  "MYTHICAL",
  "UNKNOWN",
];

function aliasesToText(aliases: RegionalAlias[]): string {
  return aliases.map((a) => `${a.text} | ${a.region}`).join("\n");
}

function parseAliasesText(raw: string): RegionalAlias[] {
  const result: RegionalAlias[] = [];
  for (const line of raw.split(/\r?\n/)) {
    const trimmed = line.trim();
    if (!trimmed) continue;
    const [textPart, regionPart] = trimmed.split("|").map((s) => s.trim());
    if (!textPart) continue;
    const region =
      regionPart === "north" ||
      regionPart === "central" ||
      regionPart === "south" ||
      regionPart === "standard"
        ? regionPart
        : "standard";
    result.push({ text: textPart, region });
  }
  return result;
}

function proxyImg(url: string | null | undefined): string {
  if (!url) return "";
  return `/api/media-proxy?url=${encodeURIComponent(url)}`;
}

export function AdminDashboard() {
  const { user, accessToken, isAuthenticated, isAdmin, isHydrated, openAuthModal, logout } =
    useAuth();

  const [activeTab, setActiveTab] = useState<AdminTab>("reports");
  const [statusMessage, setStatusMessage] = useState<string | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  // Tab 1: Reports
  const [reportFilter, setReportFilter] = useState<"open" | "resolved" | "dismissed" | "all">(
    "open"
  );
  const [reports, setReports] = useState<AdminReportItem[]>([]);
  const [isLoadingReports, setIsLoadingReports] = useState(false);

  // Tab 2: Animals list + Editor
  const [animalQuery, setAnimalQuery] = useState("");
  const [animals, setAnimals] = useState<AdminAnimalSummary[]>([]);
  const [isLoadingAnimals, setIsLoadingAnimals] = useState(false);
  const [selectedDetail, setSelectedDetail] = useState<AdminAnimalDetail | null>(null);
  const [isSavingEdit, setIsSavingEdit] = useState(false);

  // Controlled editor fields
  const [editNameVi, setEditNameVi] = useState("");
  const [editNameEn, setEditNameEn] = useState("");
  const [editSciName, setEditSciName] = useState("");
  const [editStatus, setEditStatus] = useState<ConservationStatus>("UNKNOWN");
  const [editEndemic, setEditEndemic] = useState(false);
  const [editCurated, setEditCurated] = useState(false);
  const [editClassVi, setEditClassVi] = useState("");
  const [editHabitatVi, setEditHabitatVi] = useState("");
  const [editDietVi, setEditDietVi] = useState("");
  const [editDescVi, setEditDescVi] = useState("");
  const [editFunFactVi, setEditFunFactVi] = useState("");
  const [editPrimaryImg, setEditPrimaryImg] = useState("");
  const [editAliasesText, setEditAliasesText] = useState("");

  // Tab 3: Create species
  const [createNameVi, setCreateNameVi] = useState("");
  const [createNameEn, setCreateNameEn] = useState("");
  const [createSciName, setCreateSciName] = useState("");
  const [createStatus, setCreateStatus] = useState<ConservationStatus>("CR");
  const [createEndemic, setCreateEndemic] = useState(true);
  const [createHabitatVi, setCreateHabitatVi] = useState("");
  const [createDietVi, setCreateDietVi] = useState("");
  const [createDescVi, setCreateDescVi] = useState("");
  const [createFunFactVi, setCreateFunFactVi] = useState("");
  const [createImgUrl, setCreateImgUrl] = useState("");
  const [createAliasesText, setCreateAliasesText] = useState("");
  const [isCreating, setIsCreating] = useState(false);

  const populateEditor = useCallback((detail: AdminAnimalDetail) => {
    setSelectedDetail(detail);
    setEditNameVi(detail.canonical_name_vi);
    setEditNameEn(detail.english_name || "");
    setEditSciName(detail.scientific_name || "");
    setEditStatus(detail.conservation_status);
    setEditEndemic(detail.is_vietnam_endemic);
    setEditCurated(detail.is_curated);
    setEditClassVi(detail.taxonomy_class_vi || "");
    setEditHabitatVi(detail.habitat_vi || "");
    setEditDietVi(detail.diet_vi || "");
    setEditDescVi(detail.short_description_vi || "");
    setEditFunFactVi(detail.fun_fact_vi || "");
    setEditPrimaryImg(detail.primary_image_url || "");
    setEditAliasesText(aliasesToText(detail.regional_aliases));
  }, []);

  const loadReports = useCallback(async () => {
    if (!accessToken || !isAdmin) return;
    setIsLoadingReports(true);
    setErrorMessage(null);
    try {
      const resp = await fetchAdminReports(
        accessToken,
        reportFilter === "all" ? undefined : reportFilter
      );
      setReports(resp.items);
    } catch (err) {
      setErrorMessage(
        err instanceof ApiClientError ? err.message : "Không tải được danh sách báo lỗi."
      );
    } finally {
      setIsLoadingReports(false);
    }
  }, [accessToken, isAdmin, reportFilter]);

  const loadAnimals = useCallback(async () => {
    if (!accessToken || !isAdmin) return;
    setIsLoadingAnimals(true);
    setErrorMessage(null);
    try {
      const resp = await fetchAdminAnimals(accessToken, animalQuery, 30, 0);
      setAnimals(resp.items);
    } catch (err) {
      setErrorMessage(
        err instanceof ApiClientError ? err.message : "Không tải được danh sách loài vật."
      );
    } finally {
      setIsLoadingAnimals(false);
    }
  }, [accessToken, isAdmin, animalQuery]);

  const openAnimalInEditor = useCallback(
    async (slug: string) => {
      if (!accessToken) return;
      setActiveTab("editor");
      setErrorMessage(null);
      try {
        const detail = await fetchAdminAnimalDetail(accessToken, slug);
        populateEditor(detail);
      } catch (err) {
        setErrorMessage(
          err instanceof ApiClientError ? err.message : "Không tải được chi tiết loài vật."
        );
      }
    },
    [accessToken, populateEditor]
  );

  useEffect(() => {
    if (isAuthenticated && isAdmin) {
      void loadReports();
    }
  }, [isAuthenticated, isAdmin, loadReports]);

  useEffect(() => {
    if (isAuthenticated && isAdmin && activeTab === "editor") {
      void loadAnimals();
    }
  }, [isAuthenticated, isAdmin, activeTab, loadAnimals]);

  const handleReportStatus = async (reportId: string, status: "resolved" | "dismissed") => {
    if (!accessToken) return;
    setStatusMessage(null);
    setErrorMessage(null);
    try {
      const res = await updateAdminReportStatus(accessToken, reportId, status);
      setStatusMessage(res.message_vi);
      await loadReports();
    } catch (err) {
      setErrorMessage(err instanceof ApiClientError ? err.message : "Cập nhật báo lỗi thất bại.");
    }
  };

  const handleSaveAnimal = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!accessToken || !selectedDetail) return;
    setIsSavingEdit(true);
    setStatusMessage(null);
    setErrorMessage(null);

    try {
      const updated = await updateAdminAnimal(accessToken, selectedDetail.slug, {
        canonical_name_vi: editNameVi.trim(),
        english_name: editNameEn.trim() || null,
        scientific_name: editSciName.trim() || null,
        conservation_status: editStatus,
        is_vietnam_endemic: editEndemic,
        is_curated: editCurated,
        taxonomy_class_vi: editClassVi.trim() || null,
        habitat_vi: editHabitatVi.trim() || null,
        diet_vi: editDietVi.trim() || null,
        short_description_vi: editDescVi.trim() || null,
        fun_fact_vi: editFunFactVi.trim() || null,
        primary_image_url: editPrimaryImg.trim() || null,
        regional_aliases: parseAliasesText(editAliasesText),
      });
      populateEditor(updated);
      setStatusMessage(
        `Đã lưu thay đổi cho "${updated.canonical_name_vi}" và xóa cache Redis tự động.`
      );
      void loadAnimals();
    } catch (err) {
      setErrorMessage(
        err instanceof ApiClientError ? err.message : "Không thể lưu cập nhật loài vật."
      );
    } finally {
      setIsSavingEdit(false);
    }
  };

  const handlePinMedia = async (mediaId: string) => {
    if (!accessToken || !selectedDetail) return;
    setIsSavingEdit(true);
    setStatusMessage(null);
    setErrorMessage(null);
    try {
      const updated = await updateAdminAnimal(accessToken, selectedDetail.slug, {
        pinned_media_id: mediaId,
      });
      populateEditor(updated);
      setStatusMessage("Đã đặt ảnh chính mới và làm mới cache Redis.");
    } catch (err) {
      setErrorMessage(err instanceof ApiClientError ? err.message : "Không thể ghim ảnh chính.");
    } finally {
      setIsSavingEdit(false);
    }
  };

  const handleInvalidateCache = async (slug: string) => {
    if (!accessToken) return;
    setStatusMessage(null);
    setErrorMessage(null);
    try {
      const res = await invalidateAdminAnimalCache(accessToken, slug);
      setStatusMessage(res.message_vi);
    } catch (err) {
      setErrorMessage(err instanceof ApiClientError ? err.message : "Xóa cache Redis thất bại.");
    }
  };

  const handleCreateAnimal = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!accessToken || !createNameVi.trim()) return;
    setIsCreating(true);
    setStatusMessage(null);
    setErrorMessage(null);

    try {
      const created = await createAdminAnimal(accessToken, {
        canonical_name_vi: createNameVi.trim(),
        english_name: createNameEn.trim() || null,
        scientific_name: createSciName.trim() || null,
        conservation_status: createStatus,
        is_vietnam_endemic: createEndemic,
        is_curated: true,
        habitat_vi: createHabitatVi.trim() || null,
        diet_vi: createDietVi.trim() || null,
        short_description_vi: createDescVi.trim() || null,
        fun_fact_vi: createFunFactVi.trim() || null,
        primary_image_url: createImgUrl.trim() || null,
        regional_aliases: parseAliasesText(createAliasesText),
      });
      setStatusMessage(`Đã thêm loài mới "${created.canonical_name_vi}" (${created.slug}).`);
      setCreateNameVi("");
      setCreateNameEn("");
      setCreateSciName("");
      setCreateHabitatVi("");
      setCreateDietVi("");
      setCreateDescVi("");
      setCreateFunFactVi("");
      setCreateImgUrl("");
      setCreateAliasesText("");
      populateEditor(created);
      setActiveTab("editor");
      void loadAnimals();
    } catch (err) {
      setErrorMessage(err instanceof ApiClientError ? err.message : "Không thể thêm loài mới.");
    } finally {
      setIsCreating(false);
    }
  };

  return (
    <div className="min-h-screen bg-[var(--bg-canvas)] text-[var(--text-primary)]">
      <header className="sticky top-0 z-20 border-b border-[var(--border-default)] bg-[var(--bg-canvas)]/95">
        <div className="mx-auto flex h-16 max-w-6xl items-center justify-between gap-3 px-4 sm:px-6">
          <div className="flex items-center gap-3">
            <Link
              href="/"
              className="inline-flex min-h-[40px] items-center gap-1.5 rounded-full border border-[var(--border-default)] bg-[var(--bg-surface)] px-3 text-xs font-semibold text-[var(--text-primary)] transition-colors hover:bg-[var(--bg-hover)]"
            >
              <ArrowLeft className="h-4 w-4" aria-hidden="true" />
              <span>Trang tra cứu</span>
            </Link>
            <div className="flex items-center gap-2">
              <HnLogoMark size={28} />
              <span className="font-serif text-base font-bold sm:text-lg">Admin CMS</span>
            </div>
          </div>

          {user && (
            <div className="flex items-center gap-2 text-xs text-[var(--text-secondary)]">
              <span className="hidden sm:inline">{user.email}</span>
              <button
                type="button"
                onClick={logout}
                className="cursor-pointer rounded-full border border-[var(--border-default)] bg-[var(--bg-surface)] px-3 py-1.5 font-semibold hover:bg-[var(--bg-hover)]"
              >
                Đăng xuất
              </button>
            </div>
          )}
        </div>
      </header>

      <main className="mx-auto max-w-6xl px-4 py-6 sm:px-6">
        {!isHydrated ? (
          <div className="flex min-h-[300px] items-center justify-center gap-2 text-sm text-[var(--text-secondary)]">
            <Loader2 className="h-5 w-5 animate-spin text-[var(--accent-primary)]" />
            <span>Đang kiểm tra phiên đăng nhập...</span>
          </div>
        ) : !isAuthenticated ? (
          <div className="mx-auto max-w-md rounded-2xl border border-[var(--border-default)] bg-[var(--bg-surface)] p-6 text-center shadow-sm">
            <ShieldCheck className="mx-auto h-10 w-10 text-[var(--accent-primary)]" />
            <h1 className="mt-3 font-serif text-xl font-bold">Khu vực Quản trị Nội dung</h1>
            <p className="mt-2 text-sm text-[var(--text-secondary)]">
              Vui lòng đăng nhập bằng tài khoản quản trị (thuộc cấu hình ADMIN_EMAILS) để duyệt báo
              lỗi và cập nhật dữ liệu loài vật.
            </p>
            <button
              type="button"
              onClick={openAuthModal}
              className="mt-5 inline-flex min-h-[44px] cursor-pointer items-center gap-2 rounded-full bg-[var(--accent-primary-solid)] px-5 text-sm font-semibold text-[#FAF6EE] hover:bg-[var(--accent-primary-solid-hover)]"
            >
              <LogIn className="h-4 w-4" aria-hidden="true" />
              <span>Đăng nhập Admin</span>
            </button>
          </div>
        ) : !isAdmin ? (
          <div className="mx-auto max-w-md rounded-2xl border border-[var(--accent-primary)]/30 bg-[var(--bg-surface)] p-6 text-center shadow-sm">
            <ShieldAlert className="mx-auto h-10 w-10 text-[var(--accent-primary)]" />
            <h1 className="mt-3 font-serif text-xl font-bold">Không có quyền truy cập</h1>
            <p className="mt-2 text-sm text-[var(--text-secondary)]">
              Tài khoản <strong>{user?.email}</strong> hiện ở vai trò người dùng thông thường. Liên
              hệ quản trị hệ thống để thêm email vào <code className="font-mono">ADMIN_EMAILS</code>
              .
            </p>
          </div>
        ) : (
          <div className="space-y-5">
            {/* Thanh điều hướng Tab */}
            <div className="flex flex-wrap items-center gap-2 border-b border-[var(--border-default)] pb-3">
              <button
                type="button"
                onClick={() => setActiveTab("reports")}
                className={`inline-flex min-h-[40px] cursor-pointer items-center gap-2 rounded-full px-4 text-sm font-semibold transition-colors ${
                  activeTab === "reports"
                    ? "bg-[var(--accent-primary-solid)] text-[#FAF6EE]"
                    : "border border-[var(--border-default)] bg-[var(--bg-surface)] text-[var(--text-secondary)] hover:bg-[var(--bg-hover)]"
                }`}
              >
                <Flag className="h-4 w-4" aria-hidden="true" />
                <span>Báo lỗi ({reports.filter((r) => r.status === "open").length})</span>
              </button>

              <button
                type="button"
                onClick={() => setActiveTab("editor")}
                className={`inline-flex min-h-[40px] cursor-pointer items-center gap-2 rounded-full px-4 text-sm font-semibold transition-colors ${
                  activeTab === "editor"
                    ? "bg-[var(--accent-primary-solid)] text-[#FAF6EE]"
                    : "border border-[var(--border-default)] bg-[var(--bg-surface)] text-[var(--text-secondary)] hover:bg-[var(--bg-hover)]"
                }`}
              >
                <Sparkles className="h-4 w-4" aria-hidden="true" />
                <span>Biên tập loài vật</span>
              </button>

              <button
                type="button"
                onClick={() => setActiveTab("create")}
                className={`inline-flex min-h-[40px] cursor-pointer items-center gap-2 rounded-full px-4 text-sm font-semibold transition-colors ${
                  activeTab === "create"
                    ? "bg-[var(--accent-primary-solid)] text-[#FAF6EE]"
                    : "border border-[var(--border-default)] bg-[var(--bg-surface)] text-[var(--text-secondary)] hover:bg-[var(--bg-hover)]"
                }`}
              >
                <PlusCircle className="h-4 w-4" aria-hidden="true" />
                <span>Thêm loài đặc hữu VN</span>
              </button>
            </div>

            {statusMessage && (
              <div
                role="status"
                className="flex items-center gap-2 rounded-xl border border-[var(--accent-secondary)]/30 bg-[var(--accent-secondary-soft)]/50 px-4 py-3 text-sm font-medium text-[var(--badge-endemic-text)]"
              >
                <CheckCircle2 className="h-4 w-4 shrink-0" aria-hidden="true" />
                <span>{statusMessage}</span>
              </div>
            )}

            {errorMessage && (
              <div
                role="alert"
                className="rounded-xl bg-[var(--accent-primary-soft)] px-4 py-3 text-sm font-medium text-[var(--accent-primary-text)]"
              >
                {errorMessage}
              </div>
            )}

            {/* TAB 1: BÁO LỖI */}
            {activeTab === "reports" && (
              <section className="space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex flex-wrap gap-1.5">
                    {(["open", "resolved", "dismissed", "all"] as const).map((st) => (
                      <button
                        key={st}
                        type="button"
                        onClick={() => setReportFilter(st)}
                        className={`min-h-[36px] cursor-pointer rounded-full px-3 text-xs font-semibold transition-colors ${
                          reportFilter === st
                            ? "bg-[var(--text-primary)] text-[var(--bg-canvas)]"
                            : "border border-[var(--border-default)] bg-[var(--bg-surface)] text-[var(--text-secondary)] hover:bg-[var(--bg-hover)]"
                        }`}
                      >
                        {st === "open"
                          ? "Chờ xử lý"
                          : st === "resolved"
                            ? "Đã xử lý"
                            : st === "dismissed"
                              ? "Đã bỏ qua"
                              : "Tất cả"}
                      </button>
                    ))}
                  </div>
                  <button
                    type="button"
                    onClick={() => void loadReports()}
                    className="inline-flex min-h-[36px] cursor-pointer items-center gap-1.5 rounded-full border border-[var(--border-default)] bg-[var(--bg-surface)] px-3 text-xs font-semibold hover:bg-[var(--bg-hover)]"
                  >
                    <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>Làm mới</span>
                  </button>
                </div>

                {isLoadingReports ? (
                  <div className="py-12 text-center text-sm text-[var(--text-secondary)]">
                    Đang tải danh sách báo lỗi...
                  </div>
                ) : reports.length === 0 ? (
                  <div className="rounded-2xl border border-[var(--border-default)] bg-[var(--bg-surface)] p-8 text-center text-sm text-[var(--text-secondary)]">
                    Không có báo lỗi nào trong mục này.
                  </div>
                ) : (
                  <div className="space-y-3">
                    {reports.map((rep) => (
                      <article
                        key={rep.id}
                        className="flex flex-col justify-between gap-3 rounded-2xl border border-[var(--border-default)] bg-[var(--bg-surface)] p-4 sm:flex-row sm:items-center"
                      >
                        <div className="space-y-1">
                          <div className="flex flex-wrap items-center gap-2">
                            <span className="font-serif text-base font-bold">
                              {rep.animal_name_vi || rep.animal_slug}
                            </span>
                            <span className="rounded-md bg-[var(--bg-subtle)] px-2 py-0.5 font-mono text-[11px] text-[var(--text-muted)]">
                              {rep.reason}
                            </span>
                            <span className="rounded-md bg-[var(--accent-gold)]/15 px-2 py-0.5 text-[11px] font-semibold">
                              {rep.status}
                            </span>
                          </div>
                          {rep.note && (
                            <p className="text-sm text-[var(--text-secondary)]">{rep.note}</p>
                          )}
                          <p className="text-[11px] text-[var(--text-muted)]">
                            Slug: <code className="font-mono">{rep.animal_slug}</code>
                            {rep.reporter_email ? ` • Người gửi: ${rep.reporter_email}` : ""}
                          </p>
                        </div>

                        <div className="flex flex-wrap gap-2">
                          <button
                            type="button"
                            onClick={() => void openAnimalInEditor(rep.animal_slug)}
                            className="inline-flex min-h-[38px] cursor-pointer items-center gap-1.5 rounded-xl border border-[var(--border-default)] bg-[var(--bg-subtle)] px-3 text-xs font-semibold hover:bg-[var(--bg-hover)]"
                          >
                            <span>Sửa loài</span>
                          </button>
                          {rep.status !== "resolved" && (
                            <button
                              type="button"
                              onClick={() => void handleReportStatus(rep.id, "resolved")}
                              className="inline-flex min-h-[38px] cursor-pointer items-center gap-1 rounded-xl bg-[var(--accent-secondary)] px-3 text-xs font-semibold text-[#FAF6EE]"
                            >
                              <Check className="h-3.5 w-3.5" aria-hidden="true" />
                              <span>Đã xử lý</span>
                            </button>
                          )}
                          {rep.status !== "dismissed" && (
                            <button
                              type="button"
                              onClick={() => void handleReportStatus(rep.id, "dismissed")}
                              className="inline-flex min-h-[38px] cursor-pointer items-center gap-1 rounded-xl border border-[var(--border-default)] px-3 text-xs font-semibold text-[var(--text-muted)] hover:bg-[var(--bg-hover)]"
                            >
                              <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                              <span>Bỏ qua</span>
                            </button>
                          )}
                        </div>
                      </article>
                    ))}
                  </div>
                )}
              </section>
            )}

            {/* TAB 2: BIÊN TẬP LOÀI */}
            {activeTab === "editor" && (
              <section className="grid grid-cols-1 gap-5 lg:grid-cols-[340px_1fr]">
                {/* Cột tìm & chọn loài */}
                <div className="rounded-2xl border border-[var(--border-default)] bg-[var(--bg-surface)] p-4">
                  <form
                    onSubmit={(e) => {
                      e.preventDefault();
                      void loadAnimals();
                    }}
                    className="flex gap-2"
                  >
                    <input
                      type="search"
                      aria-label="Tìm loài vật trong CMS"
                      value={animalQuery}
                      onChange={(e) => setAnimalQuery(e.target.value)}
                      placeholder="Tìm tên Việt / slug / khoa học..."
                      className="min-h-[40px] w-full rounded-xl border border-[var(--border-default)] bg-[var(--bg-canvas)] px-3 text-sm focus:border-[var(--accent-primary)] focus:outline-none"
                    />
                    <button
                      type="submit"
                      aria-label="Tìm kiếm"
                      className="inline-flex min-h-[40px] min-w-[40px] cursor-pointer items-center justify-center rounded-xl bg-[var(--bg-subtle)] hover:bg-[var(--bg-hover)]"
                    >
                      <Search className="h-4 w-4" aria-hidden="true" />
                    </button>
                  </form>

                  <div className="mt-3 max-h-[540px] space-y-1.5 overflow-y-auto pr-1">
                    {isLoadingAnimals ? (
                      <p className="py-6 text-center text-xs text-[var(--text-muted)]">
                        Đang tải...
                      </p>
                    ) : (
                      animals.map((item) => {
                        const active = selectedDetail?.slug === item.slug;
                        return (
                          <button
                            key={item.id}
                            type="button"
                            onClick={() => void openAnimalInEditor(item.slug)}
                            className={`flex w-full cursor-pointer items-center justify-between gap-2 rounded-xl border p-2.5 text-left transition-colors ${
                              active
                                ? "border-[var(--accent-primary)] bg-[var(--accent-primary-soft)]/35"
                                : "border-transparent hover:bg-[var(--bg-hover)]"
                            }`}
                          >
                            <div className="min-w-0">
                              <p className="truncate text-sm font-semibold">
                                {item.canonical_name_vi}
                              </p>
                              <p className="truncate font-mono text-[11px] text-[var(--text-muted)]">
                                {item.slug}
                              </p>
                            </div>
                            {item.open_reports_count > 0 && (
                              <span className="shrink-0 rounded-full bg-[var(--accent-primary-soft)] px-2 py-0.5 text-[11px] font-bold text-[var(--accent-primary-text)]">
                                {item.open_reports_count} lỗi
                              </span>
                            )}
                          </button>
                        );
                      })
                    )}
                  </div>
                </div>

                {/* Cột biểu mẫu chi tiết */}
                <div className="rounded-2xl border border-[var(--border-default)] bg-[var(--bg-surface)] p-5">
                  {!selectedDetail ? (
                    <div className="flex min-h-[280px] flex-col items-center justify-center text-center text-sm text-[var(--text-secondary)]">
                      <ImageIcon className="h-9 w-9 text-[var(--text-muted)]" aria-hidden="true" />
                      <p className="mt-2">
                        Chọn một loài bên trái hoặc từ tab Báo lỗi để chỉnh sửa.
                      </p>
                    </div>
                  ) : (
                    <form onSubmit={(e) => void handleSaveAnimal(e)} className="space-y-4">
                      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[var(--border-default)] pb-3">
                        <div>
                          <h2 className="font-serif text-xl font-bold">
                            {selectedDetail.canonical_name_vi}
                          </h2>
                          <p className="font-mono text-xs text-[var(--text-muted)]">
                            /animal/{selectedDetail.slug}
                          </p>
                        </div>
                        <div className="flex flex-wrap gap-2">
                          <Link
                            href={`/animal/${selectedDetail.slug}`}
                            className="inline-flex min-h-[36px] items-center gap-1 rounded-full border border-[var(--border-default)] px-3 text-xs font-semibold hover:bg-[var(--bg-hover)]"
                          >
                            <ExternalLink className="h-3.5 w-3.5" aria-hidden="true" />
                            <span>Xem trang</span>
                          </Link>
                          <button
                            type="button"
                            onClick={() => void handleInvalidateCache(selectedDetail.slug)}
                            className="inline-flex min-h-[36px] cursor-pointer items-center gap-1 rounded-full border border-[var(--border-default)] px-3 text-xs font-semibold hover:bg-[var(--bg-hover)]"
                          >
                            <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
                            <span>Xóa cache Redis</span>
                          </button>
                        </div>
                      </div>

                      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                        <label className="text-xs font-semibold text-[var(--text-secondary)]">
                          Tên tiếng Việt chuẩn
                          <input
                            type="text"
                            required
                            value={editNameVi}
                            onChange={(e) => setEditNameVi(e.target.value)}
                            className="mt-1 min-h-[40px] w-full rounded-xl border border-[var(--border-default)] bg-[var(--bg-canvas)] px-3 text-sm font-normal text-[var(--text-primary)]"
                          />
                        </label>
                        <label className="text-xs font-semibold text-[var(--text-secondary)]">
                          Tên tiếng Anh
                          <input
                            type="text"
                            value={editNameEn}
                            onChange={(e) => setEditNameEn(e.target.value)}
                            className="mt-1 min-h-[40px] w-full rounded-xl border border-[var(--border-default)] bg-[var(--bg-canvas)] px-3 text-sm font-normal text-[var(--text-primary)]"
                          />
                        </label>
                        <label className="text-xs font-semibold text-[var(--text-secondary)]">
                          Tên khoa học
                          <input
                            type="text"
                            value={editSciName}
                            onChange={(e) => setEditSciName(e.target.value)}
                            className="mt-1 min-h-[40px] w-full rounded-xl border border-[var(--border-default)] bg-[var(--bg-canvas)] px-3 text-sm font-normal text-[var(--text-primary)]"
                          />
                        </label>
                        <label className="text-xs font-semibold text-[var(--text-secondary)]">
                          Trạng thái bảo tồn
                          <select
                            value={editStatus}
                            onChange={(e) => setEditStatus(e.target.value as ConservationStatus)}
                            className="mt-1 min-h-[40px] w-full rounded-xl border border-[var(--border-default)] bg-[var(--bg-canvas)] px-3 text-sm font-normal text-[var(--text-primary)]"
                          >
                            {CONSERVATION_OPTIONS.map((opt) => (
                              <option key={opt} value={opt}>
                                {opt}
                              </option>
                            ))}
                          </select>
                        </label>
                        <label className="text-xs font-semibold text-[var(--text-secondary)]">
                          Nhóm / Lớp (Class)
                          <input
                            type="text"
                            value={editClassVi}
                            onChange={(e) => setEditClassVi(e.target.value)}
                            className="mt-1 min-h-[40px] w-full rounded-xl border border-[var(--border-default)] bg-[var(--bg-canvas)] px-3 text-sm font-normal text-[var(--text-primary)]"
                          />
                        </label>
                        <label className="text-xs font-semibold text-[var(--text-secondary)]">
                          Môi trường sống
                          <input
                            type="text"
                            value={editHabitatVi}
                            onChange={(e) => setEditHabitatVi(e.target.value)}
                            className="mt-1 min-h-[40px] w-full rounded-xl border border-[var(--border-default)] bg-[var(--bg-canvas)] px-3 text-sm font-normal text-[var(--text-primary)]"
                          />
                        </label>
                      </div>

                      <div className="flex flex-wrap gap-5">
                        <label className="inline-flex cursor-pointer items-center gap-2 text-xs font-semibold">
                          <input
                            type="checkbox"
                            checked={editEndemic}
                            onChange={(e) => setEditEndemic(e.target.checked)}
                            className="h-4 w-4 accent-[var(--accent-primary)]"
                          />
                          <span>Đặc hữu / Nổi bật Việt Nam</span>
                        </label>
                        <label className="inline-flex cursor-pointer items-center gap-2 text-xs font-semibold">
                          <input
                            type="checkbox"
                            checked={editCurated}
                            onChange={(e) => setEditCurated(e.target.checked)}
                            className="h-4 w-4 accent-[var(--accent-primary)]"
                          />
                          <span>Đã biên tập thủ công (Curated)</span>
                        </label>
                      </div>

                      <label className="block text-xs font-semibold text-[var(--text-secondary)]">
                        Thức ăn / Tập tính
                        <input
                          type="text"
                          value={editDietVi}
                          onChange={(e) => setEditDietVi(e.target.value)}
                          className="mt-1 min-h-[40px] w-full rounded-xl border border-[var(--border-default)] bg-[var(--bg-canvas)] px-3 text-sm font-normal text-[var(--text-primary)]"
                        />
                      </label>

                      <label className="block text-xs font-semibold text-[var(--text-secondary)]">
                        Mô tả ngắn (Tiếng Việt)
                        <textarea
                          rows={3}
                          value={editDescVi}
                          onChange={(e) => setEditDescVi(e.target.value)}
                          className="mt-1 w-full rounded-xl border border-[var(--border-default)] bg-[var(--bg-canvas)] p-2.5 text-sm font-normal text-[var(--text-primary)]"
                        />
                      </label>

                      <label className="block text-xs font-semibold text-[var(--text-secondary)]">
                        Sự thật thú vị
                        <input
                          type="text"
                          value={editFunFactVi}
                          onChange={(e) => setEditFunFactVi(e.target.value)}
                          className="mt-1 min-h-[40px] w-full rounded-xl border border-[var(--border-default)] bg-[var(--bg-canvas)] px-3 text-sm font-normal text-[var(--text-primary)]"
                        />
                      </label>

                      <label className="block text-xs font-semibold text-[var(--text-secondary)]">
                        URL Ảnh chính (hoặc chọn trong Thư viện bên dưới)
                        <input
                          type="url"
                          value={editPrimaryImg}
                          onChange={(e) => setEditPrimaryImg(e.target.value)}
                          className="mt-1 min-h-[40px] w-full rounded-xl border border-[var(--border-default)] bg-[var(--bg-canvas)] px-3 font-mono text-xs font-normal text-[var(--text-primary)]"
                        />
                      </label>

                      <label className="block text-xs font-semibold text-[var(--text-secondary)]">
                        Tên vùng miền (mỗi dòng: Tên | north/central/south/standard)
                        <textarea
                          rows={3}
                          value={editAliasesText}
                          onChange={(e) => setEditAliasesText(e.target.value)}
                          placeholder="Cá quả | north&#10;Cá tràu | central"
                          className="mt-1 w-full rounded-xl border border-[var(--border-default)] bg-[var(--bg-canvas)] p-2.5 font-mono text-xs font-normal text-[var(--text-primary)]"
                        />
                      </label>

                      {/* Gallery chọn / ghim ảnh chính */}
                      {selectedDetail.media.filter((m) => m.media_type === "image").length > 0 && (
                        <div>
                          <p className="mb-2 text-xs font-semibold text-[var(--text-secondary)]">
                            Ảnh đã thu thập (
                            {selectedDetail.media.filter((m) => m.media_type === "image").length})
                          </p>
                          <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-3">
                            {selectedDetail.media
                              .filter((m) => m.media_type === "image")
                              .map((m) => {
                                const isPrimary = selectedDetail.primary_image_url === m.url;
                                return (
                                  <div
                                    key={m.id}
                                    className={`overflow-hidden rounded-xl border p-2 ${
                                      isPrimary
                                        ? "border-[var(--accent-primary)] bg-[var(--accent-primary-soft)]/25"
                                        : "border-[var(--border-default)]"
                                    }`}
                                  >
                                    {/* eslint-disable-next-line @next/next/no-img-element */}
                                    <img
                                      src={proxyImg(m.thumbnail_url || m.url)}
                                      alt={m.source_name}
                                      className="aspect-[16/10] w-full rounded-lg object-cover"
                                    />
                                    <div className="mt-2 flex items-center justify-between gap-1 text-[11px]">
                                      <span className="truncate font-mono text-[var(--text-muted)]">
                                        {m.source_name}
                                      </span>
                                      <button
                                        type="button"
                                        disabled={isPrimary || isSavingEdit}
                                        onClick={() => void handlePinMedia(m.id)}
                                        className="cursor-pointer rounded-md bg-[var(--bg-subtle)] px-2 py-1 font-semibold hover:bg-[var(--bg-hover)] disabled:opacity-50"
                                      >
                                        {isPrimary ? "Ảnh chính" : "Ghim chính"}
                                      </button>
                                    </div>
                                  </div>
                                );
                              })}
                          </div>
                        </div>
                      )}

                      <div className="flex justify-end pt-2">
                        <button
                          type="submit"
                          disabled={isSavingEdit}
                          className="inline-flex min-h-[44px] cursor-pointer items-center gap-2 rounded-xl bg-[var(--accent-primary-solid)] px-5 text-sm font-semibold text-[#FAF6EE] hover:bg-[var(--accent-primary-solid-hover)] disabled:opacity-60"
                        >
                          {isSavingEdit && (
                            <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                          )}
                          <span>Lưu thay đổi &amp; Xóa cache</span>
                        </button>
                      </div>
                    </form>
                  )}
                </div>
              </section>
            )}

            {/* TAB 3: THÊM LOÀI MỚI */}
            {activeTab === "create" && (
              <section className="mx-auto max-w-2xl rounded-2xl border border-[var(--border-default)] bg-[var(--bg-surface)] p-5 sm:p-6">
                <h2 className="font-serif text-xl font-bold">Thêm loài vật đặc hữu Việt Nam</h2>
                <p className="mt-1 text-xs text-[var(--text-secondary)]">
                  Tạo nhanh bản ghi chuẩn cho các loài quý hiếm, hệ thống tự sinh slug và alias.
                </p>

                <form onSubmit={(e) => void handleCreateAnimal(e)} className="mt-4 space-y-3">
                  <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                    <label className="text-xs font-semibold text-[var(--text-secondary)]">
                      Tên tiếng Việt *
                      <input
                        type="text"
                        required
                        value={createNameVi}
                        onChange={(e) => setCreateNameVi(e.target.value)}
                        placeholder="Voọc Cát Bà"
                        className="mt-1 min-h-[40px] w-full rounded-xl border border-[var(--border-default)] bg-[var(--bg-canvas)] px-3 text-sm font-normal text-[var(--text-primary)]"
                      />
                    </label>
                    <label className="text-xs font-semibold text-[var(--text-secondary)]">
                      Tên tiếng Anh
                      <input
                        type="text"
                        value={createNameEn}
                        onChange={(e) => setCreateNameEn(e.target.value)}
                        placeholder="Cat Ba langur"
                        className="mt-1 min-h-[40px] w-full rounded-xl border border-[var(--border-default)] bg-[var(--bg-canvas)] px-3 text-sm font-normal text-[var(--text-primary)]"
                      />
                    </label>
                    <label className="text-xs font-semibold text-[var(--text-secondary)]">
                      Tên khoa học
                      <input
                        type="text"
                        value={createSciName}
                        onChange={(e) => setCreateSciName(e.target.value)}
                        placeholder="Trachypithecus poliocephalus"
                        className="mt-1 min-h-[40px] w-full rounded-xl border border-[var(--border-default)] bg-[var(--bg-canvas)] px-3 text-sm font-normal text-[var(--text-primary)]"
                      />
                    </label>
                    <label className="text-xs font-semibold text-[var(--text-secondary)]">
                      Mức độ bảo tồn
                      <select
                        value={createStatus}
                        onChange={(e) => setCreateStatus(e.target.value as ConservationStatus)}
                        className="mt-1 min-h-[40px] w-full rounded-xl border border-[var(--border-default)] bg-[var(--bg-canvas)] px-3 text-sm font-normal text-[var(--text-primary)]"
                      >
                        {CONSERVATION_OPTIONS.map((opt) => (
                          <option key={opt} value={opt}>
                            {opt}
                          </option>
                        ))}
                      </select>
                    </label>
                    <label className="text-xs font-semibold text-[var(--text-secondary)]">
                      Môi trường sống
                      <input
                        type="text"
                        value={createHabitatVi}
                        onChange={(e) => setCreateHabitatVi(e.target.value)}
                        className="mt-1 min-h-[40px] w-full rounded-xl border border-[var(--border-default)] bg-[var(--bg-canvas)] px-3 text-sm font-normal text-[var(--text-primary)]"
                      />
                    </label>
                    <label className="text-xs font-semibold text-[var(--text-secondary)]">
                      Thức ăn
                      <input
                        type="text"
                        value={createDietVi}
                        onChange={(e) => setCreateDietVi(e.target.value)}
                        className="mt-1 min-h-[40px] w-full rounded-xl border border-[var(--border-default)] bg-[var(--bg-canvas)] px-3 text-sm font-normal text-[var(--text-primary)]"
                      />
                    </label>
                  </div>

                  <label className="inline-flex cursor-pointer items-center gap-2 text-xs font-semibold">
                    <input
                      type="checkbox"
                      checked={createEndemic}
                      onChange={(e) => setCreateEndemic(e.target.checked)}
                      className="h-4 w-4 accent-[var(--accent-primary)]"
                    />
                    <span>Đánh dấu loài đặc hữu Việt Nam</span>
                  </label>

                  <label className="block text-xs font-semibold text-[var(--text-secondary)]">
                    URL ảnh chính (Wikimedia / iNaturalist / R2)
                    <input
                      type="url"
                      value={createImgUrl}
                      onChange={(e) => setCreateImgUrl(e.target.value)}
                      className="mt-1 min-h-[40px] w-full rounded-xl border border-[var(--border-default)] bg-[var(--bg-canvas)] px-3 font-mono text-xs font-normal text-[var(--text-primary)]"
                    />
                  </label>

                  <label className="block text-xs font-semibold text-[var(--text-secondary)]">
                    Mô tả ngắn
                    <textarea
                      rows={3}
                      value={createDescVi}
                      onChange={(e) => setCreateDescVi(e.target.value)}
                      className="mt-1 w-full rounded-xl border border-[var(--border-default)] bg-[var(--bg-canvas)] p-2.5 text-sm font-normal text-[var(--text-primary)]"
                    />
                  </label>

                  <label className="block text-xs font-semibold text-[var(--text-secondary)]">
                    Sự thật thú vị
                    <input
                      type="text"
                      value={createFunFactVi}
                      onChange={(e) => setCreateFunFactVi(e.target.value)}
                      className="mt-1 min-h-[40px] w-full rounded-xl border border-[var(--border-default)] bg-[var(--bg-canvas)] px-3 text-sm font-normal text-[var(--text-primary)]"
                    />
                  </label>

                  <label className="block text-xs font-semibold text-[var(--text-secondary)]">
                    Tên vùng miền (mỗi dòng: Tên | north/central/south/standard)
                    <textarea
                      rows={2}
                      value={createAliasesText}
                      onChange={(e) => setCreateAliasesText(e.target.value)}
                      className="mt-1 w-full rounded-xl border border-[var(--border-default)] bg-[var(--bg-canvas)] p-2.5 font-mono text-xs font-normal text-[var(--text-primary)]"
                    />
                  </label>

                  <div className="flex justify-end pt-2">
                    <button
                      type="submit"
                      disabled={isCreating || !createNameVi.trim()}
                      className="inline-flex min-h-[44px] cursor-pointer items-center gap-2 rounded-xl bg-[var(--accent-primary-solid)] px-5 text-sm font-semibold text-[#FAF6EE] hover:bg-[var(--accent-primary-solid-hover)] disabled:opacity-60"
                    >
                      {isCreating && (
                        <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                      )}
                      <span>Tạo loài mới</span>
                    </button>
                  </div>
                </form>
              </section>
            )}
          </div>
        )}
      </main>
    </div>
  );
}
