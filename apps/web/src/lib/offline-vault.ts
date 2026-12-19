import type { AnimalDetail } from "@/types/animal";

const DB_NAME = "hn-offline-db";
const DB_VERSION = 1;
const STORE_NAME = "animals";
export const OFFLINE_MEDIA_CACHE = "hn-offline-media-v1";

interface OfflineAnimalRecord {
  slug: string;
  cached_at: number;
  animal: AnimalDetail;
}

export function normalizeOfflineQuery(raw: string): string {
  return raw
    .trim()
    .toLowerCase()
    .replace(/đ/g, "d")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/\s+/g, " ");
}

function openOfflineDb(): Promise<IDBDatabase | null> {
  if (typeof window === "undefined" || typeof window.indexedDB === "undefined") {
    return Promise.resolve(null);
  }

  return new Promise((resolve) => {
    try {
      const request = window.indexedDB.open(DB_NAME, DB_VERSION);
      request.onupgradeneeded = () => {
        const db = request.result;
        if (!db.objectStoreNames.contains(STORE_NAME)) {
          db.createObjectStore(STORE_NAME, { keyPath: "slug" });
        }
      };
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => resolve(null);
    } catch {
      resolve(null);
    }
  });
}

function toProxiedPath(rawUrl: string): string {
  return `/api/media-proxy?url=${encodeURIComponent(rawUrl)}`;
}

async function warmOfflineImageCache(animal: AnimalDetail): Promise<void> {
  if (
    typeof window === "undefined" ||
    typeof window.caches === "undefined" ||
    navigator.onLine === false
  ) {
    return;
  }

  const urlsToCache = new Set<string>();
  for (const img of animal.images.slice(0, 3)) {
    if (img.thumbnail_url) urlsToCache.add(toProxiedPath(img.thumbnail_url));
    if (img.url) urlsToCache.add(toProxiedPath(img.url));
  }
  if (urlsToCache.size === 0) return;

  try {
    const cache = await window.caches.open(OFFLINE_MEDIA_CACHE);
    await Promise.allSettled(
      Array.from(urlsToCache).map(async (proxyUrl) => {
        const existing = await cache.match(proxyUrl);
        if (existing) return;
        const resp = await fetch(proxyUrl);
        if (resp.ok) {
          await cache.put(proxyUrl, resp);
        }
      })
    );
  } catch {
    // Bỏ qua an toàn nếu trình duyệt giới hạn Cache Storage
  }
}

export async function cacheOfflineAnimal(animal: AnimalDetail): Promise<void> {
  if (!animal.slug || animal.entity_type === "non_animal") return;
  const db = await openOfflineDb();
  if (db) {
    await new Promise<void>((resolve) => {
      try {
        const tx = db.transaction(STORE_NAME, "readwrite");
        const store = tx.objectStore(STORE_NAME);
        const record: OfflineAnimalRecord = {
          slug: animal.slug,
          cached_at: Date.now(),
          animal,
        };
        store.put(record);
        tx.oncomplete = () => resolve();
        tx.onerror = () => resolve();
      } catch {
        resolve();
      }
    });
    db.close();
  }

  await warmOfflineImageCache(animal);
}

export async function removeOfflineAnimal(slug: string): Promise<void> {
  const db = await openOfflineDb();
  if (!db) return;
  await new Promise<void>((resolve) => {
    try {
      const tx = db.transaction(STORE_NAME, "readwrite");
      tx.objectStore(STORE_NAME).delete(slug);
      tx.oncomplete = () => resolve();
      tx.onerror = () => resolve();
    } catch {
      resolve();
    }
  });
  db.close();
}

export async function getOfflineAnimalBySlug(slug: string): Promise<AnimalDetail | null> {
  const db = await openOfflineDb();
  if (!db) return null;
  const result = await new Promise<AnimalDetail | null>((resolve) => {
    try {
      const tx = db.transaction(STORE_NAME, "readonly");
      const req = tx.objectStore(STORE_NAME).get(slug);
      req.onsuccess = () => {
        const rec = req.result as OfflineAnimalRecord | undefined;
        resolve(rec?.animal ?? null);
      };
      req.onerror = () => resolve(null);
    } catch {
      resolve(null);
    }
  });
  db.close();
  return result;
}

export async function listOfflineAnimals(): Promise<AnimalDetail[]> {
  const db = await openOfflineDb();
  if (!db) return [];
  const items = await new Promise<AnimalDetail[]>((resolve) => {
    try {
      const tx = db.transaction(STORE_NAME, "readonly");
      const req = tx.objectStore(STORE_NAME).getAll();
      req.onsuccess = () => {
        const records = (req.result as OfflineAnimalRecord[] | undefined) ?? [];
        records.sort((a, b) => b.cached_at - a.cached_at);
        resolve(records.map((r) => r.animal));
      };
      req.onerror = () => resolve([]);
    } catch {
      resolve([]);
    }
  });
  db.close();
  return items;
}

export async function findOfflineAnimalByQuery(query: string): Promise<AnimalDetail | null> {
  const norm = normalizeOfflineQuery(query);
  if (!norm) return null;
  const stripped = norm.replace(/^(con|loai|chu|be)\s+/, "");
  const all = await listOfflineAnimals();
  for (const animal of all) {
    const candidates = [
      animal.slug.replace(/-/g, " "),
      animal.canonical_name_vi,
      animal.english_name ?? "",
      animal.scientific_name ?? "",
      ...animal.regional_aliases.map((a) => a.text),
    ];
    for (const cand of candidates) {
      const normCand = normalizeOfflineQuery(cand);
      if (!normCand) continue;
      if (normCand === norm || normCand === stripped) {
        return animal;
      }
    }
  }
  return null;
}
