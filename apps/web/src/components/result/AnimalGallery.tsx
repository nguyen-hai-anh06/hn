"use client";

import { ExternalLink, Maximize2 } from "lucide-react";
import Image from "next/image";
import { useEffect, useState } from "react";
import { EmptyStateIllustration } from "@/components/brand/EmptyStateIllustration";
import { ImageLightbox } from "@/components/result/ImageLightbox";
import { toProxyImageUrl } from "@/lib/media-proxy";
import type { AnimalImage } from "@/types/animal";

interface AnimalGalleryProps {
  images: AnimalImage[];
  animalName: string;
  scientificName?: string | null;
}

export function AnimalGallery({ images, animalName, scientificName }: AnimalGalleryProps) {
  const [activeIndex, setActiveIndex] = useState(0);
  const [brokenUrls, setBrokenUrls] = useState<Set<string>>(() => new Set());
  const [isLightboxOpen, setIsLightboxOpen] = useState(false);
  const [heroSettled, setHeroSettled] = useState(false);

  // Reset chỉ số ảnh khi đổi sang loài mới
  useEffect(() => {
    setActiveIndex(0);
    setBrokenUrls(new Set());
    setIsLightboxOpen(false);
    setHeroSettled(false);
    const fallbackTimer = setTimeout(() => setHeroSettled(true), 1200);
    return () => clearTimeout(fallbackTimer);
  }, [animalName, images]);

  const validImages = images.filter((img) => {
    const primarySrc = img.thumbnail_url || img.url;
    return !brokenUrls.has(primarySrc) || !brokenUrls.has(img.url);
  });
  const safeIndex = activeIndex < validImages.length ? activeIndex : 0;
  const activeImage = validImages[safeIndex];
  const resolvedMainSrc = activeImage
    ? activeImage.thumbnail_url && !brokenUrls.has(activeImage.thumbnail_url)
      ? activeImage.thumbnail_url
      : activeImage.url
    : "";

  const handleImageError = (failedUrl: string) => {
    setBrokenUrls((prev) => {
      const next = new Set(prev);
      next.add(failedUrl);
      return next;
    });
    setActiveIndex(0);
  };

  const altText = scientificName
    ? `Hình ảnh thực tế của ${animalName} (${scientificName})`
    : `Hình ảnh thực tế của ${animalName}`;

  if (!activeImage) {
    return (
      <div className="flex aspect-[16/10] w-full flex-col items-center justify-center rounded-xl border border-[var(--border-default)] bg-[var(--bg-subtle)] p-6 text-center">
        <EmptyStateIllustration className="h-24 w-28 opacity-75" />
        <p className="mt-2 text-xs text-[var(--text-muted)]">Chưa tải được ảnh cho {animalName}.</p>
      </div>
    );
  }

  return (
    <div>
      {/* Khung ảnh chính giữ tỷ lệ 16:10 cố định chống CLS */}
      <div className="group relative aspect-[16/10] w-full overflow-hidden rounded-xl border border-[var(--border-default)] bg-[var(--bg-subtle)]">
        <button
          type="button"
          onClick={() => setIsLightboxOpen(true)}
          aria-label={`Phóng to ảnh của ${animalName}`}
          className="relative block h-full w-full cursor-pointer focus-visible:outline-offset-[-2px]"
        >
          <Image
            src={toProxyImageUrl(resolvedMainSrc)}
            alt={altText}
            fill
            unoptimized
            sizes="(max-width: 1024px) 100vw, 640px"
            className="object-cover transition-transform duration-300 group-hover:scale-[1.02]"
            priority
            fetchPriority="high"
            onLoad={() => setHeroSettled(true)}
            onError={() => {
              setHeroSettled(true);
              handleImageError(resolvedMainSrc);
            }}
          />
          <span className="absolute right-3 bottom-3 inline-flex h-9 w-9 items-center justify-center rounded-full bg-black/60 text-white transition-opacity group-hover:bg-black/80">
            <Maximize2 className="h-4 w-4" aria-hidden="true" />
          </span>
        </button>
      </div>

      {/* Dải thumbnail phụ (2-4 ảnh) */}
      {validImages.length > 1 && (
        <div
          className="mt-2.5 flex snap-x gap-2 overflow-x-auto pb-1"
          role="group"
          aria-label="Bộ ảnh phụ"
        >
          {validImages.map((img, idx) => {
            const isSelected = idx === safeIndex;
            return (
              <button
                key={img.url}
                type="button"
                onClick={() => setActiveIndex(idx)}
                aria-label={`Xem ảnh ${idx + 1} của ${animalName}`}
                aria-pressed={isSelected}
                className={`relative h-14 w-20 shrink-0 snap-start cursor-pointer overflow-hidden rounded-lg border-2 transition-all ${
                  isSelected
                    ? "border-[var(--accent-primary)] ring-1 ring-[var(--accent-primary)]"
                    : "border-transparent opacity-75 hover:opacity-100"
                }`}
              >
                {heroSettled ? (
                  <Image
                    src={toProxyImageUrl(img.thumbnail_url || img.url)}
                    alt={`${animalName} — ảnh ${idx + 1}`}
                    fill
                    unoptimized
                    sizes="80px"
                    loading="lazy"
                    fetchPriority="low"
                    decoding="async"
                    className="object-cover"
                    onError={() => handleImageError(img.thumbnail_url || img.url)}
                  />
                ) : (
                  <span aria-hidden="true" className="hn-skeleton block h-full w-full" />
                )}
              </button>
            );
          })}
        </div>
      )}

      {/* Ghi nguồn bản quyền ảnh */}
      <div className="mt-1.5 flex flex-wrap items-center gap-x-1.5 gap-y-0.5 text-[11px] text-[var(--text-muted)] sm:text-xs">
        <span>Nguồn:</span>
        {activeImage.source_page_url ? (
          <a
            href={activeImage.source_page_url}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center gap-1 font-medium text-[var(--text-secondary)] underline decoration-[var(--border-strong)] underline-offset-2 hover:text-[var(--accent-primary)]"
          >
            <span className="capitalize">{activeImage.source_name}</span>
            <ExternalLink className="h-3 w-3" aria-hidden="true" />
          </a>
        ) : (
          <span className="capitalize">{activeImage.source_name}</span>
        )}
        {activeImage.license && <span>· {activeImage.license}</span>}
        {activeImage.author && (
          <span className="truncate max-w-[240px]" title={activeImage.author}>
            · {activeImage.author}
          </span>
        )}
      </div>

      {isLightboxOpen && (
        <ImageLightbox
          images={validImages}
          activeIndex={safeIndex}
          animalName={animalName}
          onClose={() => setIsLightboxOpen(false)}
          onSelectIndex={setActiveIndex}
        />
      )}
    </div>
  );
}
