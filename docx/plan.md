# Kế hoạch Triển khai 6 Phase (Checklist Chi tiết) — Ứng dụng `hn`

> **Tài liệu liên quan:** [`prd.md`](./prd.md) · [`architecture.md`](./architecture.md) · [`design.md`](./design.md)
> **Quy mô thực hiện:** 1–2 lập trình viên (hoặc 1 lập trình viên kết hợp AI Coding Agent)
> **Tổng thời gian ước tính (Phase 1 → Phase 5 Production v1.0):** ~4–5 tuần (1 dev full-time) hoặc ~2.5–3 tuần (2 dev / dev + AI agent)
> **Chiến lược kiểm thử:** `pytest` (Backend) · `Vitest` (Frontend Unit/Component) · `Playwright` (E2E)

---

## 1. Tổng quan Lộ trình & Bảng Theo dõi Tiến độ

```mermaid
flowchart LR
    P1["Phase 1: Foundation & Seed DB (3-4 ngày)"] --> P2["Phase 2: Hybrid Backend & AI/Media (5-6 ngày)"]
    P1 --> P3["Phase 3: Frontend Core & Design System (5-6 ngày)"]
    P2 --> P4["Phase 4: Hybrid Voice STT, Audio & Autocomplete (4-5 ngày)"]
    P3 --> P4
    P4 --> P5["Phase 5: Vault, Share, E2E Testing & Deploy (4-5 ngày)"]
    P5 --> P6["Phase 6: Post-MVP Expansion v2.0 (Linh hoạt)"]
```

### Checklist tiến độ cấp Phase
- [x] **Phase 1:** Nền tảng, Monorepo, Docker & Seed DB *(3–4 ngày)*
- [x] **Phase 2:** Bộ máy Tra cứu Lai Backend — AI, Media Pipeline & Caching *(5–6 ngày)*
- [x] **Phase 3:** Giao diện 2 Khung & Design System *Đương đại Việt Nam* *(5–6 ngày)*
- [x] **Phase 4:** Giọng nói Lai (STT), Âm thanh (TTS & Tiếng kêu) & Autocomplete *(4–5 ngày)*
- [x] **Phase 5:** Lịch sử/Yêu thích, Chia sẻ, Kiểm thử Toàn diện & Production Deploy *(4–5 ngày)*
- [ ] **Phase 6:** Mở rộng Hậu MVP — v2.0 *(Linh hoạt theo hạng mục)*

> **Lưu ý song song hóa:** Sau khi pass **Cổng Phase 1**, **Phase 2 (Backend)** và **Phase 3 (Frontend dùng mock theo Contract mục 8 [`architecture.md`](./architecture.md#8-đặc-tả-api-contract-rest-api-v1))** có thể chạy song song để rút ngắn 4–5 ngày.

---

## 2. Checklist Task Chi tiết theo từng Phase

---

### Phase 1: Nền tảng, Monorepo, Hạ tầng Local & Bộ Dữ liệu Tuyển chọn
> **Mục tiêu:** Chạy được stack local bằng 1 lệnh, PostgreSQL sẵn sàng tìm kiếm tiếng Việt không dấu/fuzzy và có sẵn 80–120 loài vật tuyển chọn.

#### `P1-T1` — Khởi tạo cấu trúc Monorepo & Công cụ chuẩn hóa mã nguồn *(~4 giờ | Phụ thuộc: Không)*
- [x] `P1-T1.1` Tạo cấu trúc thư mục gốc `apps/web/`, `apps/api/`, giữ nguyên `docx/`, thêm `.gitignore` chuẩn Node + Python.
- [x] `P1-T1.2` Khởi tạo `apps/web` với Next.js 15 (App Router), React 19, TypeScript `strict: true`, Tailwind CSS và `pnpm`.
- [x] `P1-T1.3` Cấu hình ESLint + Prettier cho `apps/web` và thêm script `lint`, `typecheck`, `format` trong `apps/web/package.json`.
- [x] `P1-T1.4` Khởi tạo `apps/api` với Python 3.12+, `pyproject.toml` (`uv` hoặc `poetry`), cài FastAPI, Uvicorn, Pydantic v2, Ruff, Pytest.
- [x] `P1-T1.5` Tạo `.env.example` (đủ biến FE & BE) và `README.md` hướng dẫn thiết lập nhanh cho dev.
- [x] `P1-T1.6` **[Verify]** Chạy `pnpm lint` ở `apps/web` và `ruff check .` ở `apps/api` đều pass 0 lỗi.

#### `P1-T2` — Thiết lập Docker Compose & Health Endpoint *(~4 giờ | Phụ thuộc: `P1-T1`)*
- [x] `P1-T2.1` Viết `apps/api/Dockerfile` (multi-stage nhẹ, cài dependency bằng `uv`/`pip`, hỗ trợ hot reload khi dev).
- [x] `P1-T2.2` Tạo `docker-compose.yml` gồm 4 service: `postgres` (`postgres:16-alpine`), `redis` (`redis:7-alpine`), `api`, `web` kèm healthcheck & volume bền vững.
- [x] `P1-T2.3` Viết `apps/api/app/core/config.py` dùng `pydantic-settings` đọc cấu hình `DATABASE_URL`, `REDIS_URL`, `AI_PROVIDER`, `GEMINI_API_KEY`, `ALLOWED_ORIGINS`.
- [x] `P1-T2.4` Viết `apps/api/app/core/logging.py` cấu hình Structured JSON Logging kèm `request_id` middleware.
- [x] `P1-T2.5` Viết `apps/api/app/main.py` (FastAPI lifespan, CORS nghiêm ngặt theo `ALLOWED_ORIGINS`) và router `apps/api/app/api/v1/health.py` (`GET /api/v1/health`).
- [x] `P1-T2.6` **[Verify]** Chạy `docker compose up -d` và gọi `GET http://localhost:8000/api/v1/health` nhận `200 OK` với `database: "up"`, `redis: "up"`.

#### `P1-T3` — PostgreSQL Schema, Extensions Tiếng Việt & Alembic Migration *(~6–8 giờ | Phụ thuộc: `P1-T2`)*
- [x] `P1-T3.1` Viết `apps/api/app/db/session.py` khởi tạo SQLAlchemy 2.0 `AsyncEngine` (`asyncpg`) và dependency `get_db`.
- [x] `P1-T3.2` Định nghĩa 5 ORM models trong `apps/api/app/db/models.py`: `Animal`, `AnimalAlias`, `AnimalMedia`, `AnimalRelation`, `LookupLog` khớp [`architecture.md`](./architecture.md#6-thiết-kế-cơ-sở-dữ-liệu-postgresql-schema).
- [x] `P1-T3.3` Cấu hình Alembic bất đồng bộ tại `apps/api/alembic.ini` và `apps/api/app/db/migrations/env.py`.
- [x] `P1-T3.4` Tạo migration đầu tiên kích hoạt extension `pgcrypto`, `unaccent`, `pg_trgm` và hàm SQL `immutable_unaccent_lower(text)`.
- [x] `P1-T3.5` Tạo đầy đủ chỉ mục trong migration: GIN trigram (`idx_animal_aliases_norm_trgm`), prefix (`idx_animal_aliases_norm_prefix`), unique `scientific_name`, `idx_animals_featured`, `idx_animal_media_lookup`.
- [x] `P1-T3.6` **[Verify]** Chạy `alembic upgrade head`, `alembic downgrade base`, `alembic upgrade head` không lỗi; kiểm tra `SELECT immutable_unaccent_lower('Cá Lóc Đồng')` trả `'ca loc dong'`.

#### `P1-T4` — Hàm Chuẩn hóa Tiếng Việt & Bộ Seed Data 80–120 Loài Tuyển chọn *(~10–12 giờ | Phụ thuộc: `P1-T3`)*
- [x] `P1-T4.1` Viết `apps/api/app/services/normalizer.py`: chuẩn hóa Unicode NFC, `đ→d`, bỏ dấu tiếng Việt, gộp khoảng trắng và lược tiền tố an toàn (`con `, `loài `, `chú `) kèm danh sách ngoại lệ (VD: giữ nguyên `côn trùng`).
- [x] `P1-T4.2` Viết unit test `apps/api/tests/test_normalizer.py` cho dấu tiếng Việt, không dấu, chữ hoa/thường, khoảng trắng thừa và ngoại lệ tiền tố.
- [x] `P1-T4.3` Biên soạn nhóm 1 trong `apps/api/app/data/curated_animals.json`: ~25 loài đặc hữu/quý hiếm Việt Nam (*Sao la, Voọc chà vá chân nâu, Rùa Hoàn Kiếm, Hổ Đông Dương, Sếu đầu đỏ, Gà lôi lam mào trắng, Chó Phú Quốc, Gà Đông Tảo, Trâu nước...*).
- [x] `P1-T4.4` Biên soạn nhóm 2 trong `curated_animals.json`: ~65 loài phổ biến kèm đầy đủ bí danh phương ngữ Bắc–Trung–Nam (*Lợn/Heo, Cá quả/Cá lóc/Cá tràu, Bọ ngựa/Ngựa trời, Con dông/Kỳ nhông...*).
- [x] `P1-T4.5` Biên soạn nhóm 3 (edge cases chuẩn) trong `curated_animals.json`: ~5 nhóm chung (`generic_group`: *Cá, Chim, Chó, Mèo, Rắn* kèm `relations` tới loài cụ thể), ~5 loài tuyệt chủng (*Khủng long bạo chúa, Voi ma mút, Chim Dodo...*) và ~3 sinh vật thần thoại (*Con rồng, Phượng hoàng, Kỳ lân*).
- [x] `P1-T4.6` Đảm bảo mọi mục trong `curated_animals.json` có URL ảnh nguồn mở đã xác minh kèm đầy đủ `author`, `license`, `source_name`, `source_page_url`.
- [x] `P1-T4.7` Viết script idempotent `apps/api/scripts/seed_db.py` (upsert theo `slug`, tự động điền `alias_normalized` bằng `normalizer.py`).
- [x] `P1-T4.8` **[Verify]** Chạy `python scripts/seed_db.py` 2 lần liên tiếp không lỗi, không nhân bản bản ghi; `pytest tests/test_normalizer.py` pass 100%.

#### Cổng kiểm chứng hoàn thành Phase 1
- [x] Stack `postgres + redis + api + web` chạy mượt qua Docker Compose.
- [x] DB chứa 80–120 loài tuyển chọn với đầy đủ alias vùng miền và ảnh hợp lệ có bản quyền.

---

### Phase 2: Bộ máy Tra cứu Lai Backend — AI, Media Pipeline & Caching (MVP Backend)
> **Mục tiêu:** Hoàn thiện toàn bộ tầng dịch vụ AI/Media/Cache và 5 REST API nhóm Animals, đạt coverage test ≥ 80%.

#### `P2-T1` — Tầng Redis Cache, Singleflight Lock, Rate Limiter & Chuẩn lỗi API *(~6–8 giờ | Phụ thuộc: `P1-T2`)*
- [x] `P2-T1.1` Viết `apps/api/app/core/redis.py`: kết nối `redis.asyncio`, helper `get_json`, `set_json`, `delete_key` có xử lý fallback an toàn khi Redis tạm mất kết nối.
- [x] `P2-T1.2` Cài đặt Distributed Singleflight Lock (`acquire_lock` / `release_lock` với `SET NX EX 15`) cho key `hn:lock:lookup:{norm_q}` để tránh gọi trùng Gemini.
- [x] `P2-T1.3` Viết `apps/api/app/core/rate_limit.py`: FastAPI dependency giới hạn tần suất theo IP (Suggest `60/phút`, Lookup `20/phút`, STT `10/phút`), hỗ trợ bật/tắt qua `RATE_LIMIT_ENABLED`.
- [x] `P2-T1.4` Viết `apps/api/app/core/exceptions.py`: custom `AppException` và global exception handlers trả về `ErrorEnvelope` (`{ error: { code, message_vi, details } }`).
- [x] `P2-T1.5` **[Verify]** Viết & chạy test kiểm chứng HTTP `429` có `retry_after_seconds` tiếng Việt và test singleflight lock đồng thời 5 coroutine chỉ chạy 1 lần.

#### `P2-T2` — Tầng `AIProvider` Adapter & Tích hợp Google Gemini Structured Output *(~8 giờ | Phụ thuộc: `P1-T1`)*
- [x] `P2-T2.1` Định nghĩa Pydantic schema trong `apps/api/app/schemas/ai.py`: `RegionalAlias`, `AnimalResolutionSchema` (đủ 5 `entity_type`), `TranscriptionResult`.
- [x] `P2-T2.2` Tạo interface trừu tượng `AIProvider` trong `apps/api/app/providers/ai/base.py` và factory `apps/api/app/providers/ai/factory.py` chọn theo biến `AI_PROVIDER`.
- [x] `P2-T2.3` Thiết kế system prompt tiếng Việt cho `resolve_animal`: từ điển phương ngữ Bắc–Trung–Nam, quy tắc phân biệt `extinct_animal` & `mythical_creature`, mô tả ≤ 65 từ dễ hiểu, guardrail an toàn cho trẻ em (không nội dung nhạy cảm/món ăn).
- [x] `P2-T2.4` Triển khai `GeminiAIProvider` trong `apps/api/app/providers/ai/gemini.py` dùng SDK `google-genai` (`gemini-2.5-flash`), ép `response_schema=AnimalResolutionSchema`, cài timeout & retry backoff nhẹ.
- [x] `P2-T2.5` Tạo `apps/api/app/providers/ai/openai_stub.py` sẵn khung interface để dễ mở rộng sau này.
- [x] `P2-T2.6` **[Verify]** Chạy script kiểm thử thủ công với 10 truy vấn đa dạng (Việt chuẩn, không dấu, phương ngữ Nam/Trung, tiếng Anh, khủng long, rồng, "cá", "cái bàn") và xác nhận JSON hợp lệ 100%.

#### `P2-T3` — Xây dựng Media Aggregator (Ảnh thật & Tiếng kêu Loài vật) *(~10–12 giờ | Phụ thuộc: `P1-T1`)*
- [x] `P2-T3.1` Định nghĩa interface `MediaStorageAdapter` + `ExternalUrlStorageAdapter` (điểm nối sẵn cho Phase 6 R2/S3).
- [x] `P2-T3.2` Triển khai `apps/api/app/providers/media/wikimedia.py`: truy vấn Wikidata P18 + Wikipedia `vi`/`en` `pageimages` + Wikimedia Commons theo `scientific_name`, đặt `User-Agent` đúng chuẩn Wikimedia Policy, lọc bỏ `.svg`/`.gif`/`map`/`distribution`/`skull`/`diagram`/`<500px`, đồng thời trích xuất file audio `.ogg`/`.mp3` nếu có.
- [x] `P2-T3.3` Triển khai `apps/api/app/providers/media/inaturalist.py`: truy vấn `/v1/taxa` theo `scientific_name`, lọc ảnh thực địa giấy phép CC mở, trích `author` & `license`.
- [x] `P2-T3.4` Triển khai `apps/api/app/providers/media/unsplash.py` (chỉ chạy fallback khi có `UNSPLASH_ACCESS_KEY` và 2 nguồn trên trả `< 3` ảnh).
- [x] `P2-T3.5` Triển khai `apps/api/app/providers/media/xenocanto.py`: tìm bản ghi tiếng kêu chất lượng `q:A`/`q:B` theo `scientific_name`, thời lượng 2–20 giây.
- [x] `P2-T3.6` Xây dựng `apps/api/app/services/media_service.py`: gọi song song các provider bằng `asyncio.gather(return_exceptions=True)`, timeout độc lập `2.5s`/nguồn, kiểm tra tỉ lệ ảnh (`0.5 <= w/h <= 2.4`), deduplicate URL, trả tối đa 5 ảnh (1 chính + 4 phụ) và 2 audio kèm attribution.
- [x] `P2-T3.7` **[Verify]** Viết `tests/test_media_aggregator.py` (mock bằng `respx`) kiểm chứng bộ lọc loại SVG/map và graceful degradation khi 1–2 nguồn bị timeout/HTTP 500.

#### `P2-T4` — Xây dựng `AnimalLookupService` & `SuggestService` *(~8 giờ | Phụ thuộc: `P1-T4`, `P2-T1`, `P2-T2`, `P2-T3`)*
- [x] `P2-T4.1` Xây dựng `apps/api/app/services/suggest_service.py`: truy vấn thuần PostgreSQL (`alias_normalized LIKE prefix%` ưu tiên trước, sau đó `similarity > 0.3`, sort theo `is_curated DESC, search_count DESC`) + Redis cache `hn:suggest:*` (TTL 10 phút), **0 lần gọi LLM**.
- [x] `P2-T4.2` Xây dựng nhánh Fast-Path trong `apps/api/app/services/lookup_service.py`: chuẩn hóa query → kiểm tra Redis `hn:lookup:{lang}:{norm_q}` → kiểm tra PostgreSQL (exact `alias_normalized` hoặc `pg_trgm >= 0.72`) → trả kết quả & tăng `search_count`.
- [x] `P2-T4.3` Xây dựng nhánh Cold-Path trong `lookup_service.py`: acquire singleflight lock → gọi `AIProvider.resolve_animal` → nếu `non_animal` thì cache negative 1 giờ kèm gợi ý loài nổi bật.
- [x] `P2-T4.4` Xử lý chống trùng thực thể khi Cold-Path: kiểm tra `slug` hoặc `scientific_name` đã có trong DB chưa; nếu có thì chỉ bổ sung alias mới vào `animal_aliases`, nếu chưa thì gọi `MediaService` và lưu mới `animals` + `animal_aliases` + `animal_media` (+ `animal_relations` nếu là `generic_group`).
- [x] `P2-T4.5` Ghi telemetry ẩn danh vào bảng `lookup_logs` (`raw_query`, `normalized_query`, `input_method`, `cache_hit`, `latency_ms`) qua FastAPI `BackgroundTasks` để không chặn response.
- [x] `P2-T4.6` Xây dựng các phương thức bổ trợ: `get_by_slug(slug)`, `get_featured_vietnam()`, `get_random_animal(vietnam_only, exclude_slug)`.

#### `P2-T5` — Hoàn thiện Router Animals API v1 & Bộ Kiểm thử Backend (`pytest`) *(~8 giờ | Phụ thuộc: `P2-T4`)*
- [x] `P2-T5.1` Tạo Pydantic request/response schemas trong `apps/api/app/schemas/animal.py` khớp 100% API Contract mục 8 [`architecture.md`](./architecture.md#8-đặc-tả-api-contract-rest-api-v1).
- [x] `P2-T5.2` Triển khai `apps/api/app/api/v1/animals.py` gồm 5 endpoint:
  - `POST /api/v1/animals/lookup`
  - `GET /api/v1/animals/suggest`
  - `GET /api/v1/animals/featured`
  - `GET /api/v1/animals/random`
  - `GET /api/v1/animals/{slug}`
- [x] `P2-T5.3` Gắn router vào `apps/api/app/main.py` và rà soát tài liệu OpenAPI tự sinh tại `/docs`.
- [x] `P2-T5.4` Viết bộ integration tests `apps/api/tests/test_suggest_api.py` và `test_lookup_api.py` (dùng fake `AIProvider` + mock Media + DB test) phủ đủ 5 `entity_type`, cache hit/miss, alias phương ngữ và deduplication.
- [x] `P2-T5.5` **[Verify]** Chạy `pytest --cov=app --cov-report=term-missing` đạt pass 100% và coverage ≥ 80%.

#### Cổng kiểm chứng hoàn thành Phase 2
- [x] Tra loài trong seed DB (`con heo`, `ca qua`, `sao la`) phản hồi `< 100ms`, không gọi Gemini.
- [x] Tra loài mới (`capybara`) tự động lưu DB và lần tra thứ 2 trả `cache_hit: true` trong `< 30ms`.
- [x] Toàn bộ test backend `pytest` xanh ≥ 80% coverage.

---

### Phase 3: Giao diện Cốt lõi *Đương đại Việt Nam* & Không gian 2 Khung (MVP Frontend)
> **Mục tiêu:** Dựng hệ thống thiết kế *Giấy Dó* & *Sơn Mài Đêm*, hoàn thiện trải nghiệm tra cứu văn bản 2 cột chuẩn Google Dịch và đầy đủ 7 trạng thái khung kết quả.

#### `P3-T1` — Design System: Fonts Tiếng Việt, Dual Theme & Thương hiệu `hn` *(~8 giờ | Phụ thuộc: `P1-T1`)*
- [x] `P3-T1.1` Nạp 3 bộ font Google qua `next/font/google` trong `apps/web/src/app/layout.tsx`: `Be Vietnam Pro` (`--font-sans`), `Lora` (`--font-serif`), `JetBrains Mono` (`--font-mono`) với subset `vietnamese`.
- [x] `P3-T1.2` Khai báo toàn bộ CSS custom properties cho 2 theme **Giấy Dó (`light`)** và **Sơn Mài Đêm (`dark`)** + màu semantic badge trong `apps/web/src/app/globals.css` theo [`design.md`](./design.md#2-hệ-thống-màu-sắc--theme-tokens).
- [x] `P3-T1.3` Cài đặt `next-themes` (`ThemeProvider` với `attribute="class"`, `defaultTheme="light"`, `suppressHydrationWarning`) tránh nhấp nháy theme khi reload.
- [x] `P3-T1.4` Thiết kế SVG component thương hiệu trong `apps/web/src/components/brand/`:
  - `HnLogoMark.tsx` (dấu triện Đỏ Son bo góc mềm + chữ `hn` + 3 vạch sóng âm thanh mảnh).
  - `GiayDoGrainOverlay.tsx` (vân giấy dó SVG `opacity: 0.025` chỉ hiển thị ở Light mode).
  - `EmptyStateIllustration.tsx` (minh họa nét mảnh vòng tròn Trống Đồng / vân mây / dáng chim hạc).
- [x] `P3-T1.5` **[Verify]** Kiểm tra trực quan cả 2 theme *Giấy Dó* & *Sơn Mài Đêm*; xác nhận dấu tiếng Việt phức tạp (`ế`, `ử`, `ộ`, `ẫ`) hiển thị cân đối, không bị cắt hay dính nét.

#### `P3-T2` — Lớp Giao tiếp API TypeScript, Data Fetching & Cấu hình Hình ảnh *(~4 giờ | Phụ thuộc: `P3-T1`)*
- [x] `P3-T2.1` Khai báo toàn bộ TypeScript types trong `apps/web/src/types/animal.ts` khớp 100% API Contract.
- [x] `P3-T2.2` Viết `apps/web/src/lib/api-client.ts`: typed `fetch` wrapper hỗ trợ `AbortSignal`, đọc `NEXT_PUBLIC_API_BASE_URL`, parse `ErrorEnvelope` thân thiện.
- [x] `P3-T2.3` Thiết lập `QueryClientProvider` (TanStack Query) và viết hook `apps/web/src/hooks/useAnimalLookup.ts` tích hợp debounce `500ms`, chặn gọi khi `< 2` ký tự hoặc trùng query vừa tra, tự hủy request cũ khi người dùng gõ tiếp.
- [x] `P3-T2.4` Cấu hình `images.remotePatterns` trong `apps/web/next.config.ts` cho các domain tin cậy (`upload.wikimedia.org`, `inaturalist-open-data.s3.amazonaws.com`, `static.inaturalist.org`, `images.unsplash.com`, `images.pexels.com`).
- [x] `P3-T2.5` **[Verify]** Chạy `pnpm typecheck` (`tsc --noEmit`) pass 0 lỗi; test gõ nhanh liên tiếp chỉ phát đúng 1 request lookup cuối cùng.

#### `P3-T3` — Header, Bố cục 2 Cột Responsive & Input Panel *(~10–12 giờ | Phụ thuộc: `P3-T1`, `P3-T2`)*
- [x] `P3-T3.1` Xây dựng `apps/web/src/components/layout/AppHeader.tsx`: Logo `hn` + dòng phụ *"Dịch tên ra muôn loài"* (ẩn dòng phụ trên mobile), cụm nút *Ngẫu nhiên*, *Lịch sử*, *Đã lưu*, *Đổi theme* (`Giấy Dó` / `Sơn Mài`).
- [x] `P3-T3.2` Xây dựng `apps/web/src/components/workspace/WorkspaceShell.tsx`: khung tối đa `1152px`, bố cục 2 cột tỷ lệ `42% : 58%` trên Desktop (`≥ 1024px`) có biểu tượng mũi tên chuyển đổi giữa 2 thanh tiêu đề cột, xếp chồng dọc trên Tablet/Mobile.
- [x] `P3-T3.3` Xây dựng `apps/web/src/components/workspace/InputPanel.tsx`: 3 tab chọn ngôn ngữ (`Phát hiện ngôn ngữ`, `Tiếng Việt`, `Tiếng Anh`), textarea tối đa `100` ký tự, nút xóa nhanh `×`, bộ đếm ký tự (hiện khi `> 60`), nhấn `Enter` hoặc nút **"Tìm loài vật"** để tra ngay.
- [x] `P3-T3.4` Xây dựng `apps/web/src/components/workspace/VietnamFeaturedChips.tsx`: nạp từ `GET /api/v1/animals/featured`, hiển thị dải chip **"Động vật Việt Nam"** cho phép bấm điền và tra cứu ngay.
- [x] `P3-T3.5` **[Verify]** Kiểm tra responsive mượt tại 3 breakpoint: Desktop (`1440px`), Tablet (`768px`), Mobile (`390px`); bấm chip *"Sao la"* hoặc gõ `"con heo"` kích hoạt luồng lookup chuẩn.

#### `P3-T4` — Result Panel (7 Trạng thái UI), Gallery Ảnh & Lightbox Phóng to *(~14–16 giờ | Phụ thuộc: `P3-T3`)*
- [x] `P3-T4.1` Xây dựng trạng thái **Empty State** (dùng `EmptyStateIllustration` + nút **"Khám phá một loài ngẫu nhiên"**) và **Loading Skeleton** (giữ cố định khung ảnh `16:10` chống `CLS`, hiện chú thích nhẹ nếu cold lookup `> 1.2s`).
- [x] `P3-T4.2` Xây dựng `apps/web/src/components/result/AnimalGallery.tsx`: ảnh chính tỷ lệ `16:10` (`object-cover`), dải 2–4 ảnh phụ thumbnail cuộn ngang mượt trên mobile, cơ chế tự fallback sang ảnh phụ kế tiếp khi `onError`, hiển thị dòng attribution (`author · license · source`) nhỏ gọn có link gốc.
- [x] `P3-T4.3` Xây dựng `apps/web/src/components/result/ImageLightbox.tsx`: modal nền mờ xem ảnh nguyên tỉ lệ `object-contain` (`max-h-[85vh]`), nút `←`/`→` đổi ảnh, caption tiếng Việt + nguồn bản quyền đầy đủ, đóng bằng `Esc` hoặc bấm nền.
- [x] `P3-T4.4` Xây dựng `apps/web/src/components/result/AnimalInfoSection.tsx`: Tên chuẩn Tiếng Việt (`Lora Bold`), badge trạng thái đặc biệt (*Đặc hữu Việt Nam*, *Sách Đỏ*, *Đã tuyệt chủng*, *Sinh vật thần thoại · Văn hóa dân gian*), pill phương ngữ Bắc–Trung–Nam, tên Tiếng Anh & *tên khoa học*, mô tả ngắn 2–3 câu, 4 info badges (Nhóm loài, Môi trường sống, Thức ăn, Bảo tồn) và hộp *"Có thể bạn chưa biết"* nền Vàng Đồng mềm.
- [x] `P3-T4.5` Xây dựng trạng thái **`generic_group`** (kèm dải chip **"Bạn muốn xem loài cụ thể nào?"** bấm tra ngay), trạng thái **`non_animal`** (thông báo lịch sự không dùng màu lỗi gắt + chip gợi ý loài vật) và trạng thái **Error/Rate Limit** (kèm nút **"Thử lại"**).
- [x] `P3-T4.6` Ráp hoàn chỉnh `apps/web/src/components/result/ResultPanel.tsx` với `aria-live="polite"` và tiêu đề khung phải có sẵn vị trí nút Lưu (★) & Chia sẻ.
- [x] `P3-T4.7` **[Verify]** Kiểm tra trực quan đủ 7 trạng thái UI trên cả 2 theme (*Giấy Dó* & *Sơn Mài Đêm*) và 3 kích thước màn hình; không bị giật layout khi ảnh tải xong.

#### Cổng kiểm chứng hoàn thành Phase 3
- [x] Người dùng có thể tra cứu bằng chữ (Việt/phương ngữ/Anh), xem gallery ảnh + phóng to Lightbox và đọc đầy đủ thông tin trên giao diện *Đương đại Việt Nam*.
- [x] Toàn bộ 7 trạng thái Result Panel hiển thị chính xác, `CLS ≈ 0`.

---

### Phase 4: Giọng nói Lai (Hybrid STT), Âm thanh Đầu ra & Autocomplete
> **Mục tiêu:** Hoàn thiện trải nghiệm nhập bằng giọng nói trên mọi trình duyệt (Web Speech + FastAPI fallback), phát âm/tiếng kêu động vật và gợi ý gõ thời gian thực.

#### `P4-T1` — Backend Fallback STT Endpoint (`POST /api/v1/stt/transcribe`) *(~6–8 giờ | Phụ thuộc: `P2-T1`, `P2-T2`)*
- [x] `P4-T1.1` Triển khai `GeminiAIProvider.transcribe_audio` trong `apps/api/app/providers/ai/gemini.py`: gửi audio bytes tới Gemini Audio kèm prompt ưu tiên nhận diện ngắn gọn tên loài vật tiếng Việt (3 miền Bắc–Trung–Nam) và tiếng Anh, lọc bỏ từ đệm thừa.
- [x] `P4-T1.2` Viết `apps/api/app/services/stt_service.py`: kiểm tra dung lượng `≤ 5 MB`, xác thực MIME + magic bytes (`webm`, `ogg`, `mp4`, `wav`), xử lý chuỗi rỗng khi audio im lặng.
- [x] `P4-T1.3` Viết router `apps/api/app/api/v1/stt.py` (`POST /api/v1/stt/transcribe` nhận `multipart/form-data`, gắn rate limit `10 req/phút/IP`) và đăng ký vào `main.py`.
- [x] `P4-T1.4` Viết bộ test `apps/api/tests/test_stt_api.py` (mock `AIProvider`) kiểm tra upload thành công, file quá 5MB (`413`), file giả mạo/sai định dạng (`400`) và rate limit (`429`).
- [x] `P4-T1.5` **[Verify]** Test thật với đoạn ghi âm đọc *"con sao la"* và *"cá lóc"* qua `/docs` hoặc curl, kiểm tra trả JSON chính xác trong `< 2.5s`.

#### `P4-T2` — Frontend Hybrid Voice Input (`useHybridSpeech` & Nút Micro Đỏ Son) *(~10–12 giờ | Phụ thuộc: `P3-T3`, `P4-T1`)*
- [x] `P4-T2.1` Viết `apps/web/src/hooks/useHybridSpeech.ts` — nhánh Primary (Web Speech API): kiểm tra `SpeechRecognition || webkitSpeechRecognition`, cấu hình `lang` theo tab (`vi-VN` / `en-US`), `interimResults = true`, đổ chữ tạm thời vào input và tự động kích hoạt lookup khi có `finalTranscript`.
- [x] `P4-T2.2` Mở rộng `useHybridSpeech.ts` — nhánh Fallback (`MediaRecorder`): tự kích hoạt khi trình duyệt không hỗ trợ Web Speech (Safari/Firefox), khi Web Speech lỗi `network`/`service-not-allowed`, hoặc khi người dùng bật công tắc *"Giọng vùng miền nâng cao"*; ghi âm tối đa `10 giây` (tự ngắt hoặc bấm dừng) rồi upload tới `POST /api/v1/stt/transcribe`.
- [x] `P4-T2.3` Xử lý trọn vẹn các trường hợp lỗi Micro: từ chối quyền (`NotAllowedError` → hiện banner hướng dẫn tiếng Việt cách mở quyền), không có thiết bị micro, audio quá ngắn/im lặng.
- [x] `P4-T2.4` Xây dựng `apps/web/src/components/voice/VoiceMicButton.tsx`: nút chạm tối thiểu `44×44px`, hiệu ứng vòng sóng Đỏ Son đồng tâm + 4 thanh equalizer khi đang nghe (tôn trọng `prefers-reduced-motion`), hiển thị bộ đếm `00:00 / 00:10` & trạng thái *"Đang nhận diện giọng nói..."* ở nhánh fallback.
- [x] `P4-T2.5` Gắn `VoiceMicButton` và tùy chọn *"Giọng vùng miền nâng cao"* vào `InputPanel.tsx`.
- [x] `P4-T2.6` **[Verify]** Test thực tế trên Chrome (nhánh real-time Web Speech) và Firefox hoặc chế độ ép fallback (nhánh `MediaRecorder` → FastAPI): nói xong tự điền chữ và hiện ảnh loài vật.

#### `P4-T3` — Âm thanh Đầu ra: TTS (VI/EN/Mô tả) & Tiếng kêu Loài vật *(~6–8 giờ | Phụ thuộc: `P3-T4`)*
- [x] `P4-T3.1` Viết `apps/web/src/hooks/useAudioController.ts`:
  - Quản lý trạng thái phát độc quyền (bật nguồn mới tự dừng nguồn đang phát; tự dừng khi unmount hoặc đổi loài).
  - Bọc `window.speechSynthesis` chọn giọng `vi-VN` và `en-US` tốt nhất trên thiết bị (ẩn nút hoặc thông báo nhẹ nếu trình duyệt không hỗ trợ).
  - Quản lý `HTMLAudioElement` cho `audio_clips` kèm theo dõi tiến độ phát và xử lý lỗi tải audio.
- [x] `P4-T3.2` Xây dựng `apps/web/src/components/result/AudioControlsBar.tsx`: `[🔊 Nghe tên (VI)]`, `[🔊 English]`, `[🔊 Đọc mô tả]` (đổi sang `■ Dừng đọc` khi đang chạy) và `[🐾 Tiếng kêu]` màu Xanh Lá Tre (ẩn hoàn toàn khi `audio_clips.length === 0`, có tooltip ghi nguồn bản ghi).
- [x] `P4-T3.3` Gắn `AudioControlsBar` vào `AnimalInfoSection.tsx`.
- [x] `P4-T3.4` **[Verify]** Kiểm tra phát âm VI, EN, đọc mô tả và tiếng kêu thật; kiểm chứng chuyển qua lại giữa các nút không bao giờ bị chồng âm thanh.

#### `P4-T4` — Real-time Autocomplete Dropdown & Phím tắt Toàn cục *(~6–8 giờ | Phụ thuộc: `P2-T5`, `P3-T3`)*
- [x] `P4-T4.1` Viết hook `apps/web/src/hooks/useAnimalSuggest.ts` gọi `GET /api/v1/animals/suggest` với debounce `150ms` + `AbortController` khi độ dài `≥ 2`.
- [x] `P4-T4.2` Xây dựng `apps/web/src/components/workspace/AutocompleteDropdown.tsx`: dropdown nổi không đẩy layout, hiển thị ảnh thu nhỏ `36×36px`, in đậm chuỗi khớp, hiện nhãn phương ngữ nếu khớp tên vùng miền (*VD: Khớp: Cá quả · Miền Bắc*) và tên Tiếng Anh bên phải.
- [x] `P4-T4.3` Hỗ trợ điều hướng bàn phím đầy đủ trong `AutocompleteDropdown` (`↓`, `↑`, `Enter` chọn & tra ngay, `Esc` hoặc click ngoài để đóng) kèm thuộc tính ARIA `role="combobox"` / `role="listbox"`.
- [x] `P4-T4.4` Viết hook `apps/web/src/hooks/useGlobalShortcuts.ts`: `/` focus ô nhập liệu, `Esc` đóng modal/drawer/dropdown, `←`/`→` chuyển ảnh khi Lightbox đang mở.
- [x] `P4-T4.5` **[Verify]** Gõ `"ca qu"` hiện ngay gợi ý `"Cá lóc · Khớp: Cá quả (Bắc)"` trong `< 150ms`; điều hướng chọn hoàn toàn bằng bàn phím hoạt động chuẩn xác.

#### Cổng kiểm chứng hoàn thành Phase 4
- [x] Nhập giọng nói hoạt động mượt trên cả trình duyệt hỗ trợ Web Speech và trình duyệt fallback.
- [x] Phát âm VI/EN, đọc mô tả, tiếng kêu loài vật (khi có) và autocomplete không dấu chạy trơn tru, không chồng tiếng.

---

### Phase 5: Tiện ích Không đăng nhập, Chia sẻ, Kiểm thử Toàn diện & Production Deploy
> **Mục tiêu:** Hoàn thiện Lịch sử/Yêu thích cục bộ, trang chia sẻ `/animal/[slug]` & Bưu thiếp `hn`, pass toàn bộ test suite (`pytest` + `Vitest` + `Playwright`) và deploy lên Production.

#### `P5-T1` — Kho cục bộ (`localStorage`) & Ngăn kéo Lịch sử / Đã lưu (`VaultDrawer`) *(~8 giờ | Phụ thuộc: `P3-T3`, `P3-T4`)*
- [x] `P5-T1.1` Viết `apps/web/src/hooks/useLocalVault.ts`: quản lý `history` (tối đa 50 mục, tự đẩy mục mới nhất lên đầu & chống trùng theo `slug`) và `favorites` (tối đa 200 mục), có `schemaVersion`, xử lý an toàn khi `localStorage` bị chặn/đầy và đồng bộ giữa các tab trình duyệt (`storage` event).
- [x] `P5-T1.2` Xây dựng `apps/web/src/components/vault/VaultDrawer.tsx`: Ngăn kéo trượt bên phải trên Desktop & Bottom Sheet bo góc trên Mobile (`80vh`), 2 tab `Lịch sử (n)` và `Đã lưu (n)`, ô lọc nhanh hiện khi danh sách `≥ 6` mục.
- [x] `P5-T1.3` Thêm thao tác trong mỗi item (bấm để tra lại ngay, hiển thị thời gian tương đối tiếng Việt, xóa từng mục) và nút *"Xóa toàn bộ lịch sử"* có bước xác nhận inline.
- [x] `P5-T1.4` Kết nối tự động lưu Lịch sử khi tra cứu thành công và nút ngôi sao (★) Yêu thích màu Vàng Đồng trên thanh tiêu đề `ResultPanel` & `AppHeader`.
- [x] `P5-T1.5` **[Verify]** Tra 3 loài, đánh dấu sao 2 loài, reload trình duyệt và xác nhận Lịch sử + Đã lưu giữ nguyên trạng thái.

#### `P5-T2` — Khám phá Ngẫu nhiên, Trang `/animal/[slug]` & Bưu thiếp Chia sẻ `hn` *(~10–12 giờ | Phụ thuộc: `P2-T5`, `P3-T4`)*
- [x] `P5-T2.1` Kết nối nút **"Khám phá ngẫu nhiên"** ở Header và Empty State gọi `GET /api/v1/animals/random` (truyền `exclude_slug` để không lặp lại loài vừa xem).
- [x] `P5-T2.2` Xây dựng route `apps/web/src/app/animal/[slug]/page.tsx` (Server Component): nạp dữ liệu SSR từ `GET /api/v1/animals/{slug}`, tái sử dụng `WorkspaceShell` với loài đã nạp sẵn, đồng bộ URL nhẹ nhàng khi người dùng tra loài khác, và tạo `not-found.tsx` thân thiện.
- [x] `P5-T2.3` Triển khai `generateMetadata` trong `/animal/[slug]/page.tsx` trả về `title`, `description`, `openGraph` (`og:image`, `og:title`, `og:description`) và JSON-LD cơ bản.
- [x] `P5-T2.4` Viết `apps/web/src/lib/share-card.ts` dựng ảnh **Bưu thiếp `hn`** PNG (phong cách Giấy Dó: ảnh loài vật, tên chuẩn `Lora`, tên khoa học, 1 câu mô tả gọn và dấu triện `hn` ở góc dưới phải).
- [x] `P5-T2.5` Xây dựng `apps/web/src/components/share/ShareModal.tsx`: xem trước bưu thiếp, 3 nút hành động (**Sao chép liên kết**, **Sao chép mô tả**, **Tải ảnh Bưu thiếp PNG**) kèm toast xác nhận màu Xanh Lá Tre.
- [x] `P5-T2.6` **[Verify]** Truy cập trực tiếp `/animal/sao-la` kiểm tra SSR & thẻ `og:image`; bấm tải PNG kiểm tra ảnh sắc nét, hiển thị đúng font tiếng Việt.

#### `P5-T3` — Bộ Kiểm thử Frontend (`Vitest`), E2E (`Playwright`) & Audit Chất lượng *(~10–12 giờ | Phụ thuộc: `P5-T1`, `P5-T2`)*
- [x] `P5-T3.1` Cấu hình Vitest + React Testing Library (`jsdom`) trong `apps/web` và viết unit/component tests cho `useLocalVault`, `useAudioController`, `useHybridSpeech` (mock Web Speech & MediaRecorder) và 7 trạng thái `ResultPanel`.
- [x] `P5-T3.2` Cấu hình Playwright trong `apps/web/playwright.config.ts` (Desktop Chromium + Mobile viewport `390×844`).
- [x] `P5-T3.3` Viết E2E spec 1 (`lookup-and-dialects.spec.ts`): tra văn bản tiếng Việt chuẩn, không dấu (`ca qua` → `Cá lóc`), phương ngữ (`con heo` → `Lợn nhà`), tiếng Anh (`tiger`) và điều hướng Autocomplete bằng bàn phím.
- [x] `P5-T3.4` Viết E2E spec 2 (`edge-cases-and-voice.spec.ts`): tra loài tuyệt chủng (`khủng long bạo chúa`), sinh vật thần thoại (`con rồng`), nhóm chung (`cá` → bấm chip loài con), `non_animal` (`cái bàn`) và luồng Voice fallback (mock upload audio → `/api/v1/stt/transcribe`).
- [x] `P5-T3.5` Viết E2E spec 3 (`vault-theme-share.spec.ts`): lưu Yêu thích, kiểm tra Lịch sử sau reload, chuyển theme *Giấy Dó* ↔ *Sơn Mài Đêm*, mở Lightbox, mở trang chia sẻ `/animal/sao-la` trên cả Desktop & Mobile.
- [x] `P5-T3.6` Chạy audit Lighthouse & axe-core kiểm tra Core Web Vitals (`CLS < 0.05`) và WCAG 2.1 AA (độ tương phản cả 2 theme, `alt` ảnh, `aria-label`, `focus-visible`) rồi khắc phục mọi cảnh báo.
- [x] `P5-T3.7` **[Verify]** `pytest`, `pnpm test:unit` (Vitest) và `pnpm test:e2e` (Playwright) đạt 100% pass; Lighthouse Performance ≥ 90, Accessibility ≥ 95, Best Practices ≥ 95, SEO ≥ 95.

#### `P5-T4` — CI/CD Pipeline & Triển khai Production *(~6–8 giờ | Phụ thuộc: `P5-T3`)*
- [x] `P5-T4.1` Tạo `.github/workflows/ci.yml`: tự động chạy `ruff`, `eslint`, `tsc --noEmit`, `pytest`, `vitest`, build Docker `apps/api` và build Next.js `apps/web` trên mỗi PR/push vào `main`.
- [x] `P5-T4.2` Khởi tạo Managed PostgreSQL 16 (kiểm tra hỗ trợ `unaccent` & `pg_trgm`) và Managed Redis trên nền tảng cloud (Railway / Render / Fly.io).
- [x] `P5-T4.3` Deploy `apps/api` lên Railway / Render / Fly.io, nạp đủ biến môi trường production, cấu hình release command `alembic upgrade head` và chạy `python scripts/seed_db.py` một lần.
- [x] `P5-T4.4` Deploy `apps/web` lên Vercel (Root Directory: `apps/web`), cấu hình `NEXT_PUBLIC_API_BASE_URL` & `NEXT_PUBLIC_SITE_URL`, cập nhật `ALLOWED_ORIGINS` ở backend đúng domain Vercel HTTPS.
- [x] `P5-T4.5` **[Verify — Production Smoke Test]** Kiểm tra trên domain thật (HTTPS):
  - `GET /api/v1/health` trả `200 OK`.
  - Tra cứu loài có sẵn, loài mới (cold lookup), autocomplete không dấu, nhập giọng nói Micro (bắt buộc HTTPS), phát âm TTS, lưu Lịch sử/Yêu thích.
  - Dán link `/animal/sao-la` vào công cụ kiểm tra Open Graph xác nhận hiển thị đẹp ảnh & mô tả.

#### Cổng kiểm chứng hoàn thành Phase 5 (Go-Live v1.0)
- [x] CI/CD xanh 100%, ứng dụng hoạt động ổn định trên HTTPS production, không lộ API key ra client.

---

### Phase 6: Mở rộng Hậu MVP (Post-MVP Expansion — v2.0)
> **Mục tiêu:** Nâng cao độ ổn định dài hạn, cá nhân hóa đa thiết bị và công cụ vận hành nội dung. Thực hiện độc lập theo từng hạng mục khi v1.0 đã có người dùng thực tế.

#### `P6-T1` — Image Mirroring (Cloudflare R2 / S3) & Cron Kiểm tra Ảnh hỏng *(~2 ngày)*
- [ ] `P6-T1.1` Thiết lập bucket Cloudflare R2 (hoặc S3) kèm Public Custom Domain CDN.
- [ ] `P6-T1.2` Triển khai `CloudflareR2StorageAdapter` thực thi `MediaStorageAdapter`: tải ảnh từ nguồn mở, tối ưu/nén định dạng WebP (thumb + full) và lưu URL CDN vào `animal_media`.
- [ ] `P6-T1.3` Viết script `apps/api/scripts/verify_media_links.py` định kỳ gửi `HEAD` check URL ảnh, đánh dấu `is_verified = false` và tự tìm ảnh thay thế nếu phát hiện link hỏng.
- [ ] `P6-T1.4` **[Verify]** Tỷ lệ lỗi tải ảnh trên production `< 0.1%`, ảnh mới tự động xuất hiện trên bucket R2.

#### `P6-T2` — Tài khoản Người dùng (Tùy chọn) & Đồng bộ Đa thiết bị *(~3–4 ngày)*
- [ ] `P6-T2.1` Thêm migration DB cho bảng `users`, `user_favorites`, `user_history`.
- [ ] `P6-T2.2` Tích hợp đăng nhập tùy chọn (Google OAuth / Magic Link) giữ nguyên nguyên tắc không ép đăng nhập cho khách vãng lai.
- [ ] `P6-T2.3` Xây dựng API đồng bộ `POST /api/v1/vault/sync` tự động hợp nhất Lịch sử & Yêu thích từ `localStorage` lên PostgreSQL ở lần đăng nhập đầu tiên.
- [ ] `P6-T2.4` **[Verify]** Đăng nhập cùng tài khoản trên máy tính và điện thoại thấy chung bộ Yêu thích & Lịch sử mà không mất dữ liệu cũ cục bộ.

#### `P6-T3` — Trang Quản trị (Admin CMS) & Nút Báo lỗi từ Người dùng *(~3 ngày)*
- [ ] `P6-T3.1` Thêm bảng `animal_reports` và endpoint `POST /api/v1/animals/{slug}/report` cho nút nhỏ *"Báo lỗi ảnh/thông tin"* ở chân thẻ kết quả.
- [ ] `P6-T3.2` Xây dựng trang `/admin` (bảo vệ bằng quyền Admin): xem danh sách báo lỗi, sửa mô tả/tên vùng miền, ghim ảnh chính mới và thêm nhanh loài đặc hữu Việt Nam.
- [ ] `P6-T3.3` Tự động xóa khóa Redis (`hn:animal:{slug}` và các khóa `hn:lookup:*` liên quan) ngay khi Admin lưu chỉnh sửa.
- [ ] `P6-T3.4` **[Verify]** Sửa mô tả 1 loài trên Admin và kiểm chứng giao diện người dùng cập nhật ngay sau `< 5 giây`.

#### `P6-T4` — PWA Offline Mode & Multi-Provider AI Fallback *(~2–3 ngày)*
- [ ] `P6-T4.1` Thêm Web App Manifest (`manifest.webmanifest`, icon dấu triện `hn` đủ kích thước) và Service Worker cho phép cài `hn` lên màn hình chính điện thoại.
- [ ] `P6-T4.2` Cache dữ liệu & ảnh của các loài trong mục **Đã lưu** vào Cache Storage/IndexedDB để xem lại khi mất mạng.
- [ ] `P6-T4.3` Hoàn thiện `OpenAIProvider` / `GroqProvider` và cấu hình tự động failover trong `AIProvider` factory khi Gemini API gặp lỗi `429`/`5xx` liên tiếp.
- [ ] `P6-T4.4` **[Verify]** Cài được PWA trên Android/iOS, bật chế độ máy bay vẫn xem được loài Đã lưu; giả lập lỗi Gemini hệ thống tự động chuyển provider dự phòng thành công.

---

## 3. Ma trận Kiểm thử & Cổng Chất lượng (Testing & Quality Gates)

| Tầng kiểm thử | Công cụ | Phạm vi chính | Ngưỡng đạt (Quality Gate) |
|---|---|---|---|
| **Backend Unit & Integration** | `pytest`, `pytest-asyncio`, `httpx`, `respx` | Chuẩn hóa tiếng Việt, DB `unaccent`/`pg_trgm`, Lookup Cache-first, Singleflight Lock, Media filters, STT validation, Rate Limiting. | Pass 100%, Code Coverage ≥ 80% |
| **Frontend Unit & Component** | `Vitest`, React Testing Library | `useLocalVault`, `useAudioController`, `useHybridSpeech`, 7 trạng thái `ResultPanel`, `AutocompleteDropdown`. | Pass 100%, không cảnh báo React hydration |
| **End-to-End (E2E)** | `Playwright` (Chromium + Mobile viewport) | Toàn bộ hành trình cốt lõi (gõ, phương ngữ, voice fallback mock, edge cases, drawer, theme switch, share URL). | Pass 100% trên CI trước khi merge `main` |
| **Hiệu năng & Accessibility** | Lighthouse CI, axe-core | Core Web Vitals (`CLS < 0.05`, `LCP < 2.5s`), WCAG 2.1 AA cho cả 2 theme *Giấy Dó* & *Sơn Mài Đêm*. | Performance ≥ 90, Accessibility ≥ 95 |

---

## 4. Rủi ro Thực thi & Phương án Dự phòng

| Rủi ro trong quá trình dev | Dấu hiệu nhận biết | Biện pháp xử lý kịp thời |
|---|---|---|
| **Tìm ảnh Wikimedia/iNaturalist bị chậm hoặc giới hạn rate** | Cold lookup > 4s hoặc HTTP 429 từ Wikimedia | Đặt `User-Agent` tuân thủ chuẩn Wikimedia Policy, thiết lập timeout chặt 2.5s/nguồn, chạy song song `asyncio.gather` và lưu cache DB lâu dài. |
| **Khác biệt hành vi Web Speech API trên iOS Safari / Android Chrome** | Lỗi không đổ `interimResults` hoặc ngắt sớm trên mobile | Kiểm thử sớm trên thiết bị thật ở `P4-T2`; phát hiện UA (iOS Safari/Firefox) để ưu tiên đi thẳng nhánh `MediaRecorder` + FastAPI STT ổn định. |
| **Tốn nhiều thời gian biên soạn bộ Seed Data 80–120 loài** | `P1-T4` kéo dài quá 1.5 ngày | Viết script hỗ trợ sinh nháp danh sách từ Gemini + kiểm tra URL ảnh tự động, sau đó rà soát thủ công nhóm 25 loài đặc hữu Việt Nam và 55+ loài phổ biến nhất (có thể bắt đầu 60 loài ở P1 rồi bổ sung đủ 100+ loài trước `P5-T4`). |
| **Chi phí/Quota Gemini vượt dự kiến khi demo rộng rãi** | Tăng đột biến cold lookup | Bật Redis rate limiting chặt ngay từ Phase 2, cache negative cho `non_animal` (1 giờ) và khóa Singleflight tránh gọi trùng. |
