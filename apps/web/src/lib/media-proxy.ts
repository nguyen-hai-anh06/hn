export const ALLOWED_MEDIA_HOSTS = new Set<string>([
  "upload.wikimedia.org",
  "thumb.wikimedia.org",
  "commons.wikimedia.org",
  "inaturalist-open-data.s3.amazonaws.com",
  "static.inaturalist.org",
  "images.unsplash.com",
  "images.pexels.com",
]);

function getConfiguredR2Host(): string | null {
  const raw = process.env.NEXT_PUBLIC_R2_PUBLIC_BASE_URL;
  if (!raw) return null;
  try {
    return new URL(raw).hostname.toLowerCase();
  } catch {
    return null;
  }
}

/**
 * Kiểm tra URL ảnh có thuộc danh sách domain nguồn mở / R2 CDN được phép hay không (chống SSRF).
 */
export function isAllowedMediaUrl(rawUrl: string): boolean {
  try {
    const parsed = new URL(rawUrl);
    if (parsed.protocol !== "https:") return false;
    if (parsed.username || parsed.password) return false;
    if (parsed.port && parsed.port !== "443") return false;
    const host = parsed.hostname.toLowerCase();
    if (ALLOWED_MEDIA_HOSTS.has(host)) return true;
    if (host.endsWith(".r2.dev")) return true;
    const r2Host = getConfiguredR2Host();
    return Boolean(r2Host && host === r2Host);
  } catch {
    return false;
  }
}

/**
 * Chuyển URL ảnh ngoài thành route proxy nội bộ để không nhận cookie bên thứ ba
 * (VD: WMF-Uniq của Wikimedia), tránh CORS tainted-canvas và tối ưu cache trình duyệt.
 */
export function toProxyImageUrl(rawUrl: string | null | undefined): string {
  if (!rawUrl) return "";
  const trimmed = rawUrl.trim();
  if (!trimmed) return "";
  if (
    trimmed.startsWith("/api/media-proxy") ||
    trimmed.startsWith("/") ||
    trimmed.startsWith("data:") ||
    trimmed.startsWith("blob:")
  ) {
    return trimmed;
  }
  if (!isAllowedMediaUrl(trimmed)) {
    return "";
  }
  return `/api/media-proxy?url=${encodeURIComponent(trimmed)}`;
}
