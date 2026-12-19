export const ALLOWED_MEDIA_HOSTS = new Set<string>([
  "upload.wikimedia.org",
  "thumb.wikimedia.org",
  "commons.wikimedia.org",
  "inaturalist-open-data.s3.amazonaws.com",
  "static.inaturalist.org",
  "images.unsplash.com",
  "images.pexels.com",
]);

/**
 * Kiểm tra URL ảnh có thuộc danh sách domain nguồn mở được phép hay không (chống SSRF).
 */
export function isAllowedMediaUrl(rawUrl: string): boolean {
  try {
    const parsed = new URL(rawUrl);
    if (parsed.protocol !== "https:") return false;
    if (parsed.username || parsed.password) return false;
    if (parsed.port && parsed.port !== "443") return false;
    return ALLOWED_MEDIA_HOSTS.has(parsed.hostname.toLowerCase());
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
