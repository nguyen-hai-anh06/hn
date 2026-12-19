"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import type { AnimalAudio } from "@/types/animal";

export type ActiveAudioSource = "none" | "tts_vi" | "tts_en" | "tts_desc" | "animal_call";

function pickVoice(voices: SpeechSynthesisVoice[], prefix: string): SpeechSynthesisVoice | null {
  const lower = prefix.toLowerCase();
  const exact = voices.find((v) => v.lang.toLowerCase() === lower);
  if (exact) return exact;
  const langPrefix = lower.split("-")[0] ?? lower;
  return voices.find((v) => v.lang.toLowerCase().startsWith(langPrefix)) ?? null;
}

export interface UseAudioControllerReturn {
  activeSource: ActiveAudioSource;
  supportsTTS: boolean;
  callProgress: number;
  audioError: string | null;
  playTts: (source: "tts_vi" | "tts_en" | "tts_desc", text: string, lang: string) => void;
  playAnimalCall: (clip: AnimalAudio) => void;
  stopAll: () => void;
}

export function useAudioController(animalSlug: string): UseAudioControllerReturn {
  const [activeSource, setActiveSource] = useState<ActiveAudioSource>("none");
  const [supportsTTS, setSupportsTTS] = useState(false);
  const [callProgress, setCallProgress] = useState(0);
  const [audioError, setAudioError] = useState<string | null>(null);

  const audioElRef = useRef<HTMLAudioElement | null>(null);
  const voicesRef = useRef<SpeechSynthesisVoice[]>([]);
  const mountedRef = useRef(true);

  const stopAll = useCallback(() => {
    if (typeof window !== "undefined" && "speechSynthesis" in window) {
      try {
        window.speechSynthesis.cancel();
      } catch {
        // ignore speechSynthesis cancel failures
      }
    }
    if (audioElRef.current) {
      try {
        audioElRef.current.pause();
        audioElRef.current.currentTime = 0;
      } catch {
        // ignore element reset errors
      }
      audioElRef.current.onended = null;
      audioElRef.current.onerror = null;
      audioElRef.current.ontimeupdate = null;
      audioElRef.current = null;
    }
    setActiveSource("none");
    setCallProgress(0);
  }, []);

  useEffect(() => {
    mountedRef.current = true;
    if (typeof window !== "undefined" && "speechSynthesis" in window) {
      setSupportsTTS(true);
      const loadVoices = () => {
        try {
          voicesRef.current = window.speechSynthesis.getVoices();
        } catch {
          voicesRef.current = [];
        }
      };
      loadVoices();
      window.speechSynthesis.addEventListener?.("voiceschanged", loadVoices);
      return () => {
        mountedRef.current = false;
        window.speechSynthesis.removeEventListener?.("voiceschanged", loadVoices);
        stopAll();
      };
    }
    return () => {
      mountedRef.current = false;
      stopAll();
    };
  }, [stopAll]);

  // Tự động dừng âm thanh khi người dùng chuyển sang loài khác
  useEffect(() => {
    stopAll();
    setAudioError(null);
  }, [animalSlug, stopAll]);

  const playTts = useCallback(
    (source: "tts_vi" | "tts_en" | "tts_desc", text: string, lang: string) => {
      const cleaned = text.trim();
      if (!cleaned) return;

      if (activeSource === source) {
        stopAll();
        return;
      }

      stopAll();
      setAudioError(null);

      if (
        typeof window === "undefined" ||
        !("speechSynthesis" in window) ||
        typeof SpeechSynthesisUtterance === "undefined"
      ) {
        setAudioError("Trình duyệt hiện tại không hỗ trợ đọc giọng nói.");
        return;
      }

      const utterance = new SpeechSynthesisUtterance(cleaned);
      utterance.lang = lang;
      utterance.rate = source === "tts_desc" ? 0.96 : 0.92;

      const availableVoices = voicesRef.current.length
        ? voicesRef.current
        : window.speechSynthesis.getVoices();
      const matchedVoice = pickVoice(availableVoices, lang);
      if (matchedVoice) {
        utterance.voice = matchedVoice;
      }

      utterance.onend = () => {
        if (mountedRef.current) {
          setActiveSource((prev) => (prev === source ? "none" : prev));
        }
      };
      utterance.onerror = () => {
        if (mountedRef.current) {
          setActiveSource((prev) => (prev === source ? "none" : prev));
        }
      };

      setActiveSource(source);
      window.speechSynthesis.speak(utterance);
    },
    [activeSource, stopAll]
  );

  const playAnimalCall = useCallback(
    (clip: AnimalAudio) => {
      if (activeSource === "animal_call") {
        stopAll();
        return;
      }

      stopAll();
      setAudioError(null);

      if (typeof Audio === "undefined") {
        setAudioError("Trình duyệt không hỗ trợ phát tệp âm thanh.");
        return;
      }

      const audio = new Audio(clip.url);
      audioElRef.current = audio;

      audio.ontimeupdate = () => {
        if (!mountedRef.current) return;
        if (audio.duration && Number.isFinite(audio.duration) && audio.duration > 0) {
          setCallProgress(Math.min(1, audio.currentTime / audio.duration));
        }
      };
      audio.onended = () => {
        if (mountedRef.current) {
          setActiveSource("none");
          setCallProgress(0);
          audioElRef.current = null;
        }
      };
      audio.onerror = () => {
        if (mountedRef.current) {
          setActiveSource("none");
          setCallProgress(0);
          setAudioError("Không tải được tệp tiếng kêu từ nguồn ngoài.");
          audioElRef.current = null;
        }
      };

      setActiveSource("animal_call");
      void audio.play().catch(() => {
        if (mountedRef.current) {
          setActiveSource("none");
          setAudioError("Trình duyệt chưa thể phát tiếng kêu này.");
          audioElRef.current = null;
        }
      });
    },
    [activeSource, stopAll]
  );

  return {
    activeSource,
    supportsTTS,
    callProgress,
    audioError,
    playTts,
    playAnimalCall,
    stopAll,
  };
}
