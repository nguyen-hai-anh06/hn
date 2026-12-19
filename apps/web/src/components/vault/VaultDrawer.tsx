"use client";

import { History, PawPrint, Search, Star, Trash2, X } from "lucide-react";
import React, { useEffect, useMemo, useState } from "react";
import type { VaultItem } from "@/hooks/useLocalVault";
import { toProxyImageUrl } from "@/lib/media-proxy";

export type VaultTab = "history" | "favorites";

interface VaultDrawerProps {
  isOpen: boolean;
  activeTab: VaultTab;
  onTabChange: (tab: VaultTab) => void;
  history: VaultItem[];
  favorites: VaultItem[];
  onClose: () => void;
  onSelectAnimal: (slug: string, nameVi: string) => void;
  onRemoveHistory: (slug: string) => void;
  onRemoveFavorite: (slug: string) => void;
  onClearHistory: () => void;
}

function foldVi(input: string): string {
  return input
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/đ/g, "d")
    .replace(/Đ/g, "D")
    .toLowerCase();
}

export function formatRelativeTimeVi(timestampMs: number, nowMs = Date.now()): string {
  const diffSec = Math.max(0, Math.floor((nowMs - timestampMs) / 1000));
  if (diffSec < 60) return "vừa xong";
  const diffMin = Math.floor(diffSec / 60);
  if (diffMin < 60) return `${diffMin} phút trước`;
  const diffHours = Math.floor(diffMin / 60);
  if (diffHours < 24) return `${diffHours} giờ trước`;
  const diffDays = Math.floor(diffHours / 24);
  if (diffDays < 30) return `${diffDays} ngày trước`;
  const diffMonths = Math.floor(diffDays / 30);
  return `${diffMonths} tháng trước`;
}

function VaultThumbnail({ src, alt }: { src: string | null; alt: string }) {
  const [failed, setFailed] = useState(false);
  const proxiedSrc = toProxyImageUrl(src);

  if (!proxiedSrc || failed) {
    return (
      <span className="flex h-12 w-12 shrink-0 items-center justify-center rounded-xl bg-[var(--bg-subtle)] text-[var(--text-muted)]">
        <PawPrint className="h-5 w-5" aria-hidden="true" />
      </span>
    );
  }

  return (
    // eslint-disable-next-line @next/next/no-img-element
    <img
      src={proxiedSrc}
      alt={alt}
      width={48}
      height={48}
      onError={() => setFailed(true)}
      className="h-12 w-12 shrink-0 rounded-xl bg-[var(--bg-subtle)] object-cover"
    />
  );
}

export function VaultDrawer({
  isOpen,
  activeTab,
  onTabChange,
  history,
  favorites,
  onClose,
  onSelectAnimal,
  onRemoveHistory,
  onRemoveFavorite,
  onClearHistory,
}: VaultDrawerProps) {
  const [filterText, setFilterText] = useState("");
  const [confirmClear, setConfirmClear] = useState(false);

  useEffect(() => {
    setFilterText("");
    setConfirmClear(false);
  }, [activeTab, isOpen]);

  useEffect(() => {
    if (!confirmClear) return;
    const timer = setTimeout(() => setConfirmClear(false), 4000);
    return () => clearTimeout(timer);
  }, [confirmClear]);

  useEffect(() => {
    if (!isOpen) return;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      document.body.style.overflow = prevOverflow;
    };
  }, [isOpen]);

  const currentList = activeTab === "history" ? history : favorites;
  const showFilter = currentList.length >= 6;

  const filteredList = useMemo(() => {
    const q = foldVi(filterText.trim());
    if (!q) return currentList;
    return currentList.filter((item) => {
      const hay = foldVi(
        `${item.canonical_name_vi} ${item.english_name ?? ""} ${item.scientific_name ?? ""}`
      );
      return hay.includes(q);
    });
  }, [currentList, filterText]);

  if (!isOpen) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-end justify-end bg-black/45 backdrop-blur-[2px] md:items-stretch"
      onClick={onClose}
    >
      <aside
        role="dialog"
        aria-modal="true"
        aria-label="Lịch sử tra cứu và loài vật đã lưu"
        onClick={(e) => e.stopPropagation()}
        className="flex h-[80vh] w-full flex-col rounded-t-3xl border-t border-[var(--border-default)] bg-[var(--bg-surface)] shadow-2xl md:h-full md:max-w-md md:rounded-none md:border-t-0 md:border-l"
      >
        {/* Thanh kéo trên Mobile */}
        <div className="flex justify-center pt-2.5 pb-1 md:hidden" aria-hidden="true">
          <span className="h-1 w-10 rounded-full bg-[var(--border-strong)]" />
        </div>

        {/* Header & 2 Tabs */}
        <div className="flex items-center justify-between border-b border-[var(--border-default)] px-4 py-3 sm:px-5">
          <div role="tablist" aria-label="Danh sách lưu trữ" className="flex items-center gap-1.5">
            <button
              type="button"
              role="tab"
              aria-selected={activeTab === "history"}
              onClick={() => onTabChange("history")}
              className={`inline-flex min-h-[40px] cursor-pointer items-center gap-1.5 rounded-full px-3.5 text-sm font-medium transition-colors ${
                activeTab === "history"
                  ? "bg-[var(--accent-primary-soft)] font-semibold text-[var(--accent-primary-text)]"
                  : "text-[var(--text-secondary)] hover:bg-[var(--bg-hover)]"
              }`}
            >
              <History className="h-4 w-4" aria-hidden="true" />
              <span>Lịch sử ({history.length})</span>
            </button>

            <button
              type="button"
              role="tab"
              aria-selected={activeTab === "favorites"}
              onClick={() => onTabChange("favorites")}
              className={`inline-flex min-h-[40px] cursor-pointer items-center gap-1.5 rounded-full px-3.5 text-sm font-medium transition-colors ${
                activeTab === "favorites"
                  ? "bg-[var(--accent-gold-soft)] font-semibold text-[var(--accent-gold-text)]"
                  : "text-[var(--text-secondary)] hover:bg-[var(--bg-hover)]"
              }`}
            >
              <Star className="h-4 w-4" aria-hidden="true" />
              <span>Đã lưu ({favorites.length})</span>
            </button>
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label="Đóng ngăn kéo lịch sử và đã lưu"
            className="inline-flex h-10 w-10 cursor-pointer items-center justify-center rounded-full text-[var(--text-secondary)] transition-colors hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)]"
          >
            <X className="h-5 w-5" aria-hidden="true" />
          </button>
        </div>

        {/* Ô lọc nhanh khi danh sách >= 6 mục */}
        {showFilter && (
          <div className="border-b border-[var(--border-default)] px-4 py-2.5 sm:px-5">
            <div className="relative">
              <Search
                className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-[var(--text-muted)]"
                aria-hidden="true"
              />
              <input
                type="search"
                value={filterText}
                onChange={(e) => setFilterText(e.target.value)}
                placeholder="Lọc nhanh theo tên loài..."
                aria-label="Lọc danh sách loài vật"
                className="w-full rounded-xl border border-[var(--border-default)] bg-[var(--bg-subtle)]/60 py-2 pr-3 pl-9 text-sm text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:border-[var(--border-strong)] focus:outline-none"
              />
            </div>
          </div>
        )}

        {/* Danh sách mục */}
        <div className="flex-1 overflow-y-auto p-3 sm:p-4">
          {currentList.length === 0 ? (
            <div className="flex h-full flex-col items-center justify-center py-10 text-center">
              <div className="flex h-12 w-12 items-center justify-center rounded-full bg-[var(--bg-subtle)] text-[var(--text-muted)]">
                {activeTab === "history" ? (
                  <History className="h-6 w-6" aria-hidden="true" />
                ) : (
                  <Star className="h-6 w-6" aria-hidden="true" />
                )}
              </div>
              <p className="mt-3 text-sm font-semibold text-[var(--text-primary)]">
                {activeTab === "history" ? "Chưa có lịch sử tra cứu" : "Chưa lưu loài vật nào"}
              </p>
              <p className="mt-1 max-w-xs text-xs leading-relaxed text-[var(--text-muted)]">
                {activeTab === "history"
                  ? "Các loài vật bạn tra cứu sẽ tự động được ghi nhớ tại đây ngay trên thiết bị."
                  : "Bấm biểu tượng ngôi sao (★) ở góc thẻ kết quả để lưu các loài yêu thích."}
              </p>
            </div>
          ) : filteredList.length === 0 ? (
            <p className="py-8 text-center text-sm text-[var(--text-muted)]">
              Không tìm thấy loài phù hợp với &ldquo;{filterText}&rdquo;.
            </p>
          ) : (
            <ul className="space-y-1.5">
              {filteredList.map((item) => (
                <li
                  key={item.slug}
                  className="group flex items-center gap-2 rounded-xl border border-transparent p-1.5 transition-colors hover:border-[var(--border-default)] hover:bg-[var(--bg-subtle)]/70"
                >
                  <button
                    type="button"
                    onClick={() => {
                      onSelectAnimal(item.slug, item.canonical_name_vi);
                      onClose();
                    }}
                    className="flex min-w-0 flex-1 cursor-pointer items-center gap-3 text-left"
                  >
                    <VaultThumbnail src={item.thumbnail_url} alt={item.canonical_name_vi} />
                    <div className="min-w-0 flex-1">
                      <div className="truncate text-sm font-semibold text-[var(--text-primary)]">
                        {item.canonical_name_vi}
                      </div>
                      <div className="truncate text-xs text-[var(--text-secondary)]">
                        {item.english_name || item.scientific_name || "Động vật"}
                      </div>
                      <div className="mt-0.5 text-[11px] text-[var(--text-muted)]">
                        {formatRelativeTimeVi(item.saved_at)}
                      </div>
                    </div>
                  </button>

                  <button
                    type="button"
                    onClick={() =>
                      activeTab === "history"
                        ? onRemoveHistory(item.slug)
                        : onRemoveFavorite(item.slug)
                    }
                    aria-label={
                      activeTab === "history"
                        ? `Xóa ${item.canonical_name_vi} khỏi lịch sử`
                        : `Bỏ lưu ${item.canonical_name_vi}`
                    }
                    className="inline-flex h-10 w-10 shrink-0 cursor-pointer items-center justify-center rounded-full text-[var(--text-muted)] transition-colors hover:bg-[var(--bg-hover)] hover:text-[var(--accent-primary)]"
                  >
                    <X className="h-4 w-4" aria-hidden="true" />
                  </button>
                </li>
              ))}
            </ul>
          )}
        </div>

        {/* Chân ngăn kéo: Xóa toàn bộ lịch sử có xác nhận inline */}
        {activeTab === "history" && history.length > 0 && (
          <div className="border-t border-[var(--border-default)] px-4 py-3 sm:px-5">
            <button
              type="button"
              onClick={() => {
                if (!confirmClear) {
                  setConfirmClear(true);
                  return;
                }
                onClearHistory();
                setConfirmClear(false);
              }}
              className={`inline-flex min-h-[42px] w-full cursor-pointer items-center justify-center gap-2 rounded-xl border text-xs font-semibold transition-colors ${
                confirmClear
                  ? "border-[var(--accent-primary)] bg-[var(--accent-primary-soft)] text-[var(--accent-primary-text)]"
                  : "border-[var(--border-default)] bg-[var(--bg-subtle)] text-[var(--text-secondary)] hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)]"
              }`}
            >
              <Trash2 className="h-4 w-4" aria-hidden="true" />
              <span>
                {confirmClear ? "Bấm lần nữa để xác nhận xóa tất cả" : "Xóa toàn bộ lịch sử"}
              </span>
            </button>
          </div>
        )}
      </aside>
    </div>
  );
}
