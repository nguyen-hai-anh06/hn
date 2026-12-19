"use client";

import { AlertTriangle, Mic, Search, X } from "lucide-react";
import { useEffect, useRef } from "react";
import { AutocompleteDropdown } from "@/components/workspace/AutocompleteDropdown";
import type { SourceLang, SuggestItem } from "@/types/animal";

interface InputPanelProps {
  query: string;
  onQueryChange: (next: string) => void;
  sourceLang: SourceLang;
  onSourceLangChange: (lang: SourceLang) => void;
  onSubmit: () => void;
  onClear: () => void;
  isLoading: boolean;
  textareaRef?: React.RefObject<HTMLTextAreaElement | null>;
  interimVoiceText?: string;
  isListeningWeb?: boolean;
  voiceError?: string | null;
  onClearVoiceError?: () => void;
  suggestions?: SuggestItem[];
  isSuggestOpen?: boolean;
  activeSuggestIndex?: number;
  onActiveSuggestIndexChange?: React.Dispatch<React.SetStateAction<number>>;
  onSelectSuggestion?: (item: SuggestItem) => void;
  onCloseSuggest?: () => void;
  voiceSlot?: React.ReactNode;
}

const LANG_TABS: { value: SourceLang; label: string }[] = [
  { value: "auto", label: "Phát hiện ngôn ngữ" },
  { value: "vi", label: "Tiếng Việt" },
  { value: "en", label: "Tiếng Anh" },
];

export function InputPanel({
  query,
  onQueryChange,
  sourceLang,
  onSourceLangChange,
  onSubmit,
  onClear,
  isLoading,
  textareaRef: externalTextareaRef,
  interimVoiceText = "",
  isListeningWeb = false,
  voiceError = null,
  onClearVoiceError,
  suggestions = [],
  isSuggestOpen = false,
  activeSuggestIndex = -1,
  onActiveSuggestIndexChange,
  onSelectSuggestion,
  onCloseSuggest,
  voiceSlot,
}: InputPanelProps) {
  const internalRef = useRef<HTMLTextAreaElement | null>(null);
  const textareaRef = externalTextareaRef ?? internalRef;
  const containerRef = useRef<HTMLElement | null>(null);

  useEffect(() => {
    const handleClickOutside = (e: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        onCloseSuggest?.();
      }
    };
    document.addEventListener("mousedown", handleClickOutside);
    return () => document.removeEventListener("mousedown", handleClickOutside);
  }, [onCloseSuggest]);

  const handleKeyDown = (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
    // Tôn trọng bộ gõ Tiếng Việt (IME composition) — không submit khi đang bỏ dấu Telex/VNI
    if (e.nativeEvent.isComposing || e.keyCode === 229) {
      return;
    }

    if (isSuggestOpen && suggestions.length > 0) {
      if (e.key === "ArrowDown") {
        e.preventDefault();
        onActiveSuggestIndexChange?.((prev) => (prev + 1) % suggestions.length);
        return;
      }
      if (e.key === "ArrowUp") {
        e.preventDefault();
        onActiveSuggestIndexChange?.((prev) => (prev <= 0 ? suggestions.length - 1 : prev - 1));
        return;
      }
      if (e.key === "Escape") {
        e.preventDefault();
        onCloseSuggest?.();
        return;
      }
      if (e.key === "Enter" && !e.shiftKey) {
        e.preventDefault();
        const picked = activeSuggestIndex >= 0 ? suggestions[activeSuggestIndex] : undefined;
        if (picked && onSelectSuggestion) {
          onSelectSuggestion(picked);
        } else if (query.trim().length >= 2) {
          onCloseSuggest?.();
          onSubmit();
        }
        return;
      }
    }

    if (e.key === "Enter" && !e.shiftKey) {
      e.preventDefault();
      if (query.trim().length >= 2) {
        onCloseSuggest?.();
        onSubmit();
      }
    }
  };

  const showingInterim = isListeningWeb && interimVoiceText.length > 0;
  const displayValue = showingInterim ? interimVoiceText : query;
  const listboxId = "hn-autocomplete-listbox";
  const activeDescendant =
    isSuggestOpen && activeSuggestIndex >= 0 ? `hn-suggest-opt-${activeSuggestIndex}` : undefined;

  return (
    <section
      ref={containerRef}
      aria-label="Khung nhập tên loài vật"
      className="relative flex flex-col rounded-2xl border border-[var(--border-default)] bg-[var(--bg-surface)] shadow-sm transition-colors focus-within:border-[var(--border-strong)]"
    >
      {/* Thanh chọn ngôn ngữ đầu vào */}
      <div
        role="tablist"
        aria-label="Chọn ngôn ngữ đầu vào"
        className="flex flex-wrap items-center gap-1 border-b border-[var(--border-default)] px-3 py-2 sm:px-4"
      >
        {LANG_TABS.map((tab) => {
          const active = sourceLang === tab.value;
          return (
            <button
              key={tab.value}
              type="button"
              role="tab"
              aria-selected={active}
              onClick={() => onSourceLangChange(tab.value)}
              className={`min-h-[38px] cursor-pointer rounded-lg px-3 py-1.5 text-[13px] font-medium transition-colors ${
                active
                  ? "bg-[var(--accent-primary-soft)] font-semibold text-[var(--accent-primary-text)]"
                  : "text-[var(--text-secondary)] hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)]"
              }`}
            >
              {tab.label}
            </button>
          );
        })}
      </div>

      {/* Vùng nhập chữ + Autocomplete Dropdown */}
      <div className="relative px-4 pt-4 pb-2 sm:px-5">
        <label htmlFor="hn-animal-input" className="sr-only">
          Nhập tên loài vật
        </label>
        <textarea
          ref={textareaRef}
          id="hn-animal-input"
          role="combobox"
          aria-autocomplete="list"
          aria-expanded={isSuggestOpen}
          aria-controls={listboxId}
          aria-activedescendant={activeDescendant}
          value={displayValue}
          maxLength={100}
          rows={3}
          onChange={(e) => onQueryChange(e.target.value)}
          onKeyDown={handleKeyDown}
          placeholder="Nhập hoặc nói tên loài vật (VD: Sao la, Cá lóc, Con heo, Tiger)..."
          className={`min-h-[104px] w-full resize-none bg-transparent pr-10 text-xl leading-[1.4] font-medium placeholder:text-base placeholder:font-normal placeholder:text-[var(--text-muted)] focus:outline-none sm:min-h-[132px] sm:text-2xl ${
            showingInterim ? "italic text-[var(--text-secondary)]" : "text-[var(--text-primary)]"
          }`}
        />

        {query.length > 0 && !showingInterim && (
          <button
            type="button"
            onClick={() => {
              onCloseSuggest?.();
              onClear();
              textareaRef.current?.focus();
            }}
            aria-label="Xóa nội dung nhập"
            className="absolute top-3 right-3 inline-flex h-11 w-11 cursor-pointer items-center justify-center rounded-full text-[var(--text-muted)] transition-colors hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)]"
          >
            <X className="h-5 w-5" aria-hidden="true" />
          </button>
        )}

        <AutocompleteDropdown
          items={suggestions}
          query={query}
          isOpen={isSuggestOpen}
          activeIndex={activeSuggestIndex}
          listboxId={listboxId}
          onHoverIndex={(idx) => onActiveSuggestIndexChange?.(idx)}
          onSelect={(item) => onSelectSuggestion?.(item)}
        />
      </div>

      {/* Trạng thái đang nghe giọng nói hoặc banner hướng dẫn quyền Micro */}
      {isListeningWeb && (
        <p
          role="status"
          aria-live="polite"
          className="px-4 pb-2 text-xs font-medium text-[var(--accent-primary-text)] sm:px-5"
        >
          Đang nghe... hãy nói tên loài vật
        </p>
      )}

      {voiceError && (
        <div
          role="status"
          aria-live="polite"
          className="mx-4 mb-2 flex items-start justify-between gap-2 rounded-xl border border-[var(--accent-gold)]/35 bg-[var(--accent-gold-soft)] px-3 py-2 text-xs leading-relaxed text-[var(--text-primary)] sm:mx-5"
        >
          <div className="flex items-start gap-2">
            <AlertTriangle
              className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[var(--accent-gold)]"
              aria-hidden="true"
            />
            <span>{voiceError}</span>
          </div>
          {onClearVoiceError && (
            <button
              type="button"
              onClick={onClearVoiceError}
              aria-label="Đóng thông báo micro"
              className="inline-flex h-6 w-6 shrink-0 cursor-pointer items-center justify-center rounded-full text-[var(--text-secondary)] hover:bg-black/5"
            >
              <X className="h-3.5 w-3.5" aria-hidden="true" />
            </button>
          )}
        </div>
      )}

      {/* Thanh hành động đáy: Micro + Đếm ký tự + Nút Tìm */}
      <div className="mt-auto flex flex-wrap items-center justify-between gap-3 border-t border-[var(--border-default)]/70 px-4 py-3 sm:px-5">
        <div className="flex items-center gap-2">
          {voiceSlot ?? (
            <button
              type="button"
              disabled
              aria-label="Nói tên loài vật (Micro không khả dụng)"
              className="inline-flex min-h-[44px] items-center gap-2 rounded-full border border-[var(--border-default)] bg-[var(--bg-subtle)] px-3.5 text-xs font-medium text-[var(--text-muted)] opacity-75"
            >
              <Mic className="h-4 w-4 text-[var(--accent-primary)]" aria-hidden="true" />
              <span className="hidden sm:inline">Nói tên loài vật</span>
            </button>
          )}
        </div>

        <div className="flex items-center gap-3">
          {query.length > 60 && (
            <span className="font-mono text-xs text-[var(--text-muted)]" aria-live="polite">
              {query.length}/100
            </span>
          )}

          <button
            type="button"
            onClick={() => {
              onCloseSuggest?.();
              onSubmit();
            }}
            disabled={isLoading || query.trim().length < 2}
            className="inline-flex min-h-[44px] cursor-pointer items-center gap-2 rounded-full bg-[var(--accent-primary-solid)] px-4 text-sm font-semibold text-[#FAF6EE] shadow-xs transition-colors hover:bg-[var(--accent-primary-solid-hover)] disabled:cursor-not-allowed disabled:opacity-50"
          >
            <Search className="h-4 w-4" aria-hidden="true" />
            <span>Tìm loài vật</span>
          </button>
        </div>
      </div>
    </section>
  );
}
