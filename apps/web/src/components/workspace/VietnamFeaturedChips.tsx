"use client";

import { useQuery } from "@tanstack/react-query";
import { Compass } from "lucide-react";
import { fetchFeaturedAnimals } from "@/lib/api-client";
import type { FeaturedAnimalItem, InputMethod } from "@/types/animal";

const FALLBACK_FEATURED: FeaturedAnimalItem[] = [
  {
    slug: "sao-la",
    canonical_name_vi: "Sao la",
    english_name: "Saola",
    is_vietnam_endemic: true,
    thumbnail_url: null,
  },
  {
    slug: "vooc-cha-va-chan-nau",
    canonical_name_vi: "Voọc chà vá chân nâu",
    english_name: "Red-shanked douc",
    is_vietnam_endemic: true,
    thumbnail_url: null,
  },
  {
    slug: "ca-loc",
    canonical_name_vi: "Cá lóc",
    english_name: "Striped snakehead",
    is_vietnam_endemic: false,
    thumbnail_url: null,
  },
  {
    slug: "trau-nuoc",
    canonical_name_vi: "Trâu nước",
    english_name: "Water buffalo",
    is_vietnam_endemic: false,
    thumbnail_url: null,
  },
  {
    slug: "rua-hoan-kiem",
    canonical_name_vi: "Rùa Hoàn Kiếm",
    english_name: "Yangtze giant softshell turtle",
    is_vietnam_endemic: false,
    thumbnail_url: null,
  },
  {
    slug: "cho-phu-quoc",
    canonical_name_vi: "Chó Phú Quốc",
    english_name: "Phu Quoc Ridgeback",
    is_vietnam_endemic: true,
    thumbnail_url: null,
  },
  {
    slug: "seu-dau-do",
    canonical_name_vi: "Sếu đầu đỏ",
    english_name: "Sarus crane",
    is_vietnam_endemic: false,
    thumbnail_url: null,
  },
  {
    slug: "ga-dong-tao",
    canonical_name_vi: "Gà Đông Tảo",
    english_name: "Dong Tao chicken",
    is_vietnam_endemic: true,
    thumbnail_url: null,
  },
];

interface VietnamFeaturedChipsProps {
  onSelect: (name: string, method: InputMethod) => void;
  activeQuery?: string;
}

export function VietnamFeaturedChips({ onSelect, activeQuery = "" }: VietnamFeaturedChipsProps) {
  const { data } = useQuery({
    queryKey: ["featured-animals"],
    queryFn: ({ signal }) => fetchFeaturedAnimals(8, signal),
    staleTime: 30 * 60 * 1000,
  });

  const items = data?.items?.length ? data.items : FALLBACK_FEATURED;
  const activeLower = activeQuery.trim().toLowerCase();

  return (
    <div className="mt-4" aria-label="Gợi ý động vật Việt Nam nổi bật">
      <div className="mb-2.5 flex items-center gap-1.5 text-xs font-semibold tracking-wide text-[var(--text-secondary)] uppercase">
        <Compass className="h-3.5 w-3.5 text-[var(--accent-secondary)]" aria-hidden="true" />
        <span>Động vật Việt Nam nổi bật</span>
      </div>
      <div className="flex flex-wrap gap-2">
        {items.map((item) => {
          const isActive = activeLower === item.canonical_name_vi.toLowerCase();
          return (
            <button
              key={item.slug}
              type="button"
              onClick={() => onSelect(item.canonical_name_vi, "chip")}
              className={`inline-flex min-h-[36px] cursor-pointer items-center gap-1.5 rounded-full border px-3.5 py-1 text-[13px] font-medium transition-colors ${
                isActive
                  ? "border-[var(--accent-primary)] bg-[var(--accent-primary-soft)] text-[var(--accent-primary-text)]"
                  : "border-[var(--border-default)] bg-[var(--bg-subtle)] text-[var(--text-primary)] hover:border-[var(--border-strong)] hover:bg-[var(--bg-hover)]"
              }`}
            >
              {item.is_vietnam_endemic && (
                <span
                  className="h-1.5 w-1.5 shrink-0 rounded-full bg-[var(--accent-secondary)]"
                  aria-hidden="true"
                />
              )}
              <span>{item.canonical_name_vi}</span>
            </button>
          );
        })}
      </div>
    </div>
  );
}
