"use client";

import { useQueryClient } from "@tanstack/react-query";
import { useCallback, useEffect, useRef, useState } from "react";
import {
  ApiClientError,
  fetchAnimalBySlug,
  fetchRandomAnimal,
  lookupAnimal,
} from "@/lib/api-client";
import { findOfflineAnimalByQuery, getOfflineAnimalBySlug } from "@/lib/offline-vault";
import type { InputMethod, LookupResponse, SourceLang } from "@/types/animal";

const DEBOUNCE_MS = 500;

export interface UseAnimalLookupReturn {
  query: string;
  setQuery: (next: string) => void;
  sourceLang: SourceLang;
  setSourceLang: (lang: SourceLang) => void;
  result: LookupResponse | null;
  isOfflineResult: boolean;
  isLoading: boolean;
  isSlowLoading: boolean;
  errorMessage: string | null;
  submitLookup: (overrideQuery?: string, method?: InputMethod) => Promise<void>;
  loadBySlug: (slug: string) => Promise<void>;
  triggerRandom: () => Promise<void>;
  clearAll: () => void;
  retryLast: () => Promise<void>;
}

export function useAnimalLookup(
  initialResult: LookupResponse | null = null
): UseAnimalLookupReturn {
  const queryClient = useQueryClient();
  const [query, setQueryState] = useState<string>(initialResult?.animal?.canonical_name_vi ?? "");
  const [sourceLang, setSourceLang] = useState<SourceLang>("auto");
  const [result, setResult] = useState<LookupResponse | null>(initialResult);
  const [isOfflineResult, setIsOfflineResult] = useState(false);
  const [isLoading, setIsLoading] = useState(false);
  const [isSlowLoading, setIsSlowLoading] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  const abortRef = useRef<AbortController | null>(null);
  const debounceTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const slowTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const lastSubmittedRef = useRef<string>(
    initialResult?.animal?.canonical_name_vi.trim().toLowerCase() ?? ""
  );
  const lastMethodRef = useRef<InputMethod>("text");
  const suppressAutoDebounceRef = useRef<boolean>(false);

  const clearTimers = useCallback(() => {
    if (debounceTimerRef.current) {
      clearTimeout(debounceTimerRef.current);
      debounceTimerRef.current = null;
    }
    if (slowTimerRef.current) {
      clearTimeout(slowTimerRef.current);
      slowTimerRef.current = null;
    }
  }, []);

  const executeLookup = useCallback(
    async (rawText: string, method: InputMethod, lang: SourceLang) => {
      const cleaned = rawText.trim().replace(/\s+/g, " ");
      if (cleaned.length < 2) {
        return;
      }

      if (abortRef.current) {
        abortRef.current.abort();
      }
      const controller = new AbortController();
      abortRef.current = controller;

      lastSubmittedRef.current = `${lang}:${cleaned.toLowerCase()}`;
      lastMethodRef.current = method;
      setIsLoading(true);
      setIsSlowLoading(false);
      setIsOfflineResult(false);
      setErrorMessage(null);

      if (slowTimerRef.current) {
        clearTimeout(slowTimerRef.current);
      }
      slowTimerRef.current = setTimeout(() => {
        setIsSlowLoading(true);
      }, 1200);

      const cacheKey = ["animal-lookup", lang, cleaned.toLowerCase()];

      try {
        if (typeof navigator !== "undefined" && navigator.onLine === false) {
          const offlineAnimal = await findOfflineAnimalByQuery(cleaned);
          if (offlineAnimal) {
            setResult({
              result_type: offlineAnimal.entity_type,
              query: cleaned,
              detected_lang: "vi",
              cache_hit: true,
              animal: offlineAnimal,
            });
            setIsOfflineResult(true);
            return;
          }
          const memCached = queryClient.getQueryData<LookupResponse>(cacheKey);
          if (memCached) {
            setResult(memCached);
            setIsOfflineResult(true);
            return;
          }
          throw new ApiClientError(
            "Bạn đang ngoại tuyến và loài này chưa được lưu sẵn trong mục Đã lưu.",
            "NETWORK_ERROR",
            0
          );
        }

        const cached = queryClient.getQueryData<LookupResponse>(cacheKey);
        if (cached) {
          setResult(cached);
          setIsOfflineResult(false);
          setIsLoading(false);
          setIsSlowLoading(false);
          if (slowTimerRef.current) clearTimeout(slowTimerRef.current);
          return;
        }

        const data = await lookupAnimal(
          { query: cleaned, source_lang: lang, input_method: method },
          controller.signal
        );
        if (controller.signal.aborted) return;

        queryClient.setQueryData(cacheKey, data);
        setIsOfflineResult(false);
        setResult(data);
      } catch (err) {
        if (err instanceof DOMException && err.name === "AbortError") {
          return;
        }
        const isNetworkFailure =
          (err instanceof ApiClientError && err.code === "NETWORK_ERROR") ||
          (typeof navigator !== "undefined" && navigator.onLine === false);
        if (isNetworkFailure) {
          const offlineAnimal = await findOfflineAnimalByQuery(cleaned);
          if (offlineAnimal) {
            setResult({
              result_type: offlineAnimal.entity_type,
              query: cleaned,
              detected_lang: "vi",
              cache_hit: true,
              animal: offlineAnimal,
            });
            setIsOfflineResult(true);
            setErrorMessage(null);
            return;
          }
        }
        const msg =
          err instanceof ApiClientError
            ? err.message
            : "Đã xảy ra lỗi khi tra cứu, vui lòng thử lại.";
        setErrorMessage(msg);
      } finally {
        if (!controller.signal.aborted) {
          setIsLoading(false);
          setIsSlowLoading(false);
          if (slowTimerRef.current) {
            clearTimeout(slowTimerRef.current);
            slowTimerRef.current = null;
          }
        }
      }
    },
    [queryClient]
  );

  // Tự động tra cứu sau khi người dùng dừng gõ 500ms
  useEffect(() => {
    if (suppressAutoDebounceRef.current) {
      suppressAutoDebounceRef.current = false;
      return;
    }

    const cleaned = query.trim().replace(/\s+/g, " ");
    if (cleaned.length < 2) {
      if (debounceTimerRef.current) clearTimeout(debounceTimerRef.current);
      return;
    }

    const requestSignature = `${sourceLang}:${cleaned.toLowerCase()}`;
    if (requestSignature === lastSubmittedRef.current) {
      return;
    }

    if (debounceTimerRef.current) clearTimeout(debounceTimerRef.current);
    debounceTimerRef.current = setTimeout(() => {
      void executeLookup(cleaned, "text", sourceLang);
    }, DEBOUNCE_MS);

    return () => {
      if (debounceTimerRef.current) {
        clearTimeout(debounceTimerRef.current);
      }
    };
  }, [query, sourceLang, executeLookup]);

  useEffect(() => {
    return () => {
      clearTimers();
      abortRef.current?.abort();
    };
  }, [clearTimers]);

  const setQuery = useCallback((next: string) => {
    const sliced = next.slice(0, 100);
    setQueryState(sliced);
    if (!sliced.trim()) {
      abortRef.current?.abort();
      lastSubmittedRef.current = "";
      setResult(null);
      setErrorMessage(null);
      setIsLoading(false);
      setIsSlowLoading(false);
    }
  }, []);

  const submitLookup = useCallback(
    async (overrideQuery?: string, method: InputMethod = "text") => {
      if (debounceTimerRef.current) {
        clearTimeout(debounceTimerRef.current);
        debounceTimerRef.current = null;
      }
      const target = (overrideQuery ?? query).slice(0, 100);
      if (overrideQuery !== undefined) {
        suppressAutoDebounceRef.current = true;
        setQueryState(target);
      }
      await executeLookup(target, method, sourceLang);
    },
    [query, sourceLang, executeLookup]
  );

  const loadBySlug = useCallback(
    async (slug: string) => {
      if (debounceTimerRef.current) clearTimeout(debounceTimerRef.current);
      abortRef.current?.abort();
      const controller = new AbortController();
      abortRef.current = controller;

      setIsLoading(true);
      setIsSlowLoading(false);
      setIsOfflineResult(false);
      setErrorMessage(null);

      try {
        if (typeof navigator !== "undefined" && navigator.onLine === false) {
          const offlineAnimal = await getOfflineAnimalBySlug(slug);
          if (offlineAnimal) {
            suppressAutoDebounceRef.current = true;
            setQueryState(offlineAnimal.canonical_name_vi);
            lastSubmittedRef.current = `${sourceLang}:${offlineAnimal.canonical_name_vi.toLowerCase()}`;
            setIsOfflineResult(true);
            setResult({
              result_type: offlineAnimal.entity_type,
              query: offlineAnimal.canonical_name_vi,
              detected_lang: "vi",
              cache_hit: true,
              animal: offlineAnimal,
            });
            return;
          }
        }

        const animal = await fetchAnimalBySlug(slug, controller.signal);
        if (controller.signal.aborted) return;

        suppressAutoDebounceRef.current = true;
        setQueryState(animal.canonical_name_vi);
        lastSubmittedRef.current = `${sourceLang}:${animal.canonical_name_vi.toLowerCase()}`;
        setIsOfflineResult(false);
        setResult({
          result_type: animal.entity_type,
          query: animal.canonical_name_vi,
          detected_lang: "vi",
          cache_hit: true,
          animal,
        });
      } catch (err) {
        if (err instanceof DOMException && err.name === "AbortError") return;
        const isNetworkFailure =
          (err instanceof ApiClientError && err.code === "NETWORK_ERROR") ||
          (typeof navigator !== "undefined" && navigator.onLine === false);
        if (isNetworkFailure) {
          const offlineAnimal = await getOfflineAnimalBySlug(slug);
          if (offlineAnimal) {
            suppressAutoDebounceRef.current = true;
            setQueryState(offlineAnimal.canonical_name_vi);
            lastSubmittedRef.current = `${sourceLang}:${offlineAnimal.canonical_name_vi.toLowerCase()}`;
            setIsOfflineResult(true);
            setResult({
              result_type: offlineAnimal.entity_type,
              query: offlineAnimal.canonical_name_vi,
              detected_lang: "vi",
              cache_hit: true,
              animal: offlineAnimal,
            });
            setErrorMessage(null);
            return;
          }
        }
        const msg =
          err instanceof ApiClientError ? err.message : "Không thể tải thông tin loài vật lúc này.";
        setErrorMessage(msg);
      } finally {
        if (!controller.signal.aborted) {
          setIsLoading(false);
          setIsSlowLoading(false);
        }
      }
    },
    [sourceLang]
  );

  const triggerRandom = useCallback(async () => {
    if (debounceTimerRef.current) clearTimeout(debounceTimerRef.current);
    abortRef.current?.abort();
    const controller = new AbortController();
    abortRef.current = controller;

    setIsLoading(true);
    setIsSlowLoading(false);
    setErrorMessage(null);

    try {
      const currentSlug = result?.animal?.slug;
      const data = await fetchRandomAnimal(currentSlug, false, controller.signal);
      if (controller.signal.aborted) return;

      const nextName = data.animal?.canonical_name_vi ?? data.query;
      suppressAutoDebounceRef.current = true;
      setQueryState(nextName);
      lastSubmittedRef.current = `${sourceLang}:${nextName.toLowerCase()}`;
      setResult(data);
    } catch (err) {
      if (err instanceof DOMException && err.name === "AbortError") return;
      const msg =
        err instanceof ApiClientError ? err.message : "Không thể lấy loài vật ngẫu nhiên lúc này.";
      setErrorMessage(msg);
    } finally {
      if (!controller.signal.aborted) {
        setIsLoading(false);
        setIsSlowLoading(false);
      }
    }
  }, [result?.animal?.slug, sourceLang]);

  const clearAll = useCallback(() => {
    clearTimers();
    abortRef.current?.abort();
    lastSubmittedRef.current = "";
    setQueryState("");
    setResult(null);
    setIsOfflineResult(false);
    setErrorMessage(null);
    setIsLoading(false);
    setIsSlowLoading(false);
  }, [clearTimers]);

  const retryLast = useCallback(async () => {
    const cleaned = query.trim();
    if (cleaned.length >= 2) {
      lastSubmittedRef.current = "";
      await executeLookup(cleaned, lastMethodRef.current, sourceLang);
    } else {
      await triggerRandom();
    }
  }, [query, sourceLang, executeLookup, triggerRandom]);

  return {
    query,
    setQuery,
    sourceLang,
    setSourceLang,
    result,
    isOfflineResult,
    isLoading,
    isSlowLoading,
    errorMessage,
    submitLookup,
    loadBySlug,
    triggerRandom,
    clearAll,
    retryLast,
  };
}
