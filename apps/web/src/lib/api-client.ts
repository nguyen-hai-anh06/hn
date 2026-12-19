import type {
  AnimalDetail,
  ApiErrorEnvelope,
  FeaturedAnimalsResponse,
  LookupRequest,
  LookupResponse,
  SourceLang,
  SuggestResponse,
  TranscriptionResponse,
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
