"use client";

import { useEffect } from "react";

interface UseGlobalShortcutsOptions {
  onFocusSearch: () => void;
  onEscape?: () => void;
}

function isEditableElement(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false;
  const tag = target.tagName.toUpperCase();
  return tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT" || target.isContentEditable;
}

/**
 * Phím tắt toàn cục theo đặc tả UI/UX:
 * - `/`: focus nhanh vào ô tìm kiếm loài vật (khi chưa đang gõ).
 * - `Esc`: đóng dropdown autocomplete / overlay đang mở.
 */
export function useGlobalShortcuts({ onFocusSearch, onEscape }: UseGlobalShortcutsOptions): void {
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        onEscape?.();
        return;
      }

      if (
        e.key === "/" &&
        !e.ctrlKey &&
        !e.metaKey &&
        !e.altKey &&
        !e.shiftKey &&
        !isEditableElement(e.target)
      ) {
        e.preventDefault();
        onFocusSearch();
      }
    };

    window.addEventListener("keydown", handleKeyDown);
    return () => {
      window.removeEventListener("keydown", handleKeyDown);
    };
  }, [onEscape, onFocusSearch]);
}
