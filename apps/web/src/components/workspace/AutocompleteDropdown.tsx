"use client";

import { PawPrint } from "lucide-react";
import React, { useState } from "react";
import { toProxyImageUrl } from "@/lib/media-proxy";
import type { SuggestItem } from "@/types/animal";

interface AutocompleteDropdownProps {
  items: SuggestItem[];
  query: string;
  isOpen: boolean;
  activeIndex: number;
  listboxId?: string;
  onSelect: (item: SuggestItem) => void;
  onHoverIndex?: (index: number) => void;
}

function foldVietnamese(input: string): string {
  return input
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/đ/g, "d")
    .replace(/Đ/g, "D")
    .toLowerCase();
}

function HighlightedMatch({ text, query }: { text: string; query: string }) {
  const cleanQuery = foldVietnamese(query.trim());
  if (!cleanQuery) return <>{text}</>;

  // Ánh xạ vị trí từ chuỗi không dấu về chuỗi gốc theo từng ký tự
  const origChars = Array.from(text);
  let folded = "";
  const indexMap: number[] = [];
  for (let i = 0; i < origChars.length; i += 1) {
    const piece = foldVietnamese(origChars[i] ?? "");
    for (let j = 0; j < piece.length; j += 1) {
      folded += piece[j];
      indexMap.push(i);
    }
  }

  const matchStart = folded.indexOf(cleanQuery);
  if (matchStart === -1) return <>{text}</>;

  const startOrig = indexMap[matchStart] ?? 0;
  const endOrig = (indexMap[matchStart + cleanQuery.length - 1] ?? startOrig) + 1;

  const before = origChars.slice(0, startOrig).join("");
  const hit = origChars.slice(startOrig, endOrig).join("");
  const after = origChars.slice(endOrig).join("");

  return (
    <>
      {before}
      <strong className="font-bold text-[var(--accent-primary-text)]">{hit}</strong>
      {after}
    </>
  );
}

function SuggestThumbnail({ src, alt }: { src: string | null; alt: string }) {
  const [failed, setFailed] = useState(false);

  const proxiedSrc = toProxyImageUrl(src);

  if (!proxiedSrc || failed) {
    return (
      <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-[var(--bg-subtle)] text-[var(--text-muted)]">
        <PawPrint className="h-4 w-4" aria-hidden="true" />
      </span>
    );
  }

  return (
    // eslint-disable-next-line @next/next/no-img-element
    <img
      src={proxiedSrc}
      alt={alt}
      width={36}
      height={36}
      onError={() => setFailed(true)}
      className="h-9 w-9 shrink-0 rounded-lg object-cover bg-[var(--bg-subtle)]"
    />
  );
}

export function AutocompleteDropdown({
  items,
  query,
  isOpen,
  activeIndex,
  listboxId = "hn-autocomplete-listbox",
  onSelect,
  onHoverIndex,
}: AutocompleteDropdownProps) {
  if (!isOpen || items.length === 0) {
    return null;
  }

  return (
    <ul
      id={listboxId}
      role="listbox"
      aria-label="Gợi ý loài vật khi đang gõ"
      className="absolute right-0 left-0 top-full z-30 mt-1.5 max-h-80 overflow-y-auto rounded-xl border border-[var(--border-default)] bg-[var(--bg-surface)] p-1.5 shadow-lg"
    >
      {items.map((item, idx) => {
        const isActive = idx === activeIndex;
        const showDialectBadge =
          item.matched_alias &&
          item.matched_alias.trim().toLowerCase() !== item.canonical_name_vi.trim().toLowerCase();

        return (
          <li key={item.slug} role="none">
            <button
              id={`hn-suggest-opt-${idx}`}
              type="button"
              role="option"
              aria-selected={isActive}
              onMouseDown={(e) => e.preventDefault()}
              onMouseEnter={() => onHoverIndex?.(idx)}
              onClick={() => onSelect(item)}
              className={`flex w-full cursor-pointer items-center justify-between gap-3 rounded-lg px-2.5 py-2 text-left transition-colors ${
                isActive ? "bg-[var(--bg-hover)]" : "hover:bg-[var(--bg-subtle)]"
              }`}
            >
              <div className="flex min-w-0 items-center gap-2.5">
                <SuggestThumbnail src={item.thumbnail_url} alt={item.canonical_name_vi} />
                <div className="min-w-0">
                  <div className="truncate text-sm font-medium text-[var(--text-primary)]">
                    <HighlightedMatch text={item.canonical_name_vi} query={query} />
                  </div>
                  {showDialectBadge && (
                    <div className="truncate text-xs text-[var(--text-secondary)]">
                      Khớp: <HighlightedMatch text={item.matched_alias} query={query} />
                    </div>
                  )}
                </div>
              </div>

              {item.english_name && (
                <span className="max-w-[130px] shrink-0 truncate text-xs text-[var(--text-muted)]">
                  {item.english_name}
                </span>
              )}
            </button>
          </li>
        );
      })}
    </ul>
  );
}
