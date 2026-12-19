"use client";

import { Loader2, Mic, Sparkles, Square } from "lucide-react";
import type { VoiceStatus } from "@/hooks/useHybridSpeech";

interface VoiceMicButtonProps {
  status: VoiceStatus;
  elapsedSeconds: number;
  maxSeconds: number;
  enhancedDialectMode: boolean;
  supportsWebSpeech: boolean;
  onToggleListening: () => void;
  onToggleEnhancedMode: () => void;
}

function formatTimer(seconds: number): string {
  const safe = Math.max(0, Math.min(seconds, 59));
  return `00:${String(safe).padStart(2, "0")}`;
}

export function VoiceMicButton({
  status,
  elapsedSeconds,
  maxSeconds,
  enhancedDialectMode,
  supportsWebSpeech,
  onToggleListening,
  onToggleEnhancedMode,
}: VoiceMicButtonProps) {
  const isListeningWeb = status === "listening_web";
  const isRecordingFallback = status === "recording_fallback";
  const isTranscribing = status === "transcribing";
  const isActive = isListeningWeb || isRecordingFallback;

  const buttonLabel = isListeningWeb
    ? "Đang nghe... — Dừng nghe giọng nói"
    : isRecordingFallback
      ? "Xong — Dừng ghi âm và nhận diện"
      : isTranscribing
        ? "Đang nhận diện giọng nói..."
        : "Nói tên loài vật — Nhập tên loài vật bằng giọng nói";

  return (
    <div className="flex flex-wrap items-center gap-2">
      <div className="relative inline-flex items-center">
        {isActive && (
          <span
            aria-hidden="true"
            className="hn-mic-ring pointer-events-none absolute inset-0 rounded-full bg-[var(--accent-primary)]/35"
          />
        )}

        <button
          type="button"
          onClick={onToggleListening}
          disabled={isTranscribing}
          aria-label={buttonLabel}
          aria-pressed={isActive}
          className={`relative z-10 inline-flex min-h-[44px] min-w-[44px] cursor-pointer items-center justify-center gap-2 rounded-full border px-3.5 text-xs font-semibold transition-colors disabled:cursor-wait disabled:opacity-80 ${
            isActive
              ? "border-[var(--accent-primary-solid)] bg-[var(--accent-primary-solid)] text-[#FAF6EE] shadow-sm hover:bg-[var(--accent-primary-solid-hover)]"
              : isTranscribing
                ? "border-[var(--accent-primary)]/40 bg-[var(--accent-primary-soft)] text-[var(--accent-primary-text)]"
                : "border-[var(--border-default)] bg-[var(--bg-subtle)] text-[var(--text-primary)] hover:border-[var(--border-strong)] hover:bg-[var(--bg-hover)]"
          }`}
        >
          {isTranscribing ? (
            <>
              <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
              <span>Đang nhận diện giọng nói...</span>
            </>
          ) : isRecordingFallback ? (
            <>
              <Square className="h-3.5 w-3.5 fill-current" aria-hidden="true" />
              <span className="font-mono text-xs tabular-nums" aria-hidden="true">
                {formatTimer(elapsedSeconds)} / {formatTimer(maxSeconds)}
              </span>
              <span>Xong</span>
            </>
          ) : isListeningWeb ? (
            <>
              <span className="flex h-4 items-end gap-[2px]" aria-hidden="true">
                <span
                  className="hn-eq-bar h-3 w-[2.5px] rounded-full bg-current"
                  style={{ animationDelay: "0ms" }}
                />
                <span
                  className="hn-eq-bar h-4 w-[2.5px] rounded-full bg-current"
                  style={{ animationDelay: "150ms" }}
                />
                <span
                  className="hn-eq-bar h-2.5 w-[2.5px] rounded-full bg-current"
                  style={{ animationDelay: "300ms" }}
                />
                <span
                  className="hn-eq-bar h-3.5 w-[2.5px] rounded-full bg-current"
                  style={{ animationDelay: "100ms" }}
                />
              </span>
              <span>Đang nghe...</span>
            </>
          ) : (
            <>
              <Mic className="h-4 w-4 text-[var(--accent-primary)]" aria-hidden="true" />
              <span className="hidden sm:inline">Nói tên loài vật</span>
            </>
          )}
        </button>
      </div>

      {supportsWebSpeech && status === "idle" && (
        <button
          type="button"
          onClick={onToggleEnhancedMode}
          aria-pressed={enhancedDialectMode}
          title="Dùng AI backend để nhận diện giọng vùng miền Bắc–Trung–Nam chính xác hơn"
          className={`inline-flex min-h-[36px] cursor-pointer items-center gap-1 rounded-full border px-2.5 text-[11px] font-medium transition-colors ${
            enhancedDialectMode
              ? "border-[var(--accent-primary)]/40 bg-[var(--accent-primary-soft)] text-[var(--accent-primary-text)]"
              : "border-[var(--border-default)] bg-transparent text-[var(--text-muted)] hover:border-[var(--border-strong)] hover:text-[var(--text-secondary)]"
          }`}
        >
          <Sparkles className="h-3 w-3" aria-hidden="true" />
          <span className="hidden md:inline">Giọng vùng miền nâng cao</span>
          <span className="md:hidden">Vùng miền</span>
        </button>
      )}
    </div>
  );
}
