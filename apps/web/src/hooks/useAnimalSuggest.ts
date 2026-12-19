"use client";

import { useQueryClient } from "@tanstack/react-query";
import { useCallback, useEffect, useRef, useState } from "react";
import { suggestAnimals } from "@/lib/api-client";
import type { SuggestItem, SuggestResponse } from "@/types/animal";

const SUGGEST_DEBOUNCE_MS = 150;

export interface UseAnimalSuggestReturn {
  suggestions: SuggestItem[];
  isOpen: boolean;
  isSuggesting: boolean;
  activeIndex: number;
  setActiveIndex: React.Dispatch<React.SetStateAction<number>>;
  openSuggest: () => void;
  closeSuggest: () => void;
  suppressNextOpen: () => void;
}

export function useAnimalSuggest(query: string, enabled = true): UseAnimalSuggestReturn {
  const queryClient = useQueryClient();
  const [suggestions, setSuggestions] = useState<SuggestItem[]>([]);
  const [isOpen, setIsOpen] = useState(false);
  const [isSuggesting, setIsSuggesting] = useState(false);
  const [activeIndex, setActiveIndex] = useState(-1);

  const debounceRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const abortRef = useRef<AbortController | null>(null);

  const cancelInFlight = useCallback(() => {
    if (debounceRef.current) {
      clearTimeout(debounceRef.current);
      debounceRef.current = null;
    }
    abortRef.current?.abort();
  }, []);

  const closeSuggest = useCallback(() => {
    cancelInFlight();
    setIsOpen(false);
    setActiveIndex(-1);
  }, [cancelInFlight]);

  const openSuggest = useCallback(() => {
    if (enabled && suggestions.length > 0 && query.trim().length >= 2) {
      setIsOpen(true);
    }
  }, [enabled, query, suggestions.length]);

  const suppressNextOpen = useCallback(() => {
    cancelInFlight();
    setIsOpen(false);
    setActiveIndex(-1);
  }, [cancelInFlight]);

  useEffect(() => {
    if (!enabled) {
      cancelInFlight();
      setIsOpen(false);
      setIsSuggesting(false);
      setActiveIndex(-1);
      return;
    }

    const cleaned = query.trim().replace(/\s+/g, " ");
    if (cleaned.length < 2) {
      cancelInFlight();
      setSuggestions([]);
      setIsOpen(false);
      setIsSuggesting(false);
      setActiveIndex(-1);
      return;
    }

    if (debounceRef.current) clearTimeout(debounceRef.current);

    debounceRef.current = setTimeout(async () => {
      abortRef.current?.abort();
      const controller = new AbortController();
      abortRef.current = controller;

      const cacheKey = ["animal-suggest", cleaned.toLowerCase()];
      const cached = queryClient.getQueryData<SuggestResponse>(cacheKey);
      if (cached) {
        setSuggestions(cached.items);
        setIsOpen(cached.items.length > 0);
        setActiveIndex(-1);
        setIsSuggesting(false);
        return;
      }

      setIsSuggesting(true);
      try {
        const res = await suggestAnimals(cleaned, 8, controller.signal);
        if (controller.signal.aborted) return;
        queryClient.setQueryData(cacheKey, res);
        setSuggestions(res.items);
        setIsOpen(res.items.length > 0);
        setActiveIndex(-1);
      } catch {
        if (!controller.signal.aborted) {
          setSuggestions([]);
          setIsOpen(false);
        }
      } finally {
        if (!controller.signal.aborted) {
          setIsSuggesting(false);
        }
      }
    }, SUGGEST_DEBOUNCE_MS);

    return () => {
      if (debounceRef.current) {
        clearTimeout(debounceRef.current);
      }
    };
  }, [cancelInFlight, enabled, query, queryClient]);

  useEffect(() => {
    return () => {
      if (debounceRef.current) clearTimeout(debounceRef.current);
      abortRef.current?.abort();
    };
  }, []);

  return {
    suggestions,
    isOpen,
    isSuggesting,
    activeIndex,
    setActiveIndex,
    openSuggest,
    closeSuggest,
    suppressNextOpen,
  };
}
