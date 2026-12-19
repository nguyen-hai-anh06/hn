"use client";

import { ChevronLeft, ChevronRight, ExternalLink, ImageOff, X } from "lucide-react";
import Image from "next/image";
import { useEffect, useState } from "react";
import { toProxyImageUrl } from "@/lib/media-proxy";
import type { AnimalImage } from "@/types/animal";

interface ImageLightboxProps {
  images: AnimalImage[];
  activeIndex: number;
  animalName: string;
  onClose: () => void;
  onSelectIndex: (index: number) => void;
}

export function ImageLightbox({
  images,
  activeIndex,
  animalName,
  onClose,
  onSelectIndex,
}: ImageLightboxProps) {
  const current = images[activeIndex];
  const hasMultiple = images.length > 1;
  const [failedUrls, setFailedUrls] = useState<Set<string>>(() => new Set());
  const displaySrc = current
    ? !failedUrls.has(current.url)
      ? current.url
      : current.thumbnail_url && !failedUrls.has(current.thumbnail_url)
        ? current.thumbnail_url
        : null
    : null;

  useEffect(() => {
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        onClose();
      } else if (e.key === "ArrowLeft" && hasMultiple) {
        onSelectIndex((activeIndex - 1 + images.length) % images.length);
      } else if (e.key === "ArrowRight" && hasMultiple) {
        onSelectIndex((activeIndex + 1) % images.length);
      }
    };
    window.addEventListener("keydown", handleKey);
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      window.removeEventListener("keydown", handleKey);
      document.body.style.overflow = prevOverflow;
    };
  }, [activeIndex, hasMultiple, images.length, onClose, onSelectIndex]);

  if (!current) return null;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={`Xem ảnh phóng to của ${animalName}`}
      onClick={onClose}
      className="fixed inset-0 z-50 flex flex-col items-center justify-center bg-black/85 p-4 backdrop-blur-sm"
    >
      <button
        type="button"
        onClick={onClose}
        aria-label="Đóng trình xem ảnh"
        className="absolute top-4 right-4 z-10 inline-flex h-11 w-11 cursor-pointer items-center justify-center rounded-full bg-white/15 text-white transition-colors hover:bg-white/25"
      >
        <X className="h-5 w-5" aria-hidden="true" />
      </button>

      <div
        onClick={(e) => e.stopPropagation()}
        className="relative flex h-[78vh] w-full max-w-5xl items-center justify-center"
      >
        {hasMultiple && (
          <button
            type="button"
            onClick={() => onSelectIndex((activeIndex - 1 + images.length) % images.length)}
            aria-label="Ảnh trước"
            className="absolute left-2 z-10 inline-flex h-11 w-11 cursor-pointer items-center justify-center rounded-full bg-black/50 text-white transition-colors hover:bg-black/75"
          >
            <ChevronLeft className="h-6 w-6" aria-hidden="true" />
          </button>
        )}

        <div className="relative flex h-full w-full items-center justify-center">
          {!displaySrc ? (
            <div className="flex flex-col items-center gap-2 text-center text-sm text-white/80">
              <ImageOff className="h-8 w-8 text-white/60" aria-hidden="true" />
              <span>Không thể tải ảnh phóng to này.</span>
            </div>
          ) : (
            <Image
              src={toProxyImageUrl(displaySrc)}
              alt={`Hình ảnh phóng to của ${animalName}`}
              fill
              unoptimized
              sizes="100vw"
              className="object-contain"
              priority
              onError={() =>
                setFailedUrls((prev) => {
                  const next = new Set(prev);
                  next.add(displaySrc);
                  return next;
                })
              }
            />
          )}
        </div>

        {hasMultiple && (
          <button
            type="button"
            onClick={() => onSelectIndex((activeIndex + 1) % images.length)}
            aria-label="Ảnh tiếp theo"
            className="absolute right-2 z-10 inline-flex h-11 w-11 cursor-pointer items-center justify-center rounded-full bg-black/50 text-white transition-colors hover:bg-black/75"
          >
            <ChevronRight className="h-6 w-6" aria-hidden="true" />
          </button>
        )}
      </div>

      <div
        onClick={(e) => e.stopPropagation()}
        className="mt-3 flex max-w-3xl flex-wrap items-center justify-center gap-x-3 gap-y-1 text-center text-xs text-white/85"
      >
        <span className="font-medium">{current.caption_vi || animalName}</span>
        {current.author && <span>· {current.author}</span>}
        {current.license && <span>· {current.license}</span>}
        {current.source_page_url && (
          <a
            href={current.source_page_url}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center gap-1 underline hover:text-white"
          >
            <span>Nguồn ({current.source_name})</span>
            <ExternalLink className="h-3 w-3" aria-hidden="true" />
          </a>
        )}
        {hasMultiple && (
          <span className="font-mono text-white/70">
            ({activeIndex + 1}/{images.length})
          </span>
        )}
      </div>
    </div>
  );
}
