"use client";

import { PawPrint, Square, Volume2 } from "lucide-react";
import { useAudioController } from "@/hooks/useAudioController";
import type { AnimalAudio } from "@/types/animal";

interface AudioControlsBarProps {
  slug: string;
  canonicalNameVi: string;
  englishName?: string | null;
  shortDescriptionVi?: string | null;
  audioClips?: AnimalAudio[];
}

export function AudioControlsBar({
  slug,
  canonicalNameVi,
  englishName,
  shortDescriptionVi,
  audioClips = [],
}: AudioControlsBarProps) {
  const { activeSource, supportsTTS, callProgress, audioError, playTts, playAnimalCall } =
    useAudioController(slug);

  const primaryClip = audioClips[0];
  const hasAnyControl = supportsTTS || Boolean(primaryClip);

  if (!hasAnyControl) {
    return <div className="min-h-[38px]" aria-hidden="true" />;
  }

  const isPlayingVi = activeSource === "tts_vi";
  const isPlayingEn = activeSource === "tts_en";
  const isPlayingDesc = activeSource === "tts_desc";
  const isPlayingCall = activeSource === "animal_call";

  const clipSourceTooltip = primaryClip
    ? [
        primaryClip.caption_vi || "Tiếng kêu tự nhiên",
        primaryClip.author,
        primaryClip.license,
        primaryClip.source_name,
      ]
        .filter(Boolean)
        .join(" · ")
    : undefined;

  return (
    <div className="space-y-1.5" aria-label="Điều khiển phát âm và tiếng kêu loài vật">
      <div className="flex flex-wrap items-center gap-2">
        {supportsTTS && (
          <button
            type="button"
            onClick={() => playTts("tts_vi", canonicalNameVi, "vi-VN")}
            aria-pressed={isPlayingVi}
            aria-label={
              isPlayingVi
                ? "Dừng (VI) — dừng phát âm Tiếng Việt"
                : `Nghe tên (VI) — ${canonicalNameVi} bằng Tiếng Việt`
            }
            className={`inline-flex min-h-[38px] cursor-pointer items-center gap-1.5 rounded-full border px-3 py-1.5 text-xs font-medium transition-colors ${
              isPlayingVi
                ? "border-[var(--accent-primary)] bg-[var(--accent-primary-soft)] font-semibold text-[var(--accent-primary-text)]"
                : "border-[var(--border-default)] bg-[var(--bg-subtle)] text-[var(--text-primary)] hover:border-[var(--border-strong)] hover:bg-[var(--bg-hover)]"
            }`}
          >
            {isPlayingVi ? (
              <Square className="h-3 w-3 fill-current" aria-hidden="true" />
            ) : (
              <Volume2 className="h-3.5 w-3.5 text-[var(--accent-primary)]" aria-hidden="true" />
            )}
            <span>{isPlayingVi ? "Dừng (VI)" : "Nghe tên (VI)"}</span>
          </button>
        )}

        {supportsTTS && englishName && (
          <button
            type="button"
            onClick={() => playTts("tts_en", englishName, "en-US")}
            aria-pressed={isPlayingEn}
            aria-label={
              isPlayingEn
                ? "Dừng (EN) — dừng phát âm Tiếng Anh"
                : `English — nghe tên ${englishName} bằng Tiếng Anh`
            }
            className={`inline-flex min-h-[38px] cursor-pointer items-center gap-1.5 rounded-full border px-3 py-1.5 text-xs font-medium transition-colors ${
              isPlayingEn
                ? "border-[var(--accent-primary)] bg-[var(--accent-primary-soft)] font-semibold text-[var(--accent-primary-text)]"
                : "border-[var(--border-default)] bg-[var(--bg-subtle)] text-[var(--text-primary)] hover:border-[var(--border-strong)] hover:bg-[var(--bg-hover)]"
            }`}
          >
            {isPlayingEn ? (
              <Square className="h-3 w-3 fill-current" aria-hidden="true" />
            ) : (
              <Volume2 className="h-3.5 w-3.5 text-[var(--text-secondary)]" aria-hidden="true" />
            )}
            <span>{isPlayingEn ? "Dừng (EN)" : "English"}</span>
          </button>
        )}

        {supportsTTS && shortDescriptionVi && (
          <button
            type="button"
            onClick={() => playTts("tts_desc", shortDescriptionVi, "vi-VN")}
            aria-pressed={isPlayingDesc}
            aria-label={isPlayingDesc ? "Dừng đọc mô tả" : "Đọc mô tả ngắn bằng Tiếng Việt"}
            className={`inline-flex min-h-[38px] cursor-pointer items-center gap-1.5 rounded-full border px-3 py-1.5 text-xs font-medium transition-colors ${
              isPlayingDesc
                ? "border-[var(--accent-primary)] bg-[var(--accent-primary-soft)] font-semibold text-[var(--accent-primary-text)]"
                : "border-[var(--border-default)] bg-[var(--bg-subtle)] text-[var(--text-primary)] hover:border-[var(--border-strong)] hover:bg-[var(--bg-hover)]"
            }`}
          >
            {isPlayingDesc ? (
              <Square className="h-3 w-3 fill-current" aria-hidden="true" />
            ) : (
              <Volume2 className="h-3.5 w-3.5 text-[var(--accent-primary)]" aria-hidden="true" />
            )}
            <span>{isPlayingDesc ? "Dừng đọc" : "Đọc mô tả"}</span>
          </button>
        )}

        {primaryClip && (
          <button
            type="button"
            onClick={() => playAnimalCall(primaryClip)}
            title={clipSourceTooltip}
            aria-pressed={isPlayingCall}
            aria-label={
              isPlayingCall
                ? "Dừng phát tiếng kêu loài vật"
                : `Nghe tiếng kêu của ${canonicalNameVi}`
            }
            className={`relative inline-flex min-h-[38px] cursor-pointer items-center gap-1.5 overflow-hidden rounded-full border px-3 py-1.5 text-xs font-semibold transition-colors ${
              isPlayingCall
                ? "border-[var(--accent-secondary)] bg-[var(--accent-secondary-soft)] text-[var(--accent-secondary-text)]"
                : "border-[var(--accent-secondary)]/30 bg-[var(--accent-secondary-soft)]/70 text-[var(--accent-secondary-text)] hover:border-[var(--accent-secondary)] hover:bg-[var(--accent-secondary-soft)]"
            }`}
          >
            {isPlayingCall && (
              <span
                aria-hidden="true"
                className="pointer-events-none absolute inset-y-0 left-0 bg-[var(--accent-secondary)]/15 transition-[width] duration-150"
                style={{ width: `${Math.round(callProgress * 100)}%` }}
              />
            )}
            {isPlayingCall ? (
              <Square className="relative z-10 h-3 w-3 fill-current" aria-hidden="true" />
            ) : (
              <PawPrint className="relative z-10 h-3.5 w-3.5" aria-hidden="true" />
            )}
            <span className="relative z-10">{isPlayingCall ? "Dừng tiếng kêu" : "Tiếng kêu"}</span>
          </button>
        )}
      </div>

      {audioError && (
        <p className="text-xs text-[var(--text-muted)]" role="status">
          {audioError}
        </p>
      )}
    </div>
  );
}
