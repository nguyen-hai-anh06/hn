import type {
  AdminActionResponse,
  AdminAnimalCreatePayload,
  AdminAnimalDetail,
  AdminAnimalListResponse,
  AdminAnimalUpdatePayload,
  AdminReportListResponse,
  AnimalDetail,
  AnimalReportResponse,
  ApiErrorEnvelope,
  AuthTokenResponse,
  FeaturedAnimalsResponse,
  LookupRequest,
  LookupResponse,
  MagicLinkResponse,
  ReportReason,
  SourceLang,
  SuggestResponse,
  TranscriptionResponse,
  UserOut,
  VaultStateResponse,
  VaultSyncItemPayload,
  VaultSyncItemResponse,
} from "@/types/animal";

const API_BASE_URL =
  process.env.NEXT_PUBLIC_API_BASE_URL?.replace(/\/$/, "") || "http://localhost:8000";

export class ApiClientError extends Error {
  code: string;
  status: number;
  details?: Record<string, unknown>;

  constructor(
    messageVi: string,
    code = "API_ERROR",
    status = 500,
    details?: Record<string, unknown>
  ) {
    super(messageVi);
    this.name = "ApiClientError";
    this.code = code;
    this.status = status;
    this.details = details;
  }
}

async function requestJson<T>(
  path: string,
  init: RequestInit & { signal?: AbortSignal } = {}
): Promise<T> {
  const url = `${API_BASE_URL}/api/v1${path}`;
  let response: Response;

  try {
    response = await fetch(url, {
      ...init,
      headers: {
        ...(init.body instanceof FormData ? {} : { "Content-Type": "application/json" }),
        ...init.headers,
      },
    });
  } catch (err) {
    if (err instanceof DOMException && err.name === "AbortError") {
      throw err;
    }
    throw new ApiClientError(
      "Không thể kết nối tới máy chủ tra cứu. Vui lòng kiểm tra mạng hoặc khởi động backend.",
      "NETWORK_ERROR",
      0
    );
  }

  if (!response.ok) {
    let envelope: ApiErrorEnvelope | null = null;
    try {
      envelope = (await response.json()) as ApiErrorEnvelope;
    } catch {
      envelope = null;
    }
    const msg =
      envelope?.error?.message_vi || `Yêu cầu tra cứu không thành công (mã ${response.status}).`;
    throw new ApiClientError(
      msg,
      envelope?.error?.code || "HTTP_ERROR",
      response.status,
      envelope?.error?.details
    );
  }

  return (await response.json()) as T;
}

export async function lookupAnimal(
  payload: LookupRequest,
  signal?: AbortSignal
): Promise<LookupResponse> {
  return requestJson<LookupResponse>("/animals/lookup", {
    method: "POST",
    body: JSON.stringify(payload),
    signal,
  });
}

export async function suggestAnimals(
  query: string,
  limit = 8,
  signal?: AbortSignal
): Promise<SuggestResponse> {
  const params = new URLSearchParams({ q: query, limit: String(limit) });
  return requestJson<SuggestResponse>(`/animals/suggest?${params.toString()}`, {
    method: "GET",
    signal,
  });
}

export async function fetchFeaturedAnimals(
  limit = 8,
  signal?: AbortSignal
): Promise<FeaturedAnimalsResponse> {
  const params = new URLSearchParams({ limit: String(limit) });
  return requestJson<FeaturedAnimalsResponse>(`/animals/featured?${params.toString()}`, {
    method: "GET",
    signal,
  });
}

export async function fetchRandomAnimal(
  excludeSlug?: string,
  vietnamOnly = false,
  signal?: AbortSignal
): Promise<LookupResponse> {
  const params = new URLSearchParams({ vietnam_only: String(vietnamOnly) });
  if (excludeSlug) {
    params.set("exclude_slug", excludeSlug);
  }
  return requestJson<LookupResponse>(`/animals/random?${params.toString()}`, {
    method: "GET",
    signal,
  });
}

export async function fetchAnimalBySlug(slug: string, signal?: AbortSignal): Promise<AnimalDetail> {
  return requestJson<AnimalDetail>(`/animals/${encodeURIComponent(slug)}`, {
    method: "GET",
    signal,
  });
}

function extensionForAudioMime(mime: string): string {
  const lower = mime.toLowerCase();
  if (lower.includes("ogg")) return "ogg";
  if (lower.includes("mp4") || lower.includes("m4a")) return "mp4";
  if (lower.includes("wav")) return "wav";
  return "webm";
}

export async function transcribeAudio(
  audioBlob: Blob,
  hintLang: SourceLang = "auto",
  signal?: AbortSignal
): Promise<TranscriptionResponse> {
  const formData = new FormData();
  const ext = extensionForAudioMime(audioBlob.type || "audio/webm");
  formData.append("file", audioBlob, `voice-input.${ext}`);
  formData.append("hint_lang", hintLang);

  return requestJson<TranscriptionResponse>("/stt/transcribe", {
    method: "POST",
    body: formData,
    signal,
  });
}

function bearerHeaders(token?: string | null): HeadersInit | undefined {
  return token ? { Authorization: `Bearer ${token}` } : undefined;
}

export async function requestMagicLink(email: string, nextPath = "/"): Promise<MagicLinkResponse> {
  return requestJson<MagicLinkResponse>("/auth/magic-link", {
    method: "POST",
    body: JSON.stringify({ email, next_path: nextPath }),
  });
}

export async function verifyMagicLink(token: string): Promise<AuthTokenResponse> {
  return requestJson<AuthTokenResponse>("/auth/verify", {
    method: "POST",
    body: JSON.stringify({ token }),
  });
}

export async function loginWithGoogleToken(idToken: string): Promise<AuthTokenResponse> {
  return requestJson<AuthTokenResponse>("/auth/google", {
    method: "POST",
    body: JSON.stringify({ id_token: idToken }),
  });
}

export async function fetchCurrentUser(accessToken: string): Promise<UserOut> {
  return requestJson<UserOut>("/auth/me", {
    method: "GET",
    headers: bearerHeaders(accessToken),
  });
}

export async function fetchCloudVault(accessToken: string): Promise<VaultStateResponse> {
  return requestJson<VaultStateResponse>("/vault", {
    method: "GET",
    headers: bearerHeaders(accessToken),
  });
}

export async function syncCloudVault(
  accessToken: string,
  payload: { history: VaultSyncItemPayload[]; favorites: VaultSyncItemPayload[] }
): Promise<VaultStateResponse> {
  return requestJson<VaultStateResponse>("/vault/sync", {
    method: "POST",
    headers: bearerHeaders(accessToken),
    body: JSON.stringify(payload),
  });
}

export async function upsertCloudFavorite(
  accessToken: string,
  slug: string
): Promise<VaultSyncItemResponse> {
  return requestJson<VaultSyncItemResponse>(`/vault/favorites/${encodeURIComponent(slug)}`, {
    method: "POST",
    headers: bearerHeaders(accessToken),
  });
}

export async function removeCloudFavorite(
  accessToken: string,
  slug: string
): Promise<AdminActionResponse> {
  return requestJson<AdminActionResponse>(`/vault/favorites/${encodeURIComponent(slug)}`, {
    method: "DELETE",
    headers: bearerHeaders(accessToken),
  });
}

export async function upsertCloudHistory(
  accessToken: string,
  slug: string
): Promise<VaultSyncItemResponse> {
  return requestJson<VaultSyncItemResponse>(`/vault/history/${encodeURIComponent(slug)}`, {
    method: "POST",
    headers: bearerHeaders(accessToken),
  });
}

export async function removeCloudHistoryItem(
  accessToken: string,
  slug: string
): Promise<AdminActionResponse> {
  return requestJson<AdminActionResponse>(`/vault/history/${encodeURIComponent(slug)}`, {
    method: "DELETE",
    headers: bearerHeaders(accessToken),
  });
}

export async function clearCloudHistory(accessToken: string): Promise<AdminActionResponse> {
  return requestJson<AdminActionResponse>("/vault/history", {
    method: "DELETE",
    headers: bearerHeaders(accessToken),
  });
}

export async function reportAnimalIssue(
  slug: string,
  reason: ReportReason,
  note?: string,
  accessToken?: string | null
): Promise<AnimalReportResponse> {
  return requestJson<AnimalReportResponse>(`/animals/${encodeURIComponent(slug)}/report`, {
    method: "POST",
    headers: bearerHeaders(accessToken),
    body: JSON.stringify({ reason, note: note?.trim() || null }),
  });
}

export async function fetchAdminReports(
  accessToken: string,
  status?: "open" | "resolved" | "dismissed"
): Promise<AdminReportListResponse> {
  const params = new URLSearchParams();
  if (status) params.set("status", status);
  const qs = params.toString();
  return requestJson<AdminReportListResponse>(`/admin/reports${qs ? `?${qs}` : ""}`, {
    method: "GET",
    headers: bearerHeaders(accessToken),
  });
}

export async function updateAdminReportStatus(
  accessToken: string,
  reportId: string,
  status: "open" | "resolved" | "dismissed"
): Promise<AdminActionResponse> {
  return requestJson<AdminActionResponse>(`/admin/reports/${encodeURIComponent(reportId)}`, {
    method: "PATCH",
    headers: bearerHeaders(accessToken),
    body: JSON.stringify({ status }),
  });
}

export async function fetchAdminAnimals(
  accessToken: string,
  query = "",
  limit = 30,
  offset = 0
): Promise<AdminAnimalListResponse> {
  const params = new URLSearchParams({ limit: String(limit), offset: String(offset) });
  if (query.trim()) params.set("q", query.trim());
  return requestJson<AdminAnimalListResponse>(`/admin/animals?${params.toString()}`, {
    method: "GET",
    headers: bearerHeaders(accessToken),
  });
}

export async function fetchAdminAnimalDetail(
  accessToken: string,
  slug: string
): Promise<AdminAnimalDetail> {
  return requestJson<AdminAnimalDetail>(`/admin/animals/${encodeURIComponent(slug)}`, {
    method: "GET",
    headers: bearerHeaders(accessToken),
  });
}

export async function createAdminAnimal(
  accessToken: string,
  payload: AdminAnimalCreatePayload
): Promise<AdminAnimalDetail> {
  return requestJson<AdminAnimalDetail>("/admin/animals", {
    method: "POST",
    headers: bearerHeaders(accessToken),
    body: JSON.stringify(payload),
  });
}

export async function updateAdminAnimal(
  accessToken: string,
  slug: string,
  payload: AdminAnimalUpdatePayload
): Promise<AdminAnimalDetail> {
  return requestJson<AdminAnimalDetail>(`/admin/animals/${encodeURIComponent(slug)}`, {
    method: "PATCH",
    headers: bearerHeaders(accessToken),
    body: JSON.stringify(payload),
  });
}

export async function invalidateAdminAnimalCache(
  accessToken: string,
  slug: string
): Promise<AdminActionResponse> {
  return requestJson<AdminActionResponse>(`/admin/cache/invalidate/${encodeURIComponent(slug)}`, {
    method: "POST",
    headers: bearerHeaders(accessToken),
  });
}
