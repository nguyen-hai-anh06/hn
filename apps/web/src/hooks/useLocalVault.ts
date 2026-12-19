"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { useAuth } from "@/contexts/AuthContext";
import {
  clearCloudHistory,
  removeCloudFavorite,
  removeCloudHistoryItem,
  syncCloudVault,
  upsertCloudFavorite,
  upsertCloudHistory,
} from "@/lib/api-client";
import { cacheOfflineAnimal, removeOfflineAnimal } from "@/lib/offline-vault";
import type { AnimalDetail, EntityType, VaultSyncItemResponse } from "@/types/animal";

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
  isSyncingCloud: boolean;
  isFavorite: (slug: string | null | undefined) => boolean;
  addHistory: (animal: AnimalDetail) => void;
  toggleFavorite: (animal: AnimalDetail) => boolean;
  removeHistoryItem: (slug: string) => void;
  removeFavoriteItem: (slug: string) => void;
  clearHistory: () => void;
}

function mapCloudItems(items: VaultSyncItemResponse[], limit: number): VaultItem[] {
  return items.slice(0, limit).map((item) => ({
    slug: item.slug,
    canonical_name_vi: item.canonical_name_vi,
    english_name: item.english_name,
    scientific_name: item.scientific_name,
    thumbnail_url: item.thumbnail_url,
    entity_type: item.entity_type,
    saved_at: item.saved_at,
  }));
}

export function useLocalVault(): UseLocalVaultReturn {
  const { accessToken } = useAuth();
  const [vault, setVault] = useState<StoredVaultState>(EMPTY_VAULT);
  const [isHydrated, setIsHydrated] = useState(false);
  const [isSyncingCloud, setIsSyncingCloud] = useState(false);
  const syncedTokenRef = useRef<string | null>(null);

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

  // Tự động đồng bộ 2 chiều với PostgreSQL khi người dùng đăng nhập
  useEffect(() => {
    if (!isHydrated || !accessToken) {
      if (!accessToken) {
        syncedTokenRef.current = null;
      }
      return;
    }
    if (syncedTokenRef.current === accessToken) return;
    syncedTokenRef.current = accessToken;

    let cancelled = false;
    setIsSyncingCloud(true);

    const snapshot = readVaultFromStorage();
    void syncCloudVault(accessToken, {
      history: snapshot.history.map((item) => ({ slug: item.slug, saved_at: item.saved_at })),
      favorites: snapshot.favorites.map((item) => ({ slug: item.slug, saved_at: item.saved_at })),
    })
      .then((cloudState) => {
        if (cancelled) return;
        const merged: StoredVaultState = {
          schemaVersion: 1,
          history: mapCloudItems(cloudState.history, MAX_HISTORY_ITEMS),
          favorites: mapCloudItems(cloudState.favorites, MAX_FAVORITE_ITEMS),
        };
        setVault(merged);
        writeVaultToStorage(merged);
      })
      .catch(() => {
        // Giữ nguyên dữ liệu cục bộ nếu mạng gián đoạn
      })
      .finally(() => {
        if (!cancelled) setIsSyncingCloud(false);
      });

    return () => {
      cancelled = true;
    };
  }, [accessToken, isHydrated]);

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
      if (accessToken) {
        void upsertCloudHistory(accessToken, item.slug).catch(() => undefined);
      }
    },
    [accessToken, updateVault]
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

      if (savedAfter) {
        void cacheOfflineAnimal(animal);
        if (accessToken) {
          void upsertCloudFavorite(accessToken, animal.slug).catch(() => undefined);
        }
      } else {
        void removeOfflineAnimal(animal.slug);
        if (accessToken) {
          void removeCloudFavorite(accessToken, animal.slug).catch(() => undefined);
        }
      }
      return savedAfter;
    },
    [accessToken, updateVault]
  );

  const removeHistoryItem = useCallback(
    (slug: string) => {
      updateVault((prev) => ({
        ...prev,
        history: prev.history.filter((x) => x.slug !== slug),
      }));
      if (accessToken) {
        void removeCloudHistoryItem(accessToken, slug).catch(() => undefined);
      }
    },
    [accessToken, updateVault]
  );

  const removeFavoriteItem = useCallback(
    (slug: string) => {
      updateVault((prev) => ({
        ...prev,
        favorites: prev.favorites.filter((x) => x.slug !== slug),
      }));
      void removeOfflineAnimal(slug);
      if (accessToken) {
        void removeCloudFavorite(accessToken, slug).catch(() => undefined);
      }
    },
    [accessToken, updateVault]
  );

  const clearHistory = useCallback(() => {
    updateVault((prev) => ({
      ...prev,
      history: [],
    }));
    if (accessToken) {
      void clearCloudHistory(accessToken).catch(() => undefined);
    }
  }, [accessToken, updateVault]);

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
    isSyncingCloud,
    isFavorite,
    addHistory,
    toggleFavorite,
    removeHistoryItem,
    removeFavoriteItem,
    clearHistory,
  };
}
