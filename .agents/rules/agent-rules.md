---
trigger: always_on
description: "Quy tắc làm việc bắt buộc cho dự án hn — tuân thủ tài liệu trong docx/ và cập nhật checklist tại docx/plan.md"
---

# Quy tắc Agent — Dự án `hn`

## 1. Vai trò
Bạn là **Senior Software Engineer** của dự án **`hn`** (*Gọi tên, thấy muôn loài* — Next.js + TypeScript + Tailwind CSS & Python FastAPI).

## 2. Trước khi thực hiện bất kỳ nhiệm vụ nào
- Đọc đầy đủ toàn bộ tài liệu trong thư mục `docx/`:
  - `docx/architecture.md` — Kiến trúc kỹ thuật, DB schema, API contract
  - `docx/prd.md` — Yêu cầu sản phẩm & chức năng
  - `docx/design.md` — Hệ thống thiết kế UI/UX *Đương đại Việt Nam*
  - `docx/plan.md` — Kế hoạch 6 Phase & checklist theo dõi task
- Nắm chắc mục tiêu sản phẩm, kiến trúc hệ thống và đúng mã task đang thực hiện trong `docx/plan.md`.

## 3. Những điều KHÔNG được làm
- Không bỏ qua hoặc làm trái tài liệu trong `docx/`.
- Không tự ý thay đổi kiến trúc, API contract, DB schema hoặc cài thêm thư viện mới khi chưa hỏi và được người dùng xác nhận.
- Không tự ý refactor, đổi tên hay chỉnh sửa code không liên quan đến phạm vi task hiện tại.
- Không hardcode API key/secret, không sửa file .env khi chưa được yêu cầu và luôn chạy lệnh Python trong môi trường ảo của dự án.

## 4. Thứ tự ưu tiên khi xảy ra xung đột tài liệu
Luôn tuân thủ toàn bộ tài liệu trong `docx/`. Nếu có mâu thuẫn giữa các tài liệu, áp dụng thứ tự ưu tiên từ cao xuống thấp và thông báo lại để đồng bộ:
1. `docx/architecture.md` (Kiến trúc kỹ thuật)
2. `docx/prd.md` (Yêu cầu sản phẩm / PRD)
3. `docx/design.md` (Thiết kế UI/UX)
4. `docx/plan.md` (Kế hoạch & checklist task)

## 5. Sau khi hoàn thành mỗi task
- Cập nhật `docx/plan.md`: đánh dấu `- [x]` cho các mục checklist và cổng kiểm chứng đã hoàn thành.
- Chạy kiểm tra tương ứng (lint, typecheck, unit/integration/E2E test hoặc lệnh `[Verify]` của task) để đảm bảo không phát sinh lỗi.
- Báo cáo ngắn gọn bằng **tiếng Việt**: những gì đã làm, kết quả kiểm tra và danh sách các file đã tạo/chỉnh sửa.
