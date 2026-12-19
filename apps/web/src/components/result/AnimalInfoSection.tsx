"use client";

import { Lightbulb, PawPrint, Shield, Sparkles, Trees, Utensils } from "lucide-react";
import { AudioControlsBar } from "@/components/result/AudioControlsBar";
import type { AnimalDetail } from "@/types/animal";

interface AnimalInfoSectionProps {
  animal: AnimalDetail;
  audioSlot?: React.ReactNode;
}

const REGION_LABEL: Record<string, string> = {
  north: "Miền Bắc",
  central: "Miền Trung",
  south: "Miền Nam",
};

const RED_BOOK_STATUSES = new Set(["VU", "EN", "CR", "EW"]);

export function AnimalInfoSection({ animal, audioSlot }: AnimalInfoSectionProps) {
  const isRedBook = RED_BOOK_STATUSES.has(animal.badges.conservation_status);
  const isExtinct = animal.entity_type === "extinct_animal";
  const isMythical = animal.entity_type === "mythical_creature";

  return (
    <div className="mt-4 space-y-4">
      {/* Tên chuẩn + Badge nổi bật */}
      <div>
        <div className="flex flex-wrap items-center gap-2">
          <h1 className="font-serif text-2xl leading-[1.25] font-bold text-[var(--text-primary)] sm:text-[30px]">
            {animal.canonical_name_vi}
          </h1>

          {animal.badges.is_vietnam_endemic && (
            <span className="inline-flex items-center rounded-full bg-[var(--badge-endemic-bg)] px-2.5 py-0.5 text-xs font-semibold text-[var(--badge-endemic-text)]">
              Đặc hữu Việt Nam
            </span>
          )}

          {isRedBook && (
            <span className="inline-flex items-center rounded-full bg-[var(--badge-redbook-bg)] px-2.5 py-0.5 text-xs font-semibold text-[var(--badge-redbook-text)]">
              {animal.badges.conservation_label_vi}
            </span>
          )}

          {isExtinct && (
            <span className="inline-flex items-center rounded-full bg-[var(--badge-extinct-bg)] px-2.5 py-0.5 text-xs font-semibold text-[var(--badge-extinct-text)]">
              Đã tuyệt chủng
            </span>
          )}
        </div>

        {(animal.english_name || animal.scientific_name) && (
          <p className="mt-1 text-sm text-[var(--text-secondary)]">
            {animal.english_name && <span className="font-medium">{animal.english_name}</span>}
            {animal.english_name && animal.scientific_name && <span className="mx-1.5">·</span>}
            {animal.scientific_name && (
              <span className="font-serif text-[15px] italic text-[var(--text-secondary)]">
                {animal.scientific_name}
              </span>
            )}
          </p>
        )}

        {/* Pill phương ngữ Bắc - Trung - Nam */}
        {animal.regional_aliases.length > 0 && (
          <div className="mt-2.5 flex flex-wrap gap-1.5" aria-label="Tên gọi vùng miền">
            {animal.regional_aliases.map((alias, idx) => (
              <span
                key={`${alias.region}-${alias.text}-${idx}`}
                className="inline-flex items-center rounded-lg bg-[var(--badge-region-bg)] px-2.5 py-1 text-xs font-medium text-[var(--badge-region-text)]"
              >
                {REGION_LABEL[alias.region] ? `${REGION_LABEL[alias.region]}: ` : ""}
                {alias.text}
              </span>
            ))}
          </div>
        )}
      </div>

      {/* Khu vực cụm âm thanh TTS & Tiếng kêu */}
      {audioSlot ? (
        audioSlot
      ) : (
        <AudioControlsBar
          slug={animal.slug}
          canonicalNameVi={animal.canonical_name_vi}
          englishName={animal.english_name}
          shortDescriptionVi={animal.short_description_vi}
          audioClips={animal.audio_clips}
        />
      )}

      {/* Banner phân biệt rõ Sinh vật thần thoại */}
      {isMythical && (
        <div className="flex items-start gap-2.5 rounded-xl bg-[var(--badge-myth-bg)] px-3.5 py-2.5 text-xs leading-relaxed font-medium text-[var(--badge-myth-text)] sm:text-[13px]">
          <Sparkles className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
          <span>
            <strong>Sinh vật thần thoại · Văn hóa dân gian</strong> — Hình tượng truyền thuyết,
            không phải động vật có thật ngoài tự nhiên.
          </span>
        </div>
      )}

      {/* Mô tả ngắn */}
      {animal.short_description_vi && (
        <p className="text-[15px] leading-[1.65] text-[var(--text-primary)] sm:text-base">
          {animal.short_description_vi}
        </p>
      )}

      {/* Bộ 4 Badge thông tin nhanh */}
      <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
        {animal.badges.taxonomy_class_vi && (
          <div className="flex items-center gap-2.5 rounded-xl border border-[var(--border-default)] bg-[var(--bg-subtle)]/60 px-3 py-2">
            <PawPrint
              className="h-4 w-4 shrink-0 text-[var(--accent-primary)]"
              aria-hidden="true"
            />
            <div className="min-w-0">
              <div className="text-[11px] font-medium text-[var(--text-muted)]">Nhóm loài</div>
              <div className="truncate text-[13px] font-semibold text-[var(--text-primary)]">
                {animal.badges.taxonomy_class_vi}
              </div>
            </div>
          </div>
        )}

        {animal.badges.habitat_vi && (
          <div className="flex items-center gap-2.5 rounded-xl border border-[var(--border-default)] bg-[var(--bg-subtle)]/60 px-3 py-2">
            <Trees className="h-4 w-4 shrink-0 text-[var(--accent-secondary)]" aria-hidden="true" />
            <div className="min-w-0">
              <div className="text-[11px] font-medium text-[var(--text-muted)]">
                Môi trường sống
              </div>
              <div className="truncate text-[13px] font-semibold text-[var(--text-primary)]">
                {animal.badges.habitat_vi}
              </div>
            </div>
          </div>
        )}

        {animal.badges.diet_vi && (
          <div className="flex items-center gap-2.5 rounded-xl border border-[var(--border-default)] bg-[var(--bg-subtle)]/60 px-3 py-2">
            <Utensils className="h-4 w-4 shrink-0 text-[var(--accent-gold)]" aria-hidden="true" />
            <div className="min-w-0">
              <div className="text-[11px] font-medium text-[var(--text-muted)]">Thức ăn</div>
              <div className="truncate text-[13px] font-semibold text-[var(--text-primary)]">
                {animal.badges.diet_vi}
              </div>
            </div>
          </div>
        )}

        <div className="flex items-center gap-2.5 rounded-xl border border-[var(--border-default)] bg-[var(--bg-subtle)]/60 px-3 py-2">
          <Shield className="h-4 w-4 shrink-0 text-[var(--accent-secondary)]" aria-hidden="true" />
          <div className="min-w-0">
            <div className="text-[11px] font-medium text-[var(--text-muted)]">Bảo tồn</div>
            <div className="truncate text-[13px] font-semibold text-[var(--text-primary)]">
              {animal.badges.conservation_label_vi}
            </div>
          </div>
        </div>
      </div>

      {/* Box "Có thể bạn chưa biết" */}
      {animal.fun_fact_vi && (
        <div className="rounded-xl border border-[var(--accent-gold)]/25 bg-[var(--accent-gold-soft)] px-4 py-3">
          <div className="flex items-center gap-1.5 text-xs font-bold tracking-wide text-[var(--accent-gold-text)] uppercase">
            <Lightbulb className="h-4 w-4 shrink-0" aria-hidden="true" />
            <span>Có thể bạn chưa biết</span>
          </div>
          <p className="mt-1 text-sm leading-relaxed text-[var(--text-primary)]">
            {animal.fun_fact_vi}
          </p>
        </div>
      )}
    </div>
  );
}
