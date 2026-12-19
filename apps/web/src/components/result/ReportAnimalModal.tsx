"use client";

import { CheckCircle2, Flag, Loader2, X } from "lucide-react";
import { useEffect, useState } from "react";
import { useAuth } from "@/contexts/AuthContext";
import { ApiClientError, reportAnimalIssue } from "@/lib/api-client";
import type { ReportReason } from "@/types/animal";

interface ReportAnimalModalProps {
  isOpen: boolean;
  animalSlug: string | null;
  animalName: string | null;
  onClose: () => void;
}

const REPORT_REASONS: Array<{ value: ReportReason; label: string; hint: string }> = [
  {
    value: "broken_image",
    label: "Ảnh bị lỗi / không tải được",
    hint: "Hình trắng, vỡ khung hoặc đường dẫn hỏng.",
  },
  {
    value: "wrong_image",
    label: "Ảnh nhầm loài khác",
    hint: "Hình hiển thị không đúng với tên loài.",
  },
  {
    value: "wrong_info",
    label: "Mô tả / tên vùng miền chưa chuẩn",
    hint: "Sai tên khoa học, tập tính hoặc tên địa phương.",
  },
  {
    value: "other",
    label: "Góp ý khác",
    hint: "Đề xuất bổ sung âm thanh hoặc hình ảnh đẹp hơn.",
  },
];

export function ReportAnimalModal({
  isOpen,
  animalSlug,
  animalName,
  onClose,
}: ReportAnimalModalProps) {
  const { accessToken } = useAuth();
  const [reason, setReason] = useState<ReportReason>("wrong_image");
  const [note, setNote] = useState("");
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [successMessage, setSuccessMessage] = useState<string | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  useEffect(() => {
    if (!isOpen) {
      setReason("wrong_image");
      setNote("");
      setSuccessMessage(null);
      setErrorMessage(null);
      return;
    }

    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [isOpen, onClose]);

  if (!isOpen || !animalSlug) return null;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setIsSubmitting(true);
    setErrorMessage(null);

    try {
      const resp = await reportAnimalIssue(animalSlug, reason, note, accessToken);
      setSuccessMessage(resp.message_vi);
    } catch (err) {
      setErrorMessage(
        err instanceof ApiClientError
          ? err.message
          : "Không thể gửi báo lỗi lúc này, vui lòng thử lại."
      );
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4 backdrop-blur-[2px]"
      role="dialog"
      aria-modal="true"
      aria-labelledby="report-modal-title"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="hn-fade-in w-full max-w-md rounded-2xl border border-[var(--border-default)] bg-[var(--bg-surface)] p-5 shadow-xl sm:p-6">
        <div className="flex items-start justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-[var(--accent-primary-soft)] text-[var(--accent-primary-text)]">
              <Flag className="h-4 w-4" aria-hidden="true" />
            </span>
            <div>
              <h2
                id="report-modal-title"
                className="font-serif text-lg font-bold text-[var(--text-primary)]"
              >
                Báo lỗi dữ liệu
              </h2>
              <p className="text-xs text-[var(--text-secondary)]">
                Loài đang xem: <strong className="text-[var(--text-primary)]">{animalName}</strong>
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label="Đóng hộp thoại báo lỗi"
            className="inline-flex h-10 w-10 cursor-pointer items-center justify-center rounded-full text-[var(--text-secondary)] transition-colors hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)]"
          >
            <X className="h-5 w-5" aria-hidden="true" />
          </button>
        </div>

        {successMessage ? (
          <div className="mt-5 space-y-4">
            <div
              role="status"
              className="flex items-start gap-2.5 rounded-xl border border-[var(--accent-secondary)]/30 bg-[var(--accent-secondary-soft)]/50 p-4 text-sm text-[var(--badge-endemic-text)]"
            >
              <CheckCircle2 className="mt-0.5 h-5 w-5 shrink-0" aria-hidden="true" />
              <span>{successMessage}</span>
            </div>
            <button
              type="button"
              onClick={onClose}
              className="inline-flex min-h-[44px] w-full cursor-pointer items-center justify-center rounded-xl bg-[var(--accent-primary-solid)] px-4 text-sm font-semibold text-[#FAF6EE] transition-colors hover:bg-[var(--accent-primary-solid-hover)]"
            >
              Đóng
            </button>
          </div>
        ) : (
          <form onSubmit={(e) => void handleSubmit(e)} className="mt-4 space-y-3">
            <fieldset className="space-y-2">
              <legend className="text-xs font-semibold text-[var(--text-secondary)]">
                Chọn vấn đề bạn gặp phải
              </legend>
              {REPORT_REASONS.map((opt) => {
                const selected = reason === opt.value;
                return (
                  <label
                    key={opt.value}
                    className={`flex cursor-pointer items-start gap-2.5 rounded-xl border p-3 transition-colors ${
                      selected
                        ? "border-[var(--accent-primary)] bg-[var(--accent-primary-soft)]/40"
                        : "border-[var(--border-default)] bg-[var(--bg-canvas)] hover:bg-[var(--bg-hover)]"
                    }`}
                  >
                    <input
                      type="radio"
                      name="report-reason"
                      value={opt.value}
                      checked={selected}
                      onChange={() => setReason(opt.value)}
                      className="mt-0.5 h-4 w-4 accent-[var(--accent-primary)]"
                    />
                    <span>
                      <span className="block text-xs font-semibold text-[var(--text-primary)]">
                        {opt.label}
                      </span>
                      <span className="block text-[11px] text-[var(--text-muted)]">{opt.hint}</span>
                    </span>
                  </label>
                );
              })}
            </fieldset>

            <div>
              <label
                htmlFor="report-note-input"
                className="block text-xs font-semibold text-[var(--text-secondary)]"
              >
                Ghi chú thêm (tùy chọn)
              </label>
              <textarea
                id="report-note-input"
                rows={2}
                maxLength={500}
                value={note}
                onChange={(e) => setNote(e.target.value)}
                placeholder="Ví dụ: ảnh đầu tiên là loài khác, hoặc tên gọi miền Nam còn là..."
                className="mt-1.5 w-full rounded-xl border border-[var(--border-default)] bg-[var(--bg-canvas)] p-2.5 text-sm text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:border-[var(--accent-primary)] focus:outline-none"
              />
            </div>

            {errorMessage && (
              <p
                role="alert"
                className="rounded-xl bg-[var(--accent-primary-soft)] px-3 py-2 text-xs font-medium text-[var(--accent-primary-text)]"
              >
                {errorMessage}
              </p>
            )}

            <div className="flex justify-end gap-2 pt-1">
              <button
                type="button"
                onClick={onClose}
                className="inline-flex min-h-[44px] cursor-pointer items-center rounded-xl border border-[var(--border-default)] bg-[var(--bg-subtle)] px-4 text-sm font-medium text-[var(--text-primary)] hover:bg-[var(--bg-hover)]"
              >
                Hủy
              </button>
              <button
                type="submit"
                disabled={isSubmitting}
                className="inline-flex min-h-[44px] cursor-pointer items-center gap-2 rounded-xl bg-[var(--accent-primary-solid)] px-4 text-sm font-semibold text-[#FAF6EE] transition-colors hover:bg-[var(--accent-primary-solid-hover)] disabled:opacity-60"
              >
                {isSubmitting && <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />}
                <span>Gửi báo lỗi</span>
              </button>
            </div>
          </form>
        )}
      </div>
    </div>
  );
}
