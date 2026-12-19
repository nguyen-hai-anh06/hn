"use client";

import { Check, Copy, Download, FileText, Link2, Loader2, X } from "lucide-react";
import { useEffect, useState } from "react";
import { canvasToPngBlob, renderAnimalPostcardCanvas } from "@/lib/share-card";
import type { AnimalDetail } from "@/types/animal";

interface ShareModalProps {
  isOpen: boolean;
  animal: AnimalDetail | null;
  onClose: () => void;
}

async function copyToClipboard(text: string): Promise<boolean> {
  if (typeof navigator !== "undefined" && navigator.clipboard?.writeText) {
    try {
      await navigator.clipboard.writeText(text);
      return true;
    } catch {
      // Fallback sang execCommand
    }
  }
  try {
    const area = document.createElement("textarea");
    area.value = text;
    area.style.position = "fixed";
    area.style.opacity = "0";
    document.body.appendChild(area);
    area.focus();
    area.select();
    const ok = document.execCommand("copy");
    document.body.removeChild(area);
    return ok;
  } catch {
    return false;
  }
}

export function ShareModal({ isOpen, animal, onClose }: ShareModalProps) {
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [pngBlob, setPngBlob] = useState<Blob | null>(null);
  const [isGenerating, setIsGenerating] = useState(false);
  const [toastMessage, setToastMessage] = useState<string | null>(null);

  useEffect(() => {
    if (!isOpen || !animal) {
      setPreviewUrl(null);
      setPngBlob(null);
      setToastMessage(null);
      return;
    }

    let cancelled = false;
    setIsGenerating(true);

    void renderAnimalPostcardCanvas(animal)
      .then(async (canvas) => {
        if (cancelled) return;
        const dataUrl = canvas.toDataURL("image/png");
        setPreviewUrl(dataUrl);
        const blob = await canvasToPngBlob(canvas);
        if (!cancelled) {
          setPngBlob(blob);
        }
      })
      .catch(() => {
        if (!cancelled) {
          setPreviewUrl(null);
          setPngBlob(null);
        }
      })
      .finally(() => {
        if (!cancelled) setIsGenerating(false);
      });

    return () => {
      cancelled = true;
    };
  }, [isOpen, animal]);

  useEffect(() => {
    if (!toastMessage) return;
    const timer = setTimeout(() => setToastMessage(null), 2600);
    return () => clearTimeout(timer);
  }, [toastMessage]);

  useEffect(() => {
    if (!isOpen) return;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      document.body.style.overflow = prevOverflow;
    };
  }, [isOpen]);

  if (!isOpen || !animal) return null;

  const shareUrl =
    typeof window !== "undefined"
      ? `${window.location.origin}/animal/${animal.slug}`
      : `/animal/${animal.slug}`;

  const handleCopyLink = async () => {
    const ok = await copyToClipboard(shareUrl);
    setToastMessage(ok ? "Đã sao chép liên kết chia sẻ!" : "Không thể sao chép liên kết.");
  };

  const handleCopyText = async () => {
    const header = [animal.canonical_name_vi, animal.english_name, animal.scientific_name]
      .filter(Boolean)
      .join(" · ");
    const summary = [header, animal.short_description_vi, shareUrl].filter(Boolean).join("\n");
    const ok = await copyToClipboard(summary);
    setToastMessage(ok ? "Đã sao chép mô tả loài vật!" : "Không thể sao chép mô tả.");
  };

  const handleDownloadPng = async () => {
    try {
      let blob = pngBlob;
      if (!blob) {
        const canvas = await renderAnimalPostcardCanvas(animal);
        blob = await canvasToPngBlob(canvas);
      }
      const objectUrl = URL.createObjectURL(blob);
      const anchor = document.createElement("a");
      anchor.href = objectUrl;
      anchor.download = `hn-${animal.slug}.png`;
      document.body.appendChild(anchor);
      anchor.click();
      document.body.removeChild(anchor);
      setTimeout(() => URL.revokeObjectURL(objectUrl), 1000);
      setToastMessage("Đã tải ảnh Bưu thiếp PNG!");
    } catch {
      setToastMessage("Không thể tạo tệp PNG lúc này.");
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4 backdrop-blur-xs"
      onClick={onClose}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label={`Chia sẻ ${animal.canonical_name_vi}`}
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-xl rounded-2xl border border-[var(--border-default)] bg-[var(--bg-surface)] p-5 shadow-2xl sm:p-6"
      >
        <div className="flex items-center justify-between gap-3">
          <div>
            <h2 className="font-serif text-xl font-bold text-[var(--text-primary)]">
              Chia sẻ Bưu thiếp hn
            </h2>
            <p className="mt-0.5 text-xs text-[var(--text-secondary)]">
              Gửi liên kết, mô tả hoặc tải ảnh bưu thiếp của {animal.canonical_name_vi}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Đóng hộp thoại chia sẻ"
            className="inline-flex h-10 w-10 cursor-pointer items-center justify-center rounded-full text-[var(--text-secondary)] transition-colors hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)]"
          >
            <X className="h-5 w-5" aria-hidden="true" />
          </button>
        </div>

        {/* Xem trước Bưu thiếp */}
        <div className="mt-4 overflow-hidden rounded-xl border border-[var(--border-default)] bg-[var(--bg-subtle)]">
          {isGenerating ? (
            <div className="flex aspect-[5/3] w-full flex-col items-center justify-center gap-2 text-xs text-[var(--text-muted)]">
              <Loader2 className="h-5 w-5 animate-spin text-[var(--accent-primary)]" />
              <span>Đang dựng Bưu thiếp Giấy Dó...</span>
            </div>
          ) : previewUrl ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img
              src={previewUrl}
              alt={`Bưu thiếp hn của ${animal.canonical_name_vi}`}
              className="aspect-[5/3] w-full object-contain"
            />
          ) : (
            <div className="flex aspect-[5/3] w-full items-center justify-center p-4 text-center text-xs text-[var(--text-muted)]">
              Xem trước bưu thiếp cho {animal.canonical_name_vi}.
            </div>
          )}
        </div>

        {/* Đường dẫn cố định */}
        <div className="mt-3 flex items-center gap-2 rounded-xl border border-[var(--border-default)] bg-[var(--bg-subtle)]/60 px-3 py-2 text-xs text-[var(--text-secondary)]">
          <Link2 className="h-3.5 w-3.5 shrink-0 text-[var(--text-muted)]" aria-hidden="true" />
          <span className="truncate font-mono">{shareUrl}</span>
        </div>

        {/* 3 nút hành động tức thì */}
        <div className="mt-4 grid grid-cols-1 gap-2 sm:grid-cols-3">
          <button
            type="button"
            onClick={() => void handleCopyLink()}
            className="inline-flex min-h-[44px] cursor-pointer items-center justify-center gap-1.5 rounded-xl border border-[var(--border-default)] bg-[var(--bg-subtle)] px-3 text-xs font-semibold text-[var(--text-primary)] transition-colors hover:border-[var(--border-strong)] hover:bg-[var(--bg-hover)]"
          >
            <Copy className="h-4 w-4 text-[var(--accent-primary)]" aria-hidden="true" />
            <span>Sao chép liên kết</span>
          </button>

          <button
            type="button"
            onClick={() => void handleCopyText()}
            className="inline-flex min-h-[44px] cursor-pointer items-center justify-center gap-1.5 rounded-xl border border-[var(--border-default)] bg-[var(--bg-subtle)] px-3 text-xs font-semibold text-[var(--text-primary)] transition-colors hover:border-[var(--border-strong)] hover:bg-[var(--bg-hover)]"
          >
            <FileText className="h-4 w-4 text-[var(--accent-secondary)]" aria-hidden="true" />
            <span>Sao chép mô tả</span>
          </button>

          <button
            type="button"
            onClick={() => void handleDownloadPng()}
            className="inline-flex min-h-[44px] cursor-pointer items-center justify-center gap-1.5 rounded-xl bg-[var(--accent-primary-solid)] px-3 text-xs font-semibold text-[#FAF6EE] transition-colors hover:bg-[var(--accent-primary-solid-hover)]"
          >
            <Download className="h-4 w-4" aria-hidden="true" />
            <span>Tải Bưu thiếp PNG</span>
          </button>
        </div>

        {toastMessage && (
          <div
            role="status"
            aria-live="polite"
            className="mt-3 flex items-center justify-center gap-1.5 rounded-xl bg-[var(--accent-secondary-soft)] px-3 py-2 text-xs font-semibold text-[var(--badge-endemic-text)]"
          >
            <Check className="h-4 w-4 shrink-0" aria-hidden="true" />
            <span>{toastMessage}</span>
          </div>
        )}
      </div>
    </div>
  );
}
