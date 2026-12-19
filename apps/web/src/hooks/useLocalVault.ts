"use client";

import { useCallback, useEffect, useState } from "react";
import type { AnimalDetail, EntityType } from "@/types/animal";

export const VAULT_STORAGE_KEY = "hn:vault:v1";
export const MAX_HISTORY_ITEMS = 50;
export const MAX_FAVORITE_ITEMS = 200;

export interface VaultItem {
  slug: string;
  canonical_name_vi: string;
  english_name: string | null;
  scientific_name: string | null;
  thumbnail_url: string | null;
  entity_type: EntityType;
  saved_at: number;
}

interface StoredVaultState {
  schemaVersion: 1;
  history: VaultItem[];
  favorites: VaultItem[];
}

const EMPTY_VAULT: StoredVaultState = {
  schemaVersion: 1,
  history: [],
  favorites: [],
};

function sanitizeItems(rawList: unknown, limit: number): VaultItem[] {
  if (!Array.isArray(rawList)) return [];
  const valid: VaultItem[] = [];
  const seen = new Set<string>();
  for (const entry of rawList) {
    if (!entry || typeof entry !== "object") continue;
    const item = entry as Partial<VaultItem>;
    if (
      typeof item.slug !== "string" ||
      !item.slug.trim() ||
      typeof item.canonical_name_vi !== "string" ||
      !item.canonical_name_vi.trim()
    ) {
      continue;
    }
    if (seen.has(item.slug)) continue;
    seen.add(item.slug);
    valid.push({
      slug: item.slug,
      canonical_name_vi: item.canonical_name_vi,
      english_name: typeof item.english_name === "string" ? item.english_name : null,
      scientific_name: typeof item.scientific_name === "string" ? item.scientific_name : null,
      thumbnail_url: typeof item.thumbnail_url === "string" ? item.thumbnail_url : null,
      entity_type: item.entity_type ?? "extant_animal",
      saved_at: typeof item.saved_at === "number" ? item.saved_at : Date.now(),
    });
    if (valid.length >= limit) break;
  }
  return valid;
}

function readVaultFromStorage(): StoredVaultState {
  if (typeof window === "undefined") return EMPTY_VAULT;
  try {
    const raw = window.localStorage.getItem(VAULT_STORAGE_KEY);
    if (!raw) return EMPTY_VAULT;
    const parsed = JSON.parse(raw) as Partial<StoredVaultState>;
    if (!parsed || typeof parsed !== "object" || parsed.schemaVersion !== 1) {
      return EMPTY_VAULT;
    }
    return {
      schemaVersion: 1,
      history: sanitizeItems(parsed.history, MAX_HISTORY_ITEMS),
      favorites: sanitizeItems(parsed.favorites, MAX_FAVORITE_ITEMS),
    };
  } catch {
    return EMPTY_VAULT;
  }
}

function writeVaultToStorage(state: StoredVaultState): void {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(VAULT_STORAGE_KEY, JSON.stringify(state));
  } catch {
    // Thử cắt bớt lịch sử cũ nếu localStorage gần đầy (QuotaExceededError)
    try {
      const compact: StoredVaultState = {
        schemaVersion: 1,
        history: state.history.slice(0, 15),
        favorites: state.favorites,
      };
      window.localStorage.setItem(VAULT_STORAGE_KEY, JSON.stringify(compact));
    } catch {
      // Bỏ qua an toàn khi localStorage bị chặn hoàn toàn
    }
  }
}

function toVaultItem(animal: AnimalDetail): VaultItem {
  const firstImg = animal.images[0];
  return {
    slug: animal.slug,
    canonical_name_vi: animal.canonical_name_vi,
    english_name: animal.english_name,
    scientific_name: animal.scientific_name,
    thumbnail_url: firstImg?.thumbnail_url || firstImg?.url || null,
    entity_type: animal.entity_type,
    saved_at: Date.now(),
  };
}

export interface UseLocalVaultReturn {
  history: VaultItem[];
  favorites: VaultItem[];
  isHydrated: boolean;
  isFavorite: (slug: string | null | undefined) => boolean;
  addHistory: (animal: AnimalDetail) => void;
  toggleFavorite: (animal: AnimalDetail) => boolean;
  removeHistoryItem: (slug: string) => void;
  removeFavoriteItem: (slug: string) => void;
  clearHistory: () => void;
}

export function useLocalVault(): UseLocalVaultReturn {
  const [vault, setVault] = useState<StoredVaultState>(EMPTY_VAULT);
  const [isHydrated, setIsHydrated] = useState(false);

  useEffect(() => {
    setVault(readVaultFromStorage());
    setIsHydrated(true);

    const handleStorage = (event: StorageEvent) => {
      if (event.key === VAULT_STORAGE_KEY || event.key === null) {
        setVault(readVaultFromStorage());
      }
    };
    window.addEventListener("storage", handleStorage);
    return () => window.removeEventListener("storage", handleStorage);
  }, []);

  const updateVault = useCallback((updater: (prev: StoredVaultState) => StoredVaultState) => {
    setVault((prev) => {
      const next = updater(prev);
      writeVaultToStorage(next);
      return next;
    });
  }, []);

  const addHistory = useCallback(
    (animal: AnimalDetail) => {
      if (animal.entity_type === "non_animal") return;
      const item = toVaultItem(animal);
      updateVault((prev) => {
        const filtered = prev.history.filter((x) => x.slug !== item.slug);
        return {
          ...prev,
          history: [item, ...filtered].slice(0, MAX_HISTORY_ITEMS),
        };
      });
    },
    [updateVault]
  );

  const toggleFavorite = useCallback(
    (animal: AnimalDetail): boolean => {
      let savedAfter = false;
      updateVault((prev) => {
        const exists = prev.favorites.some((x) => x.slug === animal.slug);
        if (exists) {
          savedAfter = false;
          return {
            ...prev,
            favorites: prev.favorites.filter((x) => x.slug !== animal.slug),
          };
        }
        savedAfter = true;
        const item = toVaultItem(animal);
        return {
          ...prev,
          favorites: [item, ...prev.favorites].slice(0, MAX_FAVORITE_ITEMS),
        };
      });
      return savedAfter;
    },
    [updateVault]
  );

  const removeHistoryItem = useCallback(
    (slug: string) => {
      updateVault((prev) => ({
        ...prev,
        history: prev.history.filter((x) => x.slug !== slug),
      }));
    },
    [updateVault]
  );

  const removeFavoriteItem = useCallback(
    (slug: string) => {
      updateVault((prev) => ({
        ...prev,
        favorites: prev.favorites.filter((x) => x.slug !== slug),
      }));
    },
    [updateVault]
  );

  const clearHistory = useCallback(() => {
    updateVault((prev) => ({
      ...prev,
      history: [],
    }));
  }, [updateVault]);

  const isFavorite = useCallback(
    (slug: string | null | undefined): boolean => {
      if (!slug) return false;
      return vault.favorites.some((x) => x.slug === slug);
    },
    [vault.favorites]
  );

  return {
    history: vault.history,
    favorites: vault.favorites,
    isHydrated,
    isFavorite,
    addHistory,
    toggleFavorite,
    removeHistoryItem,
    removeFavoriteItem,
    clearHistory,
  };
}
