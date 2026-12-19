import type { AnimalDetail } from "@/types/animal";

function getCandidateApiBases(): string[] {
  const bases: string[] = [];
  const internal = process.env.API_INTERNAL_URL?.replace(/\/$/, "");
  const publicBase = process.env.NEXT_PUBLIC_API_BASE_URL?.replace(/\/$/, "");

  if (internal) bases.push(internal);
  if (publicBase && !bases.includes(publicBase)) bases.push(publicBase);
  if (!bases.length) bases.push("http://localhost:8000");

  // Dự phòng khi Next.js SSR chạy trong container Docker (service backend là http://api:8000)
  if (bases.some((b) => b.includes("localhost:8000") || b.includes("127.0.0.1:8000"))) {
    if (!bases.includes("http://api:8000")) {
      bases.push("http://api:8000");
    }
  }
  return bases;
}

/**
 * Tải hồ sơ loài vật ở Server Component (SSR / generateMetadata).
 * Trả về null nếu API báo 404 hoặc không kết nối được.
 */
export async function fetchAnimalBySlugServer(slug: string): Promise<AnimalDetail | null> {
  const encodedSlug = encodeURIComponent(slug);
  for (const base of getCandidateApiBases()) {
    try {
      const resp = await fetch(`${base}/api/v1/animals/${encodedSlug}`, {
        method: "GET",
        cache: "no-store",
        signal: AbortSignal.timeout(5000),
      });
      if (resp.status === 404) {
        return null;
      }
      if (!resp.ok) {
        continue;
      }
      return (await resp.json()) as AnimalDetail;
    } catch {
      // Thử base URL dự phòng tiếp theo (VD: http://api:8000 trong Docker)
    }
  }
  return null;
}
