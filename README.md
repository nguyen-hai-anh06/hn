# `hn` — Gọi tên, thấy muôn loài

Ứng dụng tra cứu hình ảnh và mô tả ngắn các loài vật mang phong cách **Đương đại Việt Nam**, lấy cảm hứng từ sự tức thì của Google Dịch. Đầu vào hỗ trợ văn bản (Tiếng Việt chuẩn, phương ngữ Bắc–Trung–Nam, Tiếng Anh) và giọng nói lai (Web Speech API + FastAPI STT).

## Cấu trúc dự án

```text
hn/
├── apps/
│   ├── web/        # Frontend: Next.js 15 (App Router) + TypeScript + Tailwind CSS
│   └── api/        # Backend: Python 3.12+ FastAPI + SQLAlchemy Async + Alembic
├── docx/           # Tài liệu dự án (architecture.md, prd.md, design.md, plan.md)
├── docker-compose.yml
└── .env.example
```

## Yêu cầu môi trường

- **Docker & Docker Compose** (khuyến nghị để chạy PostgreSQL 16 + Redis 7 + API + Web)
- **Node.js 20+** và **pnpm** (`corepack enable pnpm`)
- **Python 3.12+** (chạy lệnh Python trong môi trường ảo `apps/api/.venv`)

## Khởi chạy nhanh với Docker Compose

1. Tạo file `.env` từ mẫu nếu cần cấu hình API key:
   ```bash
   cp .env.example .env
   ```
2. Khởi chạy toàn bộ stack:
   ```bash
   docker compose up -d
   ```
3. Chạy migration CSDL và nạp dữ liệu tuyển chọn (`100` loài vật):
   ```bash
   docker compose exec api alembic upgrade head
   docker compose exec api python scripts/seed_db.py
   ```
4. Kiểm tra sức khỏe hệ thống:
   - API Health: http://localhost:8000/api/v1/health
   - API Docs (Swagger): http://localhost:8000/docs
   - Web App: http://localhost:3000

## Phát triển cục bộ (Local Dev)

### Backend (`apps/api`)

```bash
cd apps/api
python -m venv .venv
# Windows PowerShell: .\.venv\Scripts\Activate.ps1
# macOS/Linux: source .venv/bin/activate
pip install -e ".[dev]"

alembic upgrade head
python scripts/seed_db.py
uvicorn app.main:app --reload --port 8000
```

Kiểm tra lint & test backend:

```bash
ruff check .
pytest
```

### Frontend (`apps/web`)

```bash
cd apps/web
pnpm install
pnpm dev
```

Kiểm tra lint & typecheck frontend:

```bash
pnpm lint
pnpm typecheck
pnpm format:check
```

### Audit WCAG 2.1 AA & Lighthouse (`apps/web`)

```bash
pnpm build
pnpm exec playwright test e2e/accessibility-audit.spec.ts
pnpm audit:lighthouse
```

## Triển khai Production (`P5-T4`)

Dự án đã sẵn sàng tệp cấu hình cho CI ([`.github/workflows/ci.yml`](./.github/workflows/ci.yml)) và PaaS ([`render.yaml`](./render.yaml), [`apps/api/railway.toml`](./apps/api/railway.toml)):

1. **Managed PostgreSQL 16 & Redis:** Tạo PostgreSQL 16 (hỗ trợ extension `unaccent` và `pg_trgm`) cùng Managed Redis trên Railway / Render / Fly.io.
2. **Backend (`apps/api`):** Deploy từ [`apps/api/Dockerfile`](./apps/api/Dockerfile) (tự chạy `alembic upgrade head` và lắng nghe `$PORT`). Nạp các biến môi trường `DATABASE_URL`, `REDIS_URL`, `AI_PROVIDER=gemini`, `GEMINI_API_KEY`, `GEMINI_MODEL`, `ALLOWED_ORIGINS`, `RATE_LIMIT_ENABLED=true`. Sau lần deploy đầu, chạy một lần:
   ```bash
   python scripts/seed_db.py
   ```
3. **Frontend (`apps/web` lên Vercel):** Chọn **Root Directory** là `apps/web`, cấu hình `NEXT_PUBLIC_API_BASE_URL` (domain HTTPS của backend) và `NEXT_PUBLIC_SITE_URL` (domain HTTPS của Vercel), sau đó cập nhật `ALLOWED_ORIGINS` ở backend đúng domain Vercel.

## Tài liệu dự án

- [Kiến trúc hệ thống (`docx/architecture.md`)](./docx/architecture.md)
- [Yêu cầu sản phẩm (`docx/prd.md`)](./docx/prd.md)
- [Hệ thống thiết kế UI/UX (`docx/design.md`)](./docx/design.md)
- [Kế hoạch 6 Phase (`docx/plan.md`)](./docx/plan.md)
