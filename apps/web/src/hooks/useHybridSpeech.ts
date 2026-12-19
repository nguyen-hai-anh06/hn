"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { ApiClientError, transcribeAudio } from "@/lib/api-client";
import type { InputMethod, SourceLang } from "@/types/animal";

export type VoiceStatus = "idle" | "listening_web" | "recording_fallback" | "transcribing";

interface SpeechRecognitionAlternativeLike {
  transcript: string;
}

interface SpeechRecognitionResultLike {
  isFinal: boolean;
  length: number;
  [index: number]: SpeechRecognitionAlternativeLike | undefined;
}

interface SpeechRecognitionEventLike {
  resultIndex: number;
  results: {
    length: number;
    [index: number]: SpeechRecognitionResultLike | undefined;
  };
}

interface SpeechRecognitionErrorEventLike {
  error: string;
}

interface BrowserSpeechRecognition {
  lang: string;
  interimResults: boolean;
  continuous: boolean;
  maxAlternatives: number;
  onresult: ((event: SpeechRecognitionEventLike) => void) | null;
  onerror: ((event: SpeechRecognitionErrorEventLike) => void) | null;
  onend: (() => void) | null;
  start: () => void;
  stop: () => void;
  abort: () => void;
}

type SpeechRecognitionConstructor = new () => BrowserSpeechRecognition;

const MAX_FALLBACK_SECONDS = 10;
const SILENCE_THRESHOLD = 0.015;
const SILENCE_STOP_MS = 2000;
const MIN_SPEECH_BEFORE_SILENCE_MS = 1200;

function getSpeechRecognitionCtor(): SpeechRecognitionConstructor | null {
  if (typeof window === "undefined") return null;
  const win = window as unknown as {
    SpeechRecognition?: SpeechRecognitionConstructor;
    webkitSpeechRecognition?: SpeechRecognitionConstructor;
  };
  return win.SpeechRecognition ?? win.webkitSpeechRecognition ?? null;
}

function pickSupportedAudioMime(): string {
  if (typeof MediaRecorder === "undefined" || typeof MediaRecorder.isTypeSupported !== "function") {
    return "";
  }
  const candidates = [
    "audio/webm;codecs=opus",
    "audio/webm",
    "audio/ogg;codecs=opus",
    "audio/ogg",
    "audio/mp4",
  ];
  for (const mime of candidates) {
    if (MediaRecorder.isTypeSupported(mime)) {
      return mime;
    }
  }
  return "";
}

export interface UseHybridSpeechOptions {
  sourceLang: SourceLang;
  onInterimText?: (text: string) => void;
  onFinalTranscript: (text: string, method: InputMethod) => void;
}

export interface UseHybridSpeechReturn {
  status: VoiceStatus;
  interimText: string;
  voiceError: string | null;
  isPermissionDenied: boolean;
  enhancedDialectMode: boolean;
  setEnhancedDialectMode: (next: boolean) => void;
  elapsedSeconds: number;
  maxSeconds: number;
  supportsWebSpeech: boolean;
  toggleListening: () => void;
  stopListening: () => void;
  clearVoiceError: () => void;
}

export function useHybridSpeech({
  sourceLang,
  onInterimText,
  onFinalTranscript,
}: UseHybridSpeechOptions): UseHybridSpeechReturn {
  const [status, setStatus] = useState<VoiceStatus>("idle");
  const [interimText, setInterimText] = useState("");
  const [voiceError, setVoiceError] = useState<string | null>(null);
  const [isPermissionDenied, setIsPermissionDenied] = useState(false);
  const [enhancedDialectMode, setEnhancedDialectMode] = useState(false);
  const [elapsedSeconds, setElapsedSeconds] = useState(0);
  const [supportsWebSpeech, setSupportsWebSpeech] = useState(false);

  const recognitionRef = useRef<BrowserSpeechRecognition | null>(null);
  const recorderRef = useRef<MediaRecorder | null>(null);
  const mediaStreamRef = useRef<MediaStream | null>(null);
  const chunksRef = useRef<Blob[]>([]);
  const timerIntervalRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const autoStopTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const audioCtxRef = useRef<AudioContext | null>(null);
  const silenceRafRef = useRef<number | null>(null);
  const uploadAbortRef = useRef<AbortController | null>(null);
  const manualStopWebRef = useRef(false);
  const isMountedRef = useRef(true);

  useEffect(() => {
    setSupportsWebSpeech(getSpeechRecognitionCtor() !== null);
  }, []);

  const cleanupFallbackResources = useCallback(() => {
    if (timerIntervalRef.current) {
      clearInterval(timerIntervalRef.current);
      timerIntervalRef.current = null;
    }
    if (autoStopTimerRef.current) {
      clearTimeout(autoStopTimerRef.current);
      autoStopTimerRef.current = null;
    }
    if (silenceRafRef.current !== null && typeof cancelAnimationFrame === "function") {
      cancelAnimationFrame(silenceRafRef.current);
      silenceRafRef.current = null;
    }
    if (audioCtxRef.current) {
      void audioCtxRef.current.close().catch(() => {});
      audioCtxRef.current = null;
    }
    if (mediaStreamRef.current) {
      mediaStreamRef.current.getTracks().forEach((track) => track.stop());
      mediaStreamRef.current = null;
    }
  }, []);

  useEffect(() => {
    isMountedRef.current = true;
    return () => {
      isMountedRef.current = false;
      recognitionRef.current?.abort();
      if (recorderRef.current && recorderRef.current.state !== "inactive") {
        try {
          recorderRef.current.stop();
        } catch {
          // ignore cleanup stop errors
        }
      }
      uploadAbortRef.current?.abort();
      cleanupFallbackResources();
    };
  }, [cleanupFallbackResources]);

  const stopListening = useCallback(() => {
    if (recognitionRef.current) {
      manualStopWebRef.current = true;
      try {
        recognitionRef.current.stop();
      } catch {
        // ignore if already ended
      }
      recognitionRef.current = null;
      setStatus("idle");
      setInterimText("");
    }
    if (recorderRef.current && recorderRef.current.state === "recording") {
      try {
        recorderRef.current.stop();
      } catch {
        cleanupFallbackResources();
        setStatus("idle");
      }
    }
  }, [cleanupFallbackResources]);

  const startFallbackRecording = useCallback(async () => {
    if (
      typeof navigator === "undefined" ||
      !navigator.mediaDevices?.getUserMedia ||
      typeof MediaRecorder === "undefined"
    ) {
      setVoiceError("Trình duyệt hiện tại không hỗ trợ ghi âm micro. Bạn hãy gõ tên loài vật nhé.");
      setStatus("idle");
      return;
    }

    setVoiceError(null);
    setIsPermissionDenied(false);
    setInterimText("");
    setElapsedSeconds(0);
    chunksRef.current = [];

    let stream: MediaStream;
    try {
      stream = await navigator.mediaDevices.getUserMedia({ audio: true });
    } catch (err) {
      const errName = err instanceof DOMException ? err.name : "";
      if (errName === "NotAllowedError" || errName === "PermissionDeniedError") {
        setIsPermissionDenied(true);
        setVoiceError(
          "Trình duyệt đang chặn Micro. Bạn hãy bấm biểu tượng ổ khóa trên thanh địa chỉ để cho phép, hoặc nhập chữ trực tiếp nhé."
        );
      } else if (errName === "NotFoundError" || errName === "DevicesNotFoundError") {
        setVoiceError("Không tìm thấy micro trên thiết bị của bạn.");
      } else {
        setVoiceError("Không thể khởi động micro lúc này, bạn thử nhập chữ nhé.");
      }
      setStatus("idle");
      return;
    }

    if (!isMountedRef.current) {
      stream.getTracks().forEach((t) => t.stop());
      return;
    }

    mediaStreamRef.current = stream;
    const preferredMime = pickSupportedAudioMime();
    const recorder = preferredMime
      ? new MediaRecorder(stream, { mimeType: preferredMime })
      : new MediaRecorder(stream);
    recorderRef.current = recorder;

    recorder.ondataavailable = (event: BlobEvent) => {
      if (event.data && event.data.size > 0) {
        chunksRef.current.push(event.data);
      }
    };

    recorder.onstop = async () => {
      const mimeType = recorder.mimeType || preferredMime || "audio/webm";
      const chunks = chunksRef.current;
      chunksRef.current = [];
      recorderRef.current = null;
      cleanupFallbackResources();

      if (!isMountedRef.current) return;

      const blob = new Blob(chunks, { type: mimeType });
      if (blob.size < 64) {
        setVoiceError("Đoạn ghi âm quá ngắn, bạn hãy giữ và nói rõ tên loài vật nhé.");
        setStatus("idle");
        return;
      }

      setStatus("transcribing");
      uploadAbortRef.current?.abort();
      const controller = new AbortController();
      uploadAbortRef.current = controller;

      try {
        const res = await transcribeAudio(blob, sourceLang, controller.signal);
        if (!isMountedRef.current || controller.signal.aborted) return;

        const cleaned = res.text.trim();
        if (!cleaned) {
          setVoiceError("Không nghe rõ tên loài vật trong đoạn ghi âm, bạn thử nói lại nhé.");
          setStatus("idle");
          return;
        }
        setStatus("idle");
        onFinalTranscript(cleaned, "voice_api");
      } catch (err) {
        if (err instanceof DOMException && err.name === "AbortError") return;
        if (!isMountedRef.current) return;
        const msg =
          err instanceof ApiClientError
            ? err.message
            : "Không thể nhận diện giọng nói lúc này, bạn thử gõ chữ nhé.";
        setVoiceError(msg);
        setStatus("idle");
      }
    };

    setStatus("recording_fallback");
    recorder.start(250);

    const startedAt = Date.now();
    timerIntervalRef.current = setInterval(() => {
      const secs = Math.min(MAX_FALLBACK_SECONDS, Math.floor((Date.now() - startedAt) / 1000));
      setElapsedSeconds(secs);
    }, 250);

    autoStopTimerRef.current = setTimeout(() => {
      if (recorder.state === "recording") {
        recorder.stop();
      }
    }, MAX_FALLBACK_SECONDS * 1000);

    // Tự ngắt khi im lặng sau khi đã nói (tùy chọn an toàn nếu có AudioContext)
    try {
      const AudioCtx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
      if (AudioCtx) {
        const ctx = new AudioCtx();
        audioCtxRef.current = ctx;
        const src = ctx.createMediaStreamSource(stream);
        const analyser = ctx.createAnalyser();
        analyser.fftSize = 512;
        src.connect(analyser);

        const buf = new Uint8Array(analyser.fftSize);
        let heardSpeech = false;
        let silenceStart: number | null = null;

        const monitorSilence = () => {
          if (recorder.state !== "recording") return;
          analyser.getByteTimeDomainData(buf);
          let sumSq = 0;
          for (let i = 0; i < buf.length; i += 1) {
            const sample = ((buf[i] ?? 128) - 128) / 128;
            sumSq += sample * sample;
          }
          const rms = Math.sqrt(sumSq / buf.length);
          const now = Date.now();

          if (rms >= SILENCE_THRESHOLD) {
            heardSpeech = true;
            silenceStart = null;
          } else if (heardSpeech && now - startedAt >= MIN_SPEECH_BEFORE_SILENCE_MS) {
            if (silenceStart === null) {
              silenceStart = now;
            } else if (now - silenceStart >= SILENCE_STOP_MS) {
              recorder.stop();
              return;
            }
          }
          silenceRafRef.current = requestAnimationFrame(monitorSilence);
        };
        silenceRafRef.current = requestAnimationFrame(monitorSilence);
      }
    } catch {
      // Bỏ qua nếu môi trường test / browser không hỗ trợ AudioContext
    }
  }, [cleanupFallbackResources, onFinalTranscript, sourceLang]);

  const startWebSpeech = useCallback(() => {
    const Ctor = getSpeechRecognitionCtor();
    if (!Ctor) {
      void startFallbackRecording();
      return;
    }

    setVoiceError(null);
    setIsPermissionDenied(false);
    setInterimText("");
    manualStopWebRef.current = false;

    const recognition = new Ctor();
    recognition.lang = sourceLang === "en" ? "en-US" : "vi-VN";
    recognition.interimResults = true;
    recognition.continuous = false;
    recognition.maxAlternatives = 1;
    recognitionRef.current = recognition;

    let handledFinal = false;

    recognition.onresult = (event: SpeechRecognitionEventLike) => {
      let interim = "";
      let finalChunk = "";
      for (let i = event.resultIndex; i < event.results.length; i += 1) {
        const res = event.results[i];
        const alt = res?.[0];
        if (!res || !alt) continue;
        if (res.isFinal) {
          finalChunk += alt.transcript;
        } else {
          interim += alt.transcript;
        }
      }

      if (interim) {
        const trimmedInterim = interim.trim();
        setInterimText(trimmedInterim);
        onInterimText?.(trimmedInterim);
      }

      if (finalChunk.trim()) {
        handledFinal = true;
        const finalText = finalChunk.trim();
        setInterimText("");
        setStatus("idle");
        recognitionRef.current = null;
        onFinalTranscript(finalText, "voice_web");
      }
    };

    recognition.onerror = (event: SpeechRecognitionErrorEventLike) => {
      recognitionRef.current = null;
      setInterimText("");
      if (event.error === "not-allowed") {
        setIsPermissionDenied(true);
        setVoiceError(
          "Trình duyệt đang chặn Micro. Bạn hãy bấm biểu tượng ổ khóa trên thanh địa chỉ để cho phép, hoặc nhập chữ trực tiếp nhé."
        );
        setStatus("idle");
        return;
      }
      if (
        event.error === "network" ||
        event.error === "service-not-allowed" ||
        event.error === "language-not-supported"
      ) {
        // Tự chuyển sang Backend STT Fallback khi dịch vụ Web Speech của trình duyệt gặp lỗi
        void startFallbackRecording();
        return;
      }
      if (event.error === "no-speech") {
        setVoiceError("Chưa nghe rõ tiếng nói, bạn bấm micro và nói lại nhé.");
      } else if (event.error === "audio-capture") {
        setVoiceError("Không tìm thấy micro khả dụng trên thiết bị.");
      } else if (!manualStopWebRef.current && event.error !== "aborted") {
        setVoiceError("Nhận diện giọng nói bị gián đoạn, bạn thử lại hoặc nhập chữ nhé.");
      }
      setStatus("idle");
    };

    recognition.onend = () => {
      recognitionRef.current = null;
      setInterimText("");
      if (!handledFinal && isMountedRef.current) {
        setStatus((prev) => (prev === "listening_web" ? "idle" : prev));
      }
    };

    try {
      setStatus("listening_web");
      recognition.start();
    } catch {
      recognitionRef.current = null;
      void startFallbackRecording();
    }
  }, [onFinalTranscript, onInterimText, sourceLang, startFallbackRecording]);

  const toggleListening = useCallback(() => {
    if (status === "transcribing") return;
    if (status === "listening_web" || status === "recording_fallback") {
      stopListening();
      return;
    }
    if (!enhancedDialectMode && getSpeechRecognitionCtor()) {
      startWebSpeech();
    } else {
      void startFallbackRecording();
    }
  }, [enhancedDialectMode, startFallbackRecording, startWebSpeech, status, stopListening]);

  const clearVoiceError = useCallback(() => {
    setVoiceError(null);
    setIsPermissionDenied(false);
  }, []);

  return {
    status,
    interimText,
    voiceError,
    isPermissionDenied,
    enhancedDialectMode,
    setEnhancedDialectMode,
    elapsedSeconds,
    maxSeconds: MAX_FALLBACK_SECONDS,
    supportsWebSpeech,
    toggleListening,
    stopListening,
    clearVoiceError,
  };
}
