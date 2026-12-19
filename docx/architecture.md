# Kiến trúc Hệ thống — Ứng dụng `hn`

> **Tài liệu liên quan:** [`prd.md`](./prd.md) · [`design.md`](./design.md) · [`plan.md`](./plan.md)
> **Phiên bản:** 1.0
> **Kiến trúc tổng thể:** Monorepo · Next.js App Router (TypeScript) + FastAPI (Python) · PostgreSQL 16 + Redis 7 · Hybrid AI & Open Media Pipeline

---

## 1. Tổng quan Kiến trúc (High-Level Architecture)

`hn` áp dụng kiến trúc **Web Application tách tầng Frontend/Backend** theo mô hình **Hybrid Cache-First AI Pipeline**: mọi truy vấn luôn ưu tiên đi qua bộ nhớ đệm Redis và cơ sở dữ liệu tuyển chọn PostgreSQL trước khi gọi mô hình AI (Gemini) và các API ảnh/âm thanh mở. Điều này giúp giữ độ trễ cực thấp cho các loài phổ biến, kiểm soát chi phí API và tự động làm giàu cơ sở dữ liệu theo thời gian.

```mermaid
flowchart TB
    subgraph Client["Trình duyệt người dùng (Desktop / Mobile)"]
        UI["Next.js App (TypeScript + Tailwind CSS)"]
        Local["localStorage (Lịch sử & Yêu thích)"]
        WebSpeech["Web Speech API (STT Real-time & TTS)"]
        MicRec["MediaRecorder (Fallback Audio Capture)"]
    end

    subgraph FrontendHost["Vercel (apps/web)"]
        NextServer["Next.js SSR / Route Handlers / Image Optimizer"]
    end

    subgraph BackendHost["Railway / Render / Fly.io (apps/api)"]
        FastAPI["FastAPI (Python 3.12 Async)"]
        RateLimit["Redis Rate Limiter & Singleflight Lock"]
        LookupSvc["Animal Lookup Orchestrator"]
        SttSvc["Fallback STT Service"]
        AIAdapter["AIProvider Adapter (Gemini Default)"]
        MediaAgg["Media Aggregator (Image & Audio)"]
    end

    subgraph DataLayer["Tầng Dữ liệu & Cache"]
        Redis[("Redis 7 (Cache & Rate Limit)")]
        Postgres[("PostgreSQL 16 (unaccent + pg_trgm)")]
    end

    subgraph ExternalAPIs["Dịch vụ Bên ngoài"]
        Gemini["Google Gemini API (Text JSON + Audio STT)"]
        Wiki["Wikipedia & Wikimedia Commons API"]
        iNat["iNaturalist Taxa API"]
        Unsplash["Unsplash / Pexels API"]
        Xeno["Xeno-canto Audio API"]
    end

    UI <--> Local
    UI <--> WebSpeech
    UI <--> MicRec
    UI <--> NextServer
    UI -->|REST JSON / Multipart Audio| FastAPI
    NextServer -->|SSR fetch /animal/slug| FastAPI

    FastAPI --> RateLimit
    RateLimit <--> Redis
    FastAPI --> LookupSvc
    FastAPI --> SttSvc

    LookupSvc <--> Redis
    LookupSvc <--> Postgres
    LookupSvc --> AIAdapter
    LookupSvc --> MediaAgg
    SttSvc --> AIAdapter

    AIAdapter --> Gemini
    MediaAgg --> Wiki
    MediaAgg --> iNat
    MediaAgg --> Unsplash
    MediaAgg --> Xeno
```

---

## 2. Cấu trúc Monorepo & Công nghệ (Tech Stack & Directory Layout)

### 2.1. Cấu trúc thư mục Monorepo

```text
hn/
├── docx/                          # Tài liệu dự án (prd, architecture, design, plan)
├── apps/
│   ├── web/                       # Frontend: Next.js (App Router) + TypeScript + Tailwind
│   │   ├── src/
│   │   │   ├── app/               # Routes: /, /animal/[slug], /api/og, layout.tsx
│   │   │   ├── components/        # UI components (workspace, voice, result-card, drawer)
│   │   │   ├── hooks/             # useHybridSpeech, useTts, useAnimalLookup, useLocalVault
│   │   │   ├── lib/               # API client, normalize helpers, theme, share-card canvas
│   │   │   └── types/             # TypeScript API contracts & domain models
│   │   ├── public/                # SVG motifs (triện hn, giấy dó texture, empty-state art)
│   │   ├── tests/                 # Vitest unit tests & Playwright E2E specs
│   │   ├── next.config.ts
│   │   └── package.json
│   └── api/                       # Backend: Python FastAPI
│       ├── app/
│       │   ├── main.py            # FastAPI entrypoint, CORS, lifespan, middlewares
│       │   ├── core/              # config.py (Pydantic Settings), logging, redis, rate_limit
│       │   ├── db/                # session.py (async), models.py, migrations/ (Alembic)
│       │   ├── api/v1/            # Routers: animals.py, stt.py, health.py
│       │   ├── schemas/           # Pydantic v2 request/response & LLM structured schemas
│       │   ├── services/          # lookup_service.py, suggest_service.py, media_service.py
│       │   ├── providers/
│       │   │   ├── ai/            # base.py (AIProvider), gemini.py, openai_stub.py
│       │   │   └── media/         # wikimedia.py, inaturalist.py, unsplash.py, xenocanto.py
│       │   └── data/              # curated_animals.json (seed 80-120 loài VN & phổ biến)
│       ├── scripts/               # seed_db.py, verify_media_links.py
│       ├── tests/                 # pytest async unit & integration tests
│       ├── pyproject.toml
│       └── Dockerfile
├── docker-compose.yml             # Dev stack: postgres, redis, api, web
├── .env.example
└── README.md
```

### 2.2. Ma trận công nghệ chi tiết

| Thành phần | Công nghệ lựa chọn | Lý do lựa chọn |
|---|---|---|
| **Frontend Framework** | Next.js 15 (App Router), React 19, TypeScript 5 | Hỗ trợ SSR/Metadata động cho trang chia sẻ `/animal/[slug]`, `next/image` tối ưu ảnh nguồn mở và deploy mượt trên Vercel. |
| **Styling & UI** | Tailwind CSS, `next-themes`, Lucide React | Tùy biến CSS variables gọn cho 2 theme (*Giấy Dó* & *Sơn Mài Đêm*), bundle nhỏ, hỗ trợ responsive tốt. |
| **Client State & Data** | TanStack Query (hoặc SWR) + custom hooks + `localStorage` | Quản lý request cancellation (AbortController khi gõ liên tục), caching phía client và trạng thái lịch sử/yêu thích zero-friction. |
| **Backend Framework** | Python 3.12+, FastAPI, Uvicorn/Gunicorn | Xử lý I/O bất đồng bộ (`async/await`) xuất sắc khi gọi song song LLM và 3–4 Media APIs; tự sinh OpenAPI docs. |
| **Validation & ORM** | Pydantic v2, SQLAlchemy 2.0 Async (`asyncpg`), Alembic | Ép kiểu chặt chẽ từ API request đến LLM JSON output và migration CSDL an toàn. |
| **Database** | PostgreSQL 16 + `unaccent` + `pg_trgm` | Tìm kiếm Tiếng Việt không dấu (`ca loc` → `cá lóc`) và tìm gần đúng sai chính tả siêu nhanh không cần Elasticsearch riêng. |
| **Cache & Rate Limit** | Redis 7 (`redis.asyncio`) | Cache nóng kết quả tra cứu, khóa chống gọi trùng lặp (*singleflight lock*) và giới hạn tần suất (sliding window) theo IP. |
| **AI mặc định** | Google Gemini API (`gemini-2.5-flash`, SDK `google-genai`) | Một API key dùng chung cho cả Structured JSON tiếng Việt và nhận diện giọng nói Audio STT; tốc độ phản hồi nhanh, chi phí thấp. |
| **HTTP Client** | `httpx.AsyncClient` (connection pooling + timeout chặt) | Gọi song song Wikimedia, iNaturalist, Unsplash, Xeno-canto với `asyncio.gather` và circuit-breaker/timeout độc lập. |

---

## 3. Luồng dữ liệu cốt lõi (Core Data Flows)

### 3.1. Luồng Tra cứu Loài vật Lai (Hybrid Lookup Pipeline)

```mermaid
sequenceDiagram
    autonumber
    actor User as Người dùng
    participant Web as Next.js Web
    participant API as FastAPI Lookup Service
    participant Redis as Redis Cache & Lock
    participant PG as PostgreSQL (unaccent/trgm)
    participant AI as Gemini AIProvider
    participant Media as Wikimedia / iNaturalist / Unsplash / Xeno-canto

    User->>Web: Gõ hoặc nói "con heo" (debounce 500ms / Enter)
    Web->>API: POST /api/v1/animals/lookup {query: "con heo", source_lang: "auto"}
    API->>API: Tiền xử lý: trim, lowercase, unaccent, lược tiền tố "con/loài" -> "heo"
    API->>Redis: GET hn:lookup:auto:heo
    alt Trúng Redis Cache (< 20ms)
        Redis-->>API: Cached JSON payload
        API-->>Web: 200 OK (cache_hit: true)
    else Trượt Redis -> Tìm trong PostgreSQL
        API->>PG: Match exact/alias_normalized ("heo") hoặc pg_trgm similarity >= 0.72
        alt Tìm thấy trong Curated/Cached DB (< 80ms)
            PG-->>API: Animal + Aliases + Verified Media + Relations
            API->>Redis: SETEX hn:lookup:auto:heo (TTL 24h)
            API-->>Web: 200 OK (cache_hit: false, source: "database")
        else Cold Lookup (Chưa có trong DB)
            API->>Redis: Acquire Singleflight Lock hn:lock:heo (TTL 15s)
            API->>AI: normalize_and_describe("con heo", lang="auto")
            AI-->>API: Structured JSON (entity_type, canonical_vi, aliases, scientific_name, description, fun_fact...)
            alt entity_type == "non_animal"
                API->>Redis: SETEX negative cache (TTL 1h)
                API-->>Web: 200 OK {result_type: "non_animal", message_vi, suggestions}
            else Hợp lệ (extant / extinct / mythical / generic_group)
                API->>PG: Kiểm tra trùng theo slug / scientific_name
                alt Đã tồn tại trong DB (khác bí danh)
                    API->>PG: Bổ sung alias mới vào animal_aliases
                    PG-->>API: Trả bản ghi đầy đủ sẵn có
                else Loài hoàn toàn mới
                    par Tìm ảnh & âm thanh song song (timeout 2.5s mỗi nguồn)
                        API->>Media: Wikimedia Commons / Wikipedia (theo scientific_name)
                        API->>Media: iNaturalist Taxa API (theo scientific_name)
                        API->>Media: Unsplash / Pexels (nếu chưa đủ 3 ảnh)
                        API->>Media: Wikimedia Audio / Xeno-canto (tiếng kêu)
                    end
                    Media-->>API: Danh sách ảnh (1 chính + 2-4 phụ) & audio kèm bản quyền
                    API->>PG: Lưu animals + animal_aliases + animal_media (+ relations)
                end
                API->>Redis: SETEX hn:lookup:auto:heo (TTL 24h) & Release Lock
                API-->>Web: 200 OK (AnimalResultPayload)
            end
        end
    end
    Web-->>User: Hiển thị thẻ ảnh, mô tả, badge & nút âm thanh
```

### 3.2. Luồng Gợi ý Tự động (Zero-LLM Autocomplete)
1. Khi người dùng gõ từ 2 ký tự trở lên (debounce `150ms`), Frontend hủy request cũ bằng `AbortController` và gọi `GET /api/v1/animals/suggest?q=<text>&limit=8`.
2. Backend chuẩn hóa chuỗi không dấu (`immutable_unaccent(lower(q))`), kiểm tra Redis `hn:suggest:<norm_q>` (TTL 10 phút).
3. Nếu miss, truy vấn **thuần PostgreSQL** trên bảng `animal_aliases` kết hợp `animals`:
   - Ưu tiên 1: khớp tiền tố (`alias_normalized LIKE '<norm_q>%'`).
   - Ưu tiên 2: khớp gần đúng (`similarity(alias_normalized, '<norm_q>') > 0.3`).
   - Sắp xếp theo: độ khớp → `is_curated DESC` → `search_count DESC`.
4. **Tuyệt đối không gọi LLM trong luồng suggest** để đảm bảo độ trễ `< 150ms` và chi phí bằng `0`.

### 3.3. Luồng Nhận diện Giọng nói Lai (Hybrid Voice STT)

```mermaid
flowchart TD
    Click["Người dùng bấm nút Micro"] --> Check{"Trình duyệt hỗ trợ Web Speech API & không bật chế độ Vùng miền nâng cao?"}
    Check -->|Có| WebSpeech["Khởi động SpeechRecognition (lang: vi-VN / en-US, interimResults: true)"]
    WebSpeech --> Stream["Hiển thị chữ tạm thời real-time vào ô nhập"]
    Stream --> WSResult{"Thành công?"}
    WSResult -->|Có| TriggerLookup["Điền kết quả cuối & gọi /api/v1/animals/lookup"]
    WSResult -->|Lỗi network / no-speech / not-allowed| CheckPerm{"Lỗi từ chối quyền Micro?"}
    CheckPerm -->|Có| ShowHelp["Hiển thị hướng dẫn cấp quyền Micro"]
    CheckPerm -->|Không| Fallback["Tự động chuyển sang Backend STT Fallback"]

    Check -->|Không - Safari/Firefox| Fallback
    Fallback --> Rec["Ghi âm qua MediaRecorder (WebM/MP4, tối đa 10 giây, tự dừng khi im lặng)"]
    Rec --> Upload["POST /api/v1/stt/transcribe (multipart/form-data, <= 5MB)"]
    Upload --> GeminiAudio["FastAPI gọi AIProvider.transcribe_audio (Gemini Audio)"]
    GeminiAudio --> TriggerLookup
```

---

## 4. Thiết kế Tầng AI & Provider Abstraction

### 4.1. Giao diện `AIProvider` (Dễ thay đổi nhà cung cấp)
Tất cả tương tác với mô hình AI đi qua abstract base class `AIProvider` tại `apps/api/app/providers/ai/base.py`:

```python
from abc import ABC, abstractmethod
from app.schemas.ai import AnimalResolutionSchema, TranscriptionResult

class AIProvider(ABC):
    @abstractmethod
    async def resolve_animal(
        self, query: str, source_lang: str = "auto"
    ) -> AnimalResolutionSchema:
        """Chuẩn hóa tên/phương ngữ, phân loại thực thể và tạo mô tả ngắn tiếng Việt."""
        ...

    @abstractmethod
    async def transcribe_audio(
        self, audio_bytes: bytes, mime_type: str, hint_lang: str = "auto"
    ) -> TranscriptionResult:
        """Nhận diện tên loài vật từ đoạn âm thanh ngắn (tiếng Việt vùng miền / tiếng Anh)."""
        ...
```

- **Triển khai mặc định:** `GeminiAIProvider` dùng SDK chính thức `google-genai` với model `gemini-2.5-flash` (cấu hình qua biến môi trường `GEMINI_MODEL`, `AI_PROVIDER=gemini`).
- **Tính năng Structured Output:** Bắt buộc Gemini trả JSON tuân thủ tuyệt đối Pydantic schema `AnimalResolutionSchema` (`response_mime_type="application/json"`, `response_schema=AnimalResolutionSchema`).
- **Mở rộng:** Cấu trúc sẵn stub cho `OpenAIProvider` (`gpt-4o-mini` + `gpt-4o-mini-transcribe`) và `GroqProvider` để chuyển đổi chỉ bằng 1 biến môi trường khi cần.

### 4.2. Schema Đầu ra AI (`AnimalResolutionSchema`)

```python
class RegionalAlias(BaseModel):
    text: str                         # VD: "Con heo", "Cá lóc"
    region: Literal["north", "central", "south", "standard"]

class AnimalResolutionSchema(BaseModel):
    entity_type: Literal[
        "extant_animal",
        "extinct_animal",
        "mythical_creature",
        "generic_group",
        "non_animal"
    ]
    detected_lang: Literal["vi", "en", "other"]
    canonical_name_vi: str | None     # VD: "Lợn nhà", "Sao la", "Khủng long bạo chúa"
    slug: str | None                  # ASCII kebab-case: "lon-nha", "sao-la"
    english_name: str | None          # VD: "Domestic pig", "Saola"
    scientific_name: str | None       # VD: "Sus scrofa domesticus", "Pseudoryx nghetinhensis"
    regional_aliases: list[RegionalAlias] = []
    taxonomy_class_vi: str | None     # VD: "Thú (Động vật có vú)", "Chim", "Cá", "Bò sát"
    habitat_vi: str | None            # Ngắn gọn 2-5 từ: "Rừng núi Trường Sơn"
    diet_vi: str | None               # Ngắn gọn: "Ăn cỏ", "Ăn thịt", "Ăn tạp"
    conservation_status: Literal[
        "LC", "NT", "VU", "EN", "CR", "EW", "EX", "DOMESTIC", "MYTHICAL", "UNKNOWN"
    ] = "UNKNOWN"
    is_vietnam_endemic: bool = False
    short_description_vi: str | None  # 2-3 câu tự nhiên, <= 65 từ, an toàn cho trẻ em
    fun_fact_vi: str | None           # 1 câu thú vị ngắn gọn
    wikimedia_search_terms: list[str] = [] # Gợi ý từ khóa ảnh chuẩn xác nhất
    disambiguation_suggestions_vi: list[str] = [] # Nếu generic_group hoặc non_animal
    rejection_message_vi: str | None  # Lời từ chối lịch sự nếu non_animal
```

### 4.3. Nguyên tắc Prompt & An toàn nội dung (Guardrails)
- **Từ điển phương ngữ Việt Nam:** System prompt hướng dẫn rõ việc nhận diện các cặp từ Bắc–Trung–Nam (VD: *lợn/heo*, *cá quả/cá tràu/cá lóc*, *con nhện/con rệp*, *bọ ngựa/ngựa trời*, *ốc bươu/ốc lác*, *con dông/kỳ nhông*).
- **Phân biệt sinh học & văn hóa:** Khi `entity_type == "mythical_creature"`, mô tả phải nêu rõ đây là sinh vật trong truyền thuyết/văn hóa dân gian, không tồn tại ngoài tự nhiên; `wikimedia_search_terms` ưu tiên tranh/tượng văn hóa (VD: `"Vietnamese dragon lacquer"`, `"Dragon sculpture Vietnam"`).
- **An toàn cho trẻ em:** Từ chối mọi truy vấn tục tĩu/nhạy cảm bằng `entity_type = "non_animal"` với thông điệp trung lập, lịch sự; mô tả không dùng từ ngữ ghê rợn và không đề cập cách giết mổ hay chế biến món ăn từ loài vật.

---

## 5. Chiến lược Tổng hợp Hình ảnh & Âm thanh (Media Pipeline)

### 5.1. Chuỗi ưu tiên nguồn ảnh (Image Provider Chain)
Mục tiêu lấy **1 ảnh chính + 2 đến 4 ảnh phụ** đạt chuẩn sinh học và thẩm mỹ:

| Thứ tự | Nguồn | Cách truy vấn ưu tiên | Ưu điểm & Bộ lọc bắt buộc |
|---|---|---|---|
| **1** | **Wikipedia / Wikimedia Commons API** | Query theo `scientific_name` (ưu tiên Wikidata P18 main image + Wikipedia `vi`/`en` `pageimages` + Commons category). | Chính xác sinh học cao nhất, có ảnh tốt cho động vật đặc hữu VN & sinh vật thần thoại. **Lọc bỏ:** file `.svg`, `.gif`, tên file chứa `map`, `distribution`, `range`, `skull`, `skeleton`, `diagram`, `stamp`, `logo`, ảnh chiều rộng `< 500px`. |
| **2** | **iNaturalist API (`/v1/taxa`)** | Query `q={scientific_name}` lấy `default_photo` và `taxon_photos` (giấy phép CC mở). | Ảnh thực địa động vật hoang dã cực kỳ chân thực, ít nhiễu đồ vật/món ăn. |
| **3** | **Unsplash / Pexels API** *(Fallback)* | Query `{english_name} animal wildlife` nếu 2 nguồn trên trả về `< 3` ảnh. | Ảnh chất lượng nghệ thuật rất cao cho các loài phổ biến (mèo, chó, hổ, voi...). |

- **Kiểm tra hợp lệ & Ghi nguồn:** Mọi ảnh trước khi lưu DB được kiểm tra định dạng hợp lệ, tỷ lệ khung hình không quá cực đoan (`0.5 <= width/height <= 2.4`), và lưu đầy đủ `author`, `license`, `source_name`, `source_page_url`.
- **Phục vụ ảnh phía Frontend:** Cấu hình `remotePatterns` trong `next.config.ts` cho các domain tin cậy (`upload.wikimedia.org`, `inaturalist-open-data.s3.amazonaws.com`, `static.inaturalist.org`, `images.unsplash.com`, `images.pexels.com`) để tận dụng trình tối ưu WebP/AVIF của Next.js Image.
- **Sẵn sàng mở rộng (Phase 6):** Tách interface `MediaStorageAdapter`; v1.0 dùng `ExternalUrlStorageAdapter` (lưu trực tiếp URL nguồn), Phase 6 có thể bật `CloudflareR2StorageAdapter` để mirror ảnh về bucket riêng mà không đổi API contract.

### 5.2. Chuỗi tìm âm thanh tiếng kêu (Animal Vocalization Chain)
1. **Wikimedia Commons Audio:** Tìm file `.ogg`/`.mp3`/`.wav` liên kết với trang Wikipedia/Commons của loài (`scientific_name` + sound/call/voice).
2. **Xeno-canto API v2:** Cực mạnh cho các loài chim, ếch nhái, côn trùng (`query={scientific_name} q:A`).
3. Chỉ lưu tối đa 1–2 file audio chất lượng tốt (thời lượng 2–20 giây), ưu tiên định dạng MP3/OGG hỗ trợ trình duyệt web. Nếu không tìm được nguồn đáng tin cậy, trả `audio_clips: []` và UI tự động ẩn nút tiếng kêu.

---

## 6. Thiết kế Cơ sở dữ liệu (PostgreSQL Schema)

### 6.1. Sơ đồ thực thể quan hệ (ER Diagram)

```mermaid
erDiagram
    animals ||--o{ animal_aliases : "có nhiều tên gọi"
    animals ||--o{ animal_media : "có ảnh và âm thanh"
    animals ||--o{ animal_relations : "liên kết loài con / họ hàng"
    animals ||--o{ lookup_logs : "được tra cứu"

    animals {
        uuid id PK
        varchar slug UK
        varchar canonical_name_vi
        varchar english_name
        varchar scientific_name
        varchar entity_type
        varchar taxonomy_class_vi
        varchar habitat_vi
        varchar diet_vi
        varchar conservation_status
        boolean is_vietnam_endemic
        text short_description_vi
        text fun_fact_vi
        text primary_image_url
        boolean is_curated
        varchar source_provider
        integer search_count
        timestamptz created_at
        timestamptz updated_at
    }

    animal_aliases {
        uuid id PK
        uuid animal_id FK
        varchar alias_text
        varchar alias_normalized
        varchar lang
        varchar region
        boolean is_primary
    }

    animal_media {
        uuid id PK
        uuid animal_id FK
        varchar media_type
        text url
        text thumbnail_url
        varchar caption_vi
        varchar author
        varchar license
        varchar source_name
        text source_page_url
        integer width
        integer height
        integer sort_order
        boolean is_verified
        timestamptz last_checked_at
    }

    animal_relations {
        uuid animal_id PK
        uuid related_animal_id PK
        varchar relation_type
    }

    lookup_logs {
        uuid id PK
        varchar raw_query
        varchar normalized_query
        varchar detected_lang
        varchar input_method
        uuid matched_animal_id FK
        varchar result_type
        boolean cache_hit
        integer latency_ms
        timestamptz created_at
    }
```

### 6.2. Các Extension & Chỉ mục quan trọng (PostgreSQL 16)

```sql
-- 1. Kích hoạt extension xử lý tiếng Việt không dấu và tìm kiếm gần đúng
CREATE EXTENSION IF NOT EXISTS pgcrypto;
CREATE EXTENSION IF NOT EXISTS unaccent;
CREATE EXTENSION IF NOT EXISTS pg_trgm;

-- 2. Hàm wrapper IMMUTABLE để tạo được chỉ mục cho unaccent + chữ thường
CREATE OR REPLACE FUNCTION immutable_unaccent_lower(text)
RETURNS text AS $$
  SELECT lower(public.unaccent('public.unaccent', $1));
$$ LANGUAGE sql IMMUTABLE PARALLEL SAFE STRICT;

-- 3. Chỉ mục tăng tốc Autocomplete & Fuzzy Lookup
CREATE INDEX idx_animal_aliases_norm_trgm
  ON animal_aliases USING GIN (alias_normalized gin_trgm_ops);

CREATE INDEX idx_animal_aliases_norm_prefix
  ON animal_aliases (alias_normalized text_pattern_ops);

CREATE UNIQUE INDEX uq_animals_scientific_name
  ON animals (lower(scientific_name))
  WHERE scientific_name IS NOT NULL;

CREATE INDEX idx_animals_featured
  ON animals (is_vietnam_endemic, is_curated, search_count DESC);

CREATE INDEX idx_animal_media_lookup
  ON animal_media (animal_id, media_type, is_verified, sort_order);
```

### 6.3. Quy tắc Chuẩn hóa chuỗi (`normalize_query`)
Cả tầng Python (Alembic seed & service) và PostgreSQL dùng chung quy tắc:
1. Chuẩn hóa Unicode NFC, cắt khoảng trắng đầu/cuối và gộp nhiều dấu cách thành 1.
2. Chuyển chữ thường và bỏ dấu tiếng Việt (bao gồm chuyển `đ`/`Đ` → `d`).
3. Với truy vấn tra cứu tiếng Việt, lưu một bản rút gọn bỏ tiền tố chỉ loại phổ biến ở đầu chuỗi (`^(con|loai|chu|be)\s+`) để tra cứu linh hoạt (`"con sao la"` ↔ `"sao la"`), đồng thời giữ ngoại lệ an toàn cho các danh từ ngắn mà chữ đầu là phần của tên (VD: `"con trùng"` → `"côn trùng"` không bị xóa).

---

## 7. Chiến lược Caching & Rate Limiting (Redis)

| Mẫu Key Redis | Kiểu dữ liệu | TTL | Mục đích |
|---|---|---|---|
| `hn:lookup:{lang}:{norm_q}` | JSON String | 24 giờ (1 giờ nếu `non_animal`) | Cache toàn bộ phản hồi API lookup. |
| `hn:animal:{slug}` | JSON String | 24 giờ | Cache chi tiết loài theo slug cho trang `/animal/[slug]`. |
| `hn:suggest:{norm_prefix}` | JSON String | 10 phút | Cache danh sách autocomplete cho các tiền tố phổ biến. |
| `hn:featured:vn` | JSON String | 6 giờ | Cache danh sách chip gợi ý "Động vật Việt Nam". |
| `hn:lock:lookup:{norm_q}` | String (NX/EX) | 15 giây | Singleflight lock tránh 2 request song song cùng gọi Gemini cho 1 loài mới. |
| `hn:rl:{endpoint}:{ip}` | Sorted Set / Counter | 60 giây | Giới hạn tần suất: Suggest `60/phút`, Lookup `20/phút`, STT `10/phút`. |

---

## 8. Đặc tả API Contract (REST API v1)

Tất cả endpoint có tiền tố `/api/v1`. Định dạng lỗi thống nhất trên toàn hệ thống:

```json
{
  "error": {
    "code": "RATE_LIMIT_EXCEEDED",
    "message_vi": "Bạn tra cứu hơi nhanh, vui lòng thử lại sau vài giây nhé.",
    "details": { "retry_after_seconds": 12 }
  }
}
```

### 8.1. `POST /api/v1/animals/lookup`
Tra cứu chính cho văn bản hoặc kết quả từ giọng nói.

**Request Body:**
```json
{
  "query": "con heo",
  "source_lang": "auto",
  "input_method": "text"
}
```
- `source_lang`: `"auto" | "vi" | "en"` (mặc định `"auto"`).
- `input_method`: `"text" | "voice_web" | "voice_api" | "chip" | "random"` (phục vụ telemetry ẩn danh).

**Response `200 OK` (Trường hợp tìm thấy loài vật):**
```json
{
  "result_type": "extant_animal",
  "query": "con heo",
  "detected_lang": "vi",
  "cache_hit": true,
  "animal": {
    "id": "8f21e880-7b23-4b88-90b5-1a3f2f3c9012",
    "slug": "lon-nha",
    "canonical_name_vi": "Lợn nhà",
    "english_name": "Domestic pig",
    "scientific_name": "Sus scrofa domesticus",
    "entity_type": "extant_animal",
    "regional_aliases": [
      { "text": "Lợn", "region": "north" },
      { "text": "Heo", "region": "south" },
      { "text": "Heo / Lợn", "region": "central" }
    ],
    "short_description_vi": "Lợn nhà là loài động vật có vú ăn tạp, thông minh và gắn bó lâu đời với đời sống nông nghiệp Việt Nam. Chúng có chiếc mũi đĩa rất thính giúp đánh hơi tìm thức ăn dễ dàng.",
    "fun_fact_vi": "Lợn có trí nhớ rất tốt và là một trong những loài động vật nuôi thông minh nhất, ngang ngửa với chó.",
    "badges": {
      "taxonomy_class_vi": "Động vật có vú",
      "habitat_vi": "Trang trại & làng quê",
      "diet_vi": "Ăn tạp",
      "conservation_status": "DOMESTIC",
      "conservation_label_vi": "Vật nuôi phổ biến",
      "is_vietnam_endemic": false
    },
    "images": [
      {
        "url": "https://upload.wikimedia.org/wikipedia/commons/...",
        "thumbnail_url": "https://upload.wikimedia.org/wikipedia/commons/thumb/...",
        "caption_vi": "Lợn nhà ngoài tự nhiên",
        "author": "Wikimedia Contributor",
        "license": "CC BY-SA 4.0",
        "source_name": "wikimedia",
        "source_page_url": "https://commons.wikimedia.org/wiki/File:..."
      }
    ],
    "audio_clips": [
      {
        "url": "https://upload.wikimedia.org/wikipedia/commons/...",
        "caption_vi": "Tiếng kêu của lợn",
        "author": "Wikimedia Contributor",
        "license": "CC BY 3.0",
        "source_name": "wikimedia"
      }
    ],
    "disambiguation_chips": []
  }
}
```

**Response `200 OK` (Trường hợp `non_animal`):**
```json
{
  "result_type": "non_animal",
  "query": "cái bàn",
  "detected_lang": "vi",
  "cache_hit": false,
  "animal": null,
  "message_vi": "\"Cái bàn\" không phải là tên một loài vật. Bạn thử nhập tên loài vật như Sao la, Hổ Đông Dương hoặc Cá lóc nhé!",
  "suggestions": [
    { "slug": "sao-la", "canonical_name_vi": "Sao la" },
    { "slug": "ca-loc", "canonical_name_vi": "Cá lóc" },
    { "slug": "trau-nuoc", "canonical_name_vi": "Trâu nước" }
  ]
}
```

### 8.2. `GET /api/v1/animals/suggest?q={query}&limit=8`
Gợi ý autocomplete siêu nhanh từ PostgreSQL.
- **Response `200 OK`:**
```json
{
  "query": "ca l",
  "items": [
    {
      "slug": "ca-loc",
      "canonical_name_vi": "Cá lóc",
      "matched_alias": "Cá lóc (Nam) · Cá quả (Bắc)",
      "english_name": "Striped snakehead",
      "entity_type": "extant_animal",
      "thumbnail_url": "https://..."
    }
  ]
}
```

### 8.3. `GET /api/v1/animals/{slug}`
Lấy chi tiết loài vật theo `slug` (dùng cho liên kết chia sẻ `/animal/[slug]` và Next.js `generateMetadata`). Trả `404` nếu không tồn tại.

### 8.4. `GET /api/v1/animals/featured`
Trả danh sách 8–10 loài vật nổi bật / đặc hữu Việt Nam cho dải chip ở trang chủ.

### 8.5. `GET /api/v1/animals/random?vietnam_only=false`
Trả ngẫu nhiên 1 loài vật hợp lệ (ưu tiên `is_curated = true` hoặc có ảnh chất lượng đã xác minh).

### 8.6. `POST /api/v1/stt/transcribe`
Fallback nhận diện giọng nói phía Backend.
- **Request:** `multipart/form-data` gồm `file` (`audio/webm`, `audio/ogg`, `audio/mp4`, `audio/wav`; tối đa `5 MB`) và `hint_lang` (`auto | vi | en`).
- **Response `200 OK`:**
```json
{
  "text": "con sao la",
  "detected_lang": "vi",
  "confidence": 0.94,
  "provider": "gemini"
}
```

### 8.7. `GET /api/v1/health`
Kiểm tra sức khỏe dịch vụ (liveness & readiness) cho Docker và nền tảng cloud:
```json
{
  "status": "ok",
  "database": "up",
  "redis": "up",
  "ai_provider": "gemini",
  "version": "1.0.0"
}
```

---

## 9. Bảo mật, Khả năng Quan sát & Triển khai (Security, Observability & Deployment)

### 9.1. Bảo mật & Kiểm soát đầu vào
- **CORS nghiêm ngặt:** Chỉ mở cho `ALLOWED_ORIGINS` (domain Vercel production + `http://localhost:3000` ở dev).
- **Bảo vệ API Key:** `GEMINI_API_KEY`, `UNSPLASH_ACCESS_KEY` chỉ nằm ở FastAPI backend; tuyệt đối không lộ xuống trình duyệt.
- **Kiểm soát đầu vào STT:** Kiểm tra dung lượng tối đa `5 MB`, kiểm tra magic bytes / MIME hợp lệ, giới hạn thời lượng và rate limit `10 req/phút/IP`.
- **Chống SSRF & Prompt Injection:** Độ dài query văn bản tối đa `100` ký tự; tách biệt rõ system instruction và user query trong Gemini API; chỉ chấp nhận URL hình ảnh thuộc allowlist domain nguồn mở.

### 9.2. Logging & Giám sát (Observability)
- Structured JSON logging ở FastAPI (`structlog` hoặc JSON formatter) ghi `request_id`, `endpoint`, `cache_hit`, `ai_called`, `media_sources`, `latency_ms`.
- Bảng `lookup_logs` ẩn danh (không lưu IP thô hay PII) hỗ trợ thống kê: top loài được tra nhiều nhất, tỷ lệ hit cache và các truy vấn chưa tìm thấy để bổ sung vào bộ seed data.

### 9.3. Kiến trúc Môi trường Dev & Production

| Môi trường | Frontend (`apps/web`) | Backend (`apps/api`) | Database & Cache |
|---|---|---|---|
| **Local Dev** | Docker Compose (`:3000`) hoặc `pnpm dev` | Docker Compose (`:8000`, hot reload) | Docker `postgres:16-alpine` + `redis:7-alpine` |
| **Production** | **Vercel** (Auto-deploy từ `main`, Edge CDN, Image Optimization, Dynamic OG) | **Railway / Render / Fly.io** (Docker container FastAPI + auto-migration Alembic trước start) | Managed PostgreSQL 16 (`unaccent`, `pg_trgm`) + Managed Redis (Upstash hoặc addon nền tảng) |

### 9.4. Biến môi trường cốt lõi (`.env.example`)
- **Backend (`apps/api`):** `DATABASE_URL`, `REDIS_URL`, `AI_PROVIDER=gemini`, `GEMINI_API_KEY`, `GEMINI_MODEL=gemini-2.5-flash`, `UNSPLASH_ACCESS_KEY` (optional fallback), `ALLOWED_ORIGINS`, `RATE_LIMIT_ENABLED=true`.
- **Frontend (`apps/web`):** `NEXT_PUBLIC_API_BASE_URL`, `NEXT_PUBLIC_SITE_URL`.

---

## 10. Lộ trình tiến hóa kiến trúc (Phase 6 Readiness)
Kiến trúc v1.0 đã đặt sẵn 3 điểm nối sạch cho giai đoạn mở rộng mà không cần đập đi xây lại:
1. **Image Mirroring (`MediaStorageAdapter`):** Nâng cấp từ lưu URL nguồn sang tự động tải & nén ảnh WebP đẩy lên Cloudflare R2/S3 để loại bỏ hoàn toàn rủi ro dead-link.
2. **Tài khoản & Đồng bộ (`users`, `user_favorites`, `user_history`):** Bổ sung Auth (NextAuth/Clerk hoặc FastAPI JWT + Google OAuth) và hàm hợp nhất dữ liệu từ `localStorage` lên PostgreSQL khi người dùng đăng nhập lần đầu.
3. **Đa nhà cung cấp AI (`AIProvider`):** Dễ dàng bật cơ chế fallback tự động từ Gemini sang OpenAI/Groq nếu một nhà cung cấp gặp sự cố tạm thời.

---

## 11. Kiến trúc Mở rộng Phase 6 (v2.0 — Post-MVP)

Phần này đặc tả chi tiết DB schema, API contract và kiến trúc cho Phase 6 đã được phê duyệt:

### 11.1. Image Mirroring Cloudflare R2 & Media Verification (`P6-T1`)
- **`CloudflareR2StorageAdapter` (`MediaStorageAdapter`):** Tải ảnh gốc (`<= 15 MB`), nén song song bản full (`max 1400px`, WebP) và thumbnail (`max 420px`, WebP) bằng `Pillow`, upload S3-compatible lên Cloudflare R2 qua `boto3`. Khi chưa cấu hình R2 hoặc tải/upload lỗi, fallback an toàn giữ URL gốc.
- **`scripts/verify_media_links.py`:** Script kiểm tra `HEAD`/`Range GET` các `animal_media` đang `is_verified = true`, đánh dấu `is_verified = false` khi hỏng và tự động gọi `MediaService` bổ sung ảnh thay thế + cập nhật `primary_image_url` + xóa cache Redis `hn:animal:{slug}`.

### 11.2. Tài khoản, Đồng bộ Đa thiết bị & Admin CMS (`P6-T2`, `P6-T3`)
- **Bảng DB bổ sung (Alembic `0002_phase6_v2_tables`):**
  - `users` (`id`, `email` UK, `display_name`, `avatar_url`, `role` in `{"user","admin"}`, `auth_provider`, `google_sub` UK, `is_active`, `created_at`, `last_login_at`).
  - `magic_link_tokens` (`id`, `email`, `token_hash` UK, `expires_at`, `used_at`, `created_at`).
  - `user_favorites` (`user_id` PK/FK, `animal_id` PK/FK, `saved_at`).
  - `user_history` (`user_id` PK/FK, `animal_id` PK/FK, `viewed_at`).
  - `animal_reports` (`id`, `animal_id` FK, `reporter_user_id` FK nullable, `reason` in `{"broken_image","wrong_image","wrong_info","other"}`, `note`, `status` in `{"open","resolved","dismissed"}`, `resolved_by_user_id`, `resolved_at`, `created_at`).
- **Auth API (`/api/v1/auth/*`):** JWT Bearer (`PyJWT` HS256), Magic Link (`POST /auth/magic-link`, `POST /auth/verify`), Google OAuth (`POST /auth/google`), hồ sơ hiện tại (`GET /auth/me`). Tự gán `role="admin"` nếu email thuộc `ADMIN_EMAILS`.
- **Vault Sync API (`/api/v1/vault/*`):**
  - `POST /api/v1/vault/sync`: hợp nhất Lịch sử (`<= 50`) & Yêu thích (`<= 200`) từ `localStorage` lên PostgreSQL không mất dữ liệu cũ.
  - `GET /api/v1/vault`, `POST/DELETE /api/v1/vault/favorites/{slug}`, `POST/DELETE /api/v1/vault/history/{slug}`, `DELETE /api/v1/vault/history`.
- **Report & Admin CMS API (`/api/v1/animals/{slug}/report`, `/api/v1/admin/*`):**
  - Người dùng gửi báo lỗi qua `POST /api/v1/animals/{slug}/report` (công khai, có rate limit).
  - Admin CMS (`/admin` Frontend + `/api/v1/admin/*` bảo vệ bằng `role == "admin"`): duyệt & xử lý `animal_reports`, tìm/thêm loài đặc hữu mới, chỉnh sửa mô tả/aliases/badges/ảnh chính và tự động xóa sạch khóa Redis (`hn:animal:{slug}`, `hn:lookup:*`, `hn:suggest:*`, `hn:featured:*`).

### 11.3. PWA Offline Mode & Multi-Provider AI Fallback (`P6-T4`)
- **AI Fallback (`ResilientAIProvider`):** Triển khai `OpenAICompatibleAIProvider` cho **OpenAI** (`gpt-4o-mini` + `gpt-4o-mini-transcribe`) và **Groq** (`llama-3.3-70b-versatile` + `whisper-large-v3`) bằng `httpx`. `ResilientAIProvider` tích hợp Circuit Breaker (`AI_CIRCUIT_BREAKER_THRESHOLD`, cooldown `60s`) tự động chuyển sang provider dự phòng khi Gemini gặp lỗi `429`/`5xx`/timeout liên tiếp.
- **PWA Offline:** Web App Manifest (`/manifest.webmanifest`), icon triện `hn` (`192px`, `512px`, Apple `180px`), `public/sw.js` + `IndexedDB` (`hn-offline-db`) & `Cache Storage` (`hn-offline-media-v1`) tự động lưu offline JSON + ảnh của các loài **Đã lưu**.
