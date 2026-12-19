"use client";

import { AlertCircle, Compass, Dices, Flag, Leaf, RefreshCw, Share2, Star } from "lucide-react";
import { EmptyStateIllustration } from "@/components/brand/EmptyStateIllustration";
import { AnimalGallery } from "@/components/result/AnimalGallery";
import { AnimalInfoSection } from "@/components/result/AnimalInfoSection";
import type { InputMethod, LookupResponse } from "@/types/animal";

interface ResultPanelProps {
  result: LookupResponse | null;
  isLoading: boolean;
  isSlowLoading: boolean;
  errorMessage: string | null;
  onRandom: () => void;
  onRetry: () => void;
  onSelectSuggestion: (name: string, method: InputMethod) => void;
  audioSlot?: React.ReactNode;
  isFavorite?: boolean;
  isOfflineResult?: boolean;
  onToggleFavorite?: () => void;
  onOpenShare?: () => void;
  onOpenReport?: () => void;
}

export function ResultPanel({
  result,
  isLoading,
  isSlowLoading,
  errorMessage,
  onRandom,
  onRetry,
  onSelectSuggestion,
  audioSlot,
  isFavorite = false,
  isOfflineResult = false,
  onToggleFavorite,
  onOpenShare,
  onOpenReport,
}: ResultPanelProps) {
  const animal = result?.animal ?? null;

  return (
    <section
      aria-label="Khung kết quả hình ảnh và mô tả"
      aria-live="polite"
      className="flex min-h-[420px] flex-col rounded-2xl border border-[var(--border-default)] bg-[var(--bg-surface)] shadow-sm"
    >
      {/* Thanh tiêu đề khung kết quả */}
      <div className="flex items-center justify-between gap-2 border-b border-[var(--border-default)] px-4 py-2.5 sm:px-5">
        <div className="flex min-w-0 items-center gap-2 text-[13px] font-semibold text-[var(--text-secondary)]">
          <span className="truncate">Hình ảnh &amp; Mô tả (Tiếng Việt)</span>
          {result?.cache_hit && !isOfflineResult && (
            <span className="shrink-0 whitespace-nowrap rounded-md bg-[var(--bg-subtle)] px-1.5 py-0.5 font-mono text-[10px] font-medium text-[var(--text-muted)]">
              Tức thì
            </span>
          )}
          {isOfflineResult && (
            <span className="shrink-0 whitespace-nowrap rounded-md bg-[var(--accent-secondary-soft)] px-1.5 py-0.5 font-mono text-[10px] font-semibold text-[var(--badge-endemic-text)]">
              Ngoại tuyến
            </span>
          )}
        </div>

        {animal && (
          <div className="flex items-center gap-1">
            <button
              type="button"
              onClick={onToggleFavorite}
              aria-label={isFavorite ? "Bỏ lưu loài vật này" : "Lưu loài vật yêu thích"}
              title={isFavorite ? "Bỏ khỏi Đã lưu" : "Lưu vào Yêu thích"}
              className="inline-flex h-10 w-10 cursor-pointer items-center justify-center rounded-full text-[var(--text-secondary)] transition-colors hover:bg-[var(--bg-hover)]"
            >
              <Star
                className={`h-4 w-4 ${
                  isFavorite ? "fill-[var(--accent-gold)] text-[var(--accent-gold)]" : ""
                }`}
                aria-hidden="true"
              />
            </button>

            <button
              type="button"
              onClick={onOpenShare}
              aria-label="Chia sẻ loài vật"
              title="Chia sẻ liên kết hoặc bưu thiếp"
              className="inline-flex h-10 w-10 cursor-pointer items-center justify-center rounded-full text-[var(--text-secondary)] transition-colors hover:bg-[var(--bg-hover)]"
            >
              <Share2 className="h-4 w-4" aria-hidden="true" />
            </button>
          </div>
        )}
      </div>

      {/* Nội dung 7 trạng thái */}
      <div className="flex flex-1 flex-col p-4 sm:p-5">
        {/* Trạng thái 2: Loading Skeleton (giữ nguyên tỷ lệ 16:10 chống CLS) */}
        {isLoading && (
          <div className="space-y-4">
            <div className="hn-skeleton aspect-[16/10] w-full rounded-xl" />
            <div className="space-y-2">
              <div className="hn-skeleton h-8 w-2/5 rounded-lg" />
              <div className="hn-skeleton h-4 w-1/3 rounded-md" />
            </div>
            <div className="space-y-2 pt-1">
              <div className="hn-skeleton h-4 w-full rounded-md" />
              <div className="hn-skeleton h-4 w-11/12 rounded-md" />
              <div className="hn-skeleton h-4 w-4/5 rounded-md" />
            </div>
            <div className="grid grid-cols-2 gap-2 pt-1">
              <div className="hn-skeleton h-12 rounded-xl" />
              <div className="hn-skeleton h-12 rounded-xl" />
              <div className="hn-skeleton h-12 rounded-xl" />
              <div className="hn-skeleton h-12 rounded-xl" />
            </div>
            {isSlowLoading && (
              <p className="text-center text-xs font-medium text-[var(--text-secondary)]">
                Đang tìm ảnh thực tế và tóm tắt thông tin...
              </p>
            )}
          </div>
        )}

        {/* Trạng thái 7B: Lỗi mạng / Rate Limit */}
        {!isLoading && errorMessage && (
          <div className="flex flex-1 flex-col items-center justify-center py-8 text-center">
            <div className="flex h-12 w-12 items-center justify-center rounded-full bg-[var(--accent-primary-soft)] text-[var(--accent-primary-text)]">
              <AlertCircle className="h-6 w-6" aria-hidden="true" />
            </div>
            <p className="mt-3 max-w-md text-sm leading-relaxed font-medium text-[var(--text-primary)]">
              {errorMessage}
            </p>
            <button
              type="button"
              onClick={onRetry}
              className="mt-4 inline-flex min-h-[44px] cursor-pointer items-center gap-2 rounded-full border border-[var(--border-strong)] bg-[var(--bg-subtle)] px-5 text-sm font-semibold text-[var(--text-primary)] transition-colors hover:bg-[var(--bg-hover)]"
            >
              <RefreshCw className="h-4 w-4" aria-hidden="true" />
              <span>Thử lại</span>
            </button>
          </div>
        )}

        {/* Trạng thái 7A: Không phải loài vật (non_animal) */}
        {!isLoading && !errorMessage && result?.result_type === "non_animal" && (
          <div className="hn-fade-in flex flex-1 flex-col items-center justify-center py-6 text-center">
            <div className="flex h-14 w-14 items-center justify-center rounded-full bg-[var(--accent-secondary-soft)] text-[var(--accent-secondary)]">
              <Leaf className="h-7 w-7" aria-hidden="true" />
            </div>
            <h2 className="mt-4 font-serif text-xl font-bold text-[var(--text-primary)]">
              Chưa phải tên một loài vật
            </h2>
            <p className="mt-2 max-w-md text-sm leading-relaxed text-[var(--text-secondary)]">
              {result.message_vi ||
                `"${result.query}" không phải là tên một loài vật. Bạn thử nhập tên loài vật khác nhé!`}
            </p>

            {result.suggestions && result.suggestions.length > 0 && (
              <div className="mt-5">
                <p className="mb-2.5 text-xs font-semibold tracking-wide text-[var(--text-muted)] uppercase">
                  Gợi ý thử tra ngay
                </p>
                <div className="flex flex-wrap justify-center gap-2">
                  {result.suggestions.map((item) => (
                    <button
                      key={item.slug}
                      type="button"
                      onClick={() => onSelectSuggestion(item.canonical_name_vi, "chip")}
                      className="inline-flex min-h-[38px] cursor-pointer items-center rounded-full border border-[var(--border-default)] bg-[var(--bg-subtle)] px-4 text-sm font-medium text-[var(--text-primary)] transition-colors hover:border-[var(--border-strong)] hover:bg-[var(--bg-hover)]"
                    >
                      {item.canonical_name_vi}
                    </button>
                  ))}
                </div>
              </div>
            )}
          </div>
        )}

        {/* Trạng thái 3, 4, 5, 6: Hiển thị đầy đủ loài vật */}
        {!isLoading && !errorMessage && animal && (
          <div className="hn-fade-in">
            <AnimalGallery
              images={animal.images}
              animalName={animal.canonical_name_vi}
              scientificName={animal.scientific_name}
            />

            <AnimalInfoSection animal={animal} audioSlot={audioSlot} />

            {/* Trạng thái 6: Nhóm loài chung -> Chip loài cụ thể */}
            {animal.entity_type === "generic_group" && animal.disambiguation_chips.length > 0 && (
              <div className="mt-5 rounded-xl border border-[var(--accent-secondary)]/25 bg-[var(--accent-secondary-soft)]/55 p-4">
                <div className="flex items-center gap-1.5 text-xs font-bold tracking-wide text-[var(--accent-secondary-text)] uppercase">
                  <Compass className="h-4 w-4 shrink-0" aria-hidden="true" />
                  <span>Bạn muốn xem loài cụ thể nào?</span>
                </div>
                <div className="mt-2.5 flex flex-wrap gap-2">
                  {animal.disambiguation_chips.map((chip) => (
                    <button
                      key={chip.slug}
                      type="button"
                      onClick={() => onSelectSuggestion(chip.canonical_name_vi, "chip")}
                      className="inline-flex min-h-[38px] cursor-pointer items-center rounded-full border border-[var(--accent-secondary)]/30 bg-[var(--bg-surface)] px-3.5 text-sm font-medium text-[var(--text-primary)] transition-colors hover:border-[var(--accent-secondary)] hover:bg-[var(--accent-secondary-soft)]"
                    >
                      {chip.canonical_name_vi}
                    </button>
                  ))}
                </div>
              </div>
            )}

            {onOpenReport && (
              <div className="mt-4 flex justify-end border-t border-[var(--border-default)]/70 pt-3">
                <button
                  type="button"
                  onClick={onOpenReport}
                  className="inline-flex min-h-[36px] cursor-pointer items-center gap-1.5 rounded-full px-3 text-xs font-medium text-[var(--text-muted)] transition-colors hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)]"
                >
                  <Flag className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>Báo lỗi ảnh / thông tin</span>
                </button>
              </div>
            )}
          </div>
        )}

        {/* Trạng thái 1: Empty State */}
        {!isLoading && !errorMessage && !result && (
          <div className="flex flex-1 flex-col items-center justify-center py-8 text-center">
            <EmptyStateIllustration />
            <h2 className="mt-3 font-serif text-xl font-bold text-[var(--text-primary)] sm:text-2xl">
              Muôn loài hiện ra ngay trước mắt
            </h2>
            <p className="mt-2 max-w-md text-sm leading-relaxed text-[var(--text-secondary)]">
              Nhập tên một loài vật bằng Tiếng Việt (kể cả tên vùng miền) hoặc Tiếng Anh để xem ảnh
              thực tế và thông tin ngắn gọn.
            </p>
            <button
              type="button"
              onClick={onRandom}
              className="mt-5 inline-flex min-h-[44px] cursor-pointer items-center gap-2 rounded-full bg-[var(--accent-primary-solid)] px-5 text-sm font-semibold text-[#FAF6EE] shadow-xs transition-colors hover:bg-[var(--accent-primary-solid-hover)]"
            >
              <Dices className="h-4 w-4" aria-hidden="true" />
              <span>Khám phá một loài ngẫu nhiên</span>
            </button>
          </div>
        )}
      </div>
    </section>
  );
}
