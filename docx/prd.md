# PRD — Ứng dụng Tra cứu Hình ảnh Loài vật `hn`

> **Khẩu hiệu:** *Gọi tên, thấy muôn loài*
> **Phiên bản tài liệu:** 1.0
> **Trạng thái:** Đã chốt yêu cầu (Approved for Architecture & Implementation)
> **Công nghệ cốt lõi:** TypeScript (Next.js + Tailwind CSS) · Python (FastAPI) · PostgreSQL · Redis · Google Gemini API

---

## 1. Tổng quan sản phẩm (Executive Summary)

**`hn`** là ứng dụng web tra cứu trực quan lấy cảm hứng từ sự tối giản, tức thì của **Google Dịch**, được bản địa hóa sâu sắc theo **phong cách Việt Nam đương đại**. Thay vì dịch từ văn bản sang văn bản, `hn` "dịch" **tên một loài vật** (nhập bằng bàn phím hoặc giọng nói, bằng Tiếng Việt chuẩn, phương ngữ Bắc–Trung–Nam hoặc Tiếng Anh) thành **hình ảnh thực tế rõ nét kèm mô tả ngắn gọn, thông tin sinh học trực quan và âm thanh phát âm/tiếng kêu**.

Sản phẩm giải quyết nhu cầu tra cứu cực nhanh cho đại chúng — đặc biệt hữu ích khi phụ huynh muốn cho trẻ nhỏ xem ngay con vật vừa nhắc đến, học sinh tìm hiểu sinh học phổ thông, hoặc người dùng muốn biết tên gọi tương ứng giữa các vùng miền Việt Nam và tiếng Anh.

---

## 2. Vấn đề cần giải quyết & Cơ hội (Problem Statement)

| Nỗi đau hiện tại | Cách `hn` giải quyết |
|---|---|
| Tìm ảnh loài vật trên công cụ tìm kiếm phổ thông (Google Images) thường trả về kết quả lẫn lộn (đồ chơi, tranh chế, quảng cáo, món ăn, nội dung không an toàn cho trẻ nhỏ). | Chỉ trả về hình ảnh thực tế đã qua lọc từ nguồn mở uy tín (Wikimedia, iNaturalist, Unsplash) kèm bộ dữ liệu tuyển chọn sẵn cho các loài phổ biến & đặc hữu Việt Nam. |
| Tiếng Việt có nhiều tên gọi vùng miền khác nhau (*lợn/heo*, *cá quả/cá lóc/cá tràu*, *nhím/dím*, *bọ ngựa/ngựa trời*) hoặc người dùng gõ không dấu/sai chính tả. | Hỗ trợ chuẩn hóa phương ngữ Bắc–Trung–Nam, tự động sửa lỗi không dấu/chính tả và hiển thị đầy đủ các tên gọi vùng miền tương ứng. |
| Trẻ nhỏ hoặc người lớn tuổi gặp khó khăn khi gõ chính xác tên loài vật. | Hỗ trợ nhập liệu bằng **giọng nói (Voice Input)** lai (real-time trên trình duyệt + fallback backend STT bắt giọng vùng miền tốt) và phát âm đọc kết quả (TTS). |
| Bách khoa toàn thư (Wikipedia) quá dài dòng, nhiều thuật ngữ học thuật khi người dùng chỉ muốn xem ảnh và hiểu nhanh trong 5 giây. | Hiển thị giao diện 2 khung tối giản kiểu Google Dịch: mô tả cô đọng 2–3 câu dễ hiểu, bộ thẻ thông tin nhanh và 1 mục *"Có thể bạn chưa biết"*. |

---

## 3. Đối tượng người dùng mục tiêu (Target Personas)

### Persona 1: Phụ huynh & Trẻ nhỏ (Chị Minh, 33 tuổi & bé An, 6 tuổi)
- **Bối cảnh:** Bé nghe kể chuyện hoặc xem sách thấy nhắc đến *"con sao la"*, *"con vượn"*, *"cá quả"* và hỏi mẹ trông nó như thế nào.
- **Nhu cầu:** Mở điện thoại, bấm nút micro đọc tên con vật, trong 1–2 giây thấy ngay ảnh thật rõ nét, nghe được cách đọc tên tiếng Việt/tiếng Anh và tiếng kêu của con vật đó (nếu có). Nội dung phải sạch, dễ hiểu, an toàn cho trẻ em.

### Persona 2: Học sinh & Sinh viên (Nam, 15 tuổi)
- **Bối cảnh:** Đang học môn Sinh học hoặc Tiếng Anh, gặp từ *"pangolin"* hoặc *"tê tê"* cần nhớ mặt loài vật, nhóm loài, chế độ ăn và tình trạng bảo tồn.
- **Nhu cầu:** Gõ Tiếng Anh hoặc Tiếng Việt không dấu (`te te`), nhận ngay tên chuẩn Tiếng Việt, tên khoa học, ảnh nhiều góc nhìn và thông tin tóm tắt ngắn gọn để ôn tập.

### Persona 3: Người dùng đại chúng & Yêu thiên nhiên (Anh Hùng, 28 tuổi)
- **Bối cảnh:** Nghe bạn miền Trung/Nam nhắc *"con dông"*, *"cá lóc"*, *"bù xít"* hoặc tò mò về động vật đặc hữu Việt Nam.
- **Nhu cầu:** Tra nhanh không cần đăng nhập, xem sự khác nhau giữa tên gọi Bắc–Trung–Nam, lưu lại vài loài thú vị vào mục Yêu thích và chia sẻ đường link cho bạn bè.

---

## 4. Phạm vi sản phẩm (Product Scope)

### 4.1. Trong phạm vi v1.0 (In-Scope — MVP đến Production)
1. **Không gian làm việc 2 khung kiểu Google Dịch:** Khung nhập tên loài vật (trái/trên) và khung kết quả hình ảnh + mô tả (phải/dưới), responsive mượt trên Desktop, Tablet và Mobile.
2. **Đa phương thức đầu vào:**
   - Nhập văn bản (Tiếng Việt có dấu/không dấu, phương ngữ Bắc–Trung–Nam, Tiếng Anh) với tự động nhận diện ngôn ngữ (hoặc chọn thủ công: *Tự động*, *Tiếng Việt*, *Tiếng Anh*).
   - Gợi ý tự động khi đang gõ (Autocomplete) và tự động tra cứu sau khi dừng gõ (~500ms debounce) kèm nút tra cứu thủ công / phím `Enter`.
   - Nhập bằng giọng nói (Hybrid STT): Web Speech API thời gian thực + Fallback ghi âm gửi FastAPI STT (Gemini Audio).
3. **Thẻ kết quả trực quan & cân bằng:**
   - 1 ảnh chính độ phân giải cao + 2–4 ảnh phụ (thumbnail/lightbox) kèm ghi rõ nguồn & bản quyền (attribution).
   - Tên chuẩn Tiếng Việt, các tên gọi vùng miền (Bắc–Trung–Nam nếu có), tên Tiếng Anh và tên khoa học (*binomial name*).
   - Mô tả ngắn 2–3 câu bằng Tiếng Việt tự nhiên, dễ hiểu.
   - Bộ badge thông tin nhanh: **Nhóm loài**, **Môi trường sống**, **Thức ăn**, **Tình trạng bảo tồn** (nếu đáng chú ý) và nhãn **Đặc hữu/Quý hiếm tại Việt Nam** (nếu phù hợp).
   - 1 mục **"Có thể bạn chưa biết"** (1 câu sự thật thú vị).
4. **Âm thanh đầu ra:**
   - Nút loa phát âm tên loài (Tiếng Việt & Tiếng Anh) và đọc mô tả ngắn (Web Speech Synthesis / TTS).
   - Trình phát tiếng kêu thật của loài vật nếu nguồn mở (Wikimedia Commons / Xeno-canto) có bản ghi hợp lệ.
5. **Xử lý thông minh các trường hợp biên:**
   - Động vật tuyệt chủng (VD: *khủng long bạo chúa*, *voi ma mút*) → hiển thị đầy đủ kèm nhãn **"Đã tuyệt chủng"**.
   - Sinh vật thần thoại (VD: *con rồng*, *phượng hoàng*, *kỳ lân*) → hiển thị với nhãn rõ ràng **"Sinh vật thần thoại · Văn hóa dân gian"** kèm ảnh/minh họa văn hóa lịch sử để không nhầm với sinh học thực tế.
   - Tên chung chung/mơ hồ (VD: *"cá"*, *"chim"*, *"chó"*) → hiển thị thẻ đại diện kèm danh sách chip gợi ý các loài cụ thể để bấm chuyển nhanh.
   - Không phải sinh vật (VD: *"cái bàn"*, *"xe máy"*) → phản hồi lịch sự bằng tiếng Việt giải thích phạm vi ứng dụng và gợi ý các loài vật nổi bật.
6. **Kho dữ liệu lai (Hybrid Data Pipeline):**
   - Bộ dữ liệu tuyển chọn sẵn (Seed DB) tối thiểu **80–120 loài** phổ biến và đặc hữu Việt Nam.
   - Tự động mở rộng cho mọi loài vật khác qua Gemini LLM + API ảnh/âm thanh mở + lưu cache vào PostgreSQL và Redis.
7. **Tính năng phụ trợ không cần đăng nhập (Zero-friction):**
   - **Lịch sử tra cứu** & **Đã lưu (Yêu thích)** lưu cục bộ qua `localStorage` (dạng ngăn kéo trượt giống Google Dịch).
   - Nút **"Khám phá ngẫu nhiên"** và dải gợi ý nhanh **"Động vật Việt Nam"** (VD: Sao la, Voọc chà vá chân nâu, Trâu nước, Chó Phú Quốc, Sếu đầu đỏ...).
   - **Chia sẻ kết quả:** Sao chép đường dẫn cố định (`/animal/[slug]`), sao chép tóm tắt văn bản hoặc xuất thẻ ảnh chia sẻ gọn đẹp.
8. **Chủ đề Đương đại Việt Nam:** Chế độ Sáng (**Giấy Dó**) và chế độ Tối (**Sơn Mài Đêm**).

### 4.2. Ngoài phạm vi v1.0 (Out-of-Scope — Dành cho Phase 6 / v2.0)
- Đăng nhập tài khoản người dùng (Google OAuth / Email) và đồng bộ Lịch sử/Yêu thích trên đám mây.
- Trang quản trị (Admin CMS) để biên tập thủ công dữ liệu loài vật và duyệt báo lỗi ảnh.
- Mirror lưu trữ toàn bộ ảnh sang Object Storage riêng (Cloudflare R2 / S3).
- Nhận diện loài vật từ ảnh tải lên (Image-to-Animal) hoặc chế độ đố vui/flashcard học tập.
- Ứng dụng di động native (iOS/Android) ngoài Progressive Web App (PWA).

---

## 5. Yêu cầu chức năng chi tiết (Functional Requirements)

### FR-01: Nhập liệu văn bản & Autocomplete
- **FR-01.1:** Người dùng có thể nhập tối đa 100 ký tự vào ô tìm kiếm bên trái; có nút xóa nhanh (`×`) và đếm ký tự nhẹ khi vượt 60 ký tự.
- **FR-01.2:** Hỗ trợ bộ chọn ngôn ngữ đầu vào gồm 3 tab nhỏ (kiểu Google Dịch): `Phát hiện ngôn ngữ` (mặc định), `Tiếng Việt`, `Tiếng Anh`.
- **FR-01.3:** Khi người dùng gõ từ 2 ký tự trở lên, hệ thống gọi API autocomplete (tìm theo DB local có `unaccent` và `pg_trgm`) trong vòng 150ms, hiển thị tối đa 6–8 gợi ý (gồm tên chuẩn, tên vùng miền khớp và ảnh thu nhỏ nếu có).
- **FR-01.4:** Khi người dùng dừng gõ 500ms (debounce) với chuỗi hợp lệ (≥ 2 ký tự và khác truy vấn vừa tra), hệ thống tự động gọi tra cứu; đồng thời luôn cho phép nhấn `Enter` hoặc nút **"Tìm loài vật"** để tra ngay.
- **FR-01.5:** Không gọi LLM nếu người dùng chỉ mới gõ dở dang hoặc chuỗi không phải từ có nghĩa rõ ràng; luôn kiểm tra Cache Redis → PostgreSQL (exact/alias/fuzzy) trước khi gọi LLM.

### FR-02: Nhập liệu bằng giọng nói (Hybrid Speech-to-Text)
- **FR-02.1:** Nút Micro nổi bật ở góc dưới khung nhập liệu (cùng vị trí quen thuộc như Google Dịch).
- **FR-02.2:** Trên trình duyệt hỗ trợ `SpeechRecognition` / `webkitSpeechRecognition` (Chrome, Edge, Android Chrome):
  - Hiển thị trạng thái đang nghe với hiệu ứng sóng âm đỏ son mượt mà.
  - Đổ chữ tạm thời (*interim transcript*) trực tiếp vào ô nhập theo thời gian thực.
  - Tự động kích hoạt tra cứu ngay khi nhận kết quả cuối (*final transcript*).
- **FR-02.3:** Tự động chuyển sang **Chế độ dự phòng (Backend STT Fallback)** khi:
  - Trình duyệt không hỗ trợ Web Speech API (Firefox, một số phiên bản Safari/iOS).
  - Web Speech API trả về lỗi mạng/không nhận diện được hoặc người dùng bật tùy chọn *"Nhận diện giọng vùng miền nâng cao"*.
  - Luồng fallback: Frontend ghi âm bằng `MediaRecorder` (tối đa 10 giây, tự ngắt khi im lặng hoặc khi người dùng bấm dừng) → gửi audio blob lên `POST /api/v1/stt/transcribe` → FastAPI dùng Gemini Audio trích xuất văn bản → điền vào ô nhập và tự động tra cứu.
- **FR-02.4:** Xử lý rõ ràng trường hợp bị từ chối quyền Micro (hiển thị hướng dẫn ngắn bằng tiếng Việt cách cấp quyền).

### FR-03: Bộ máy tra cứu & Chuẩn hóa loài vật (Hybrid Lookup Engine)
- **FR-03.1:** Chuẩn hóa chuỗi đầu vào: cắt khoảng trắng thừa, bỏ tiền tố thừa không phân biệt nghĩa khi cần (*"con mèo"* → *"mèo"*, *"loài sao la"* → *"sao la"*), xử lý không dấu (`ca loc` → `cá lóc`) và lỗi chính tả nhẹ (`khung long bao chua`, `elephnt`).
- **FR-03.2:** Ánh xạ phương ngữ Việt Nam: tra *"con heo"*, *"con lợn"*, *"pig"* đều quy về cùng thực thể chuẩn (`lợn`), hiển thị rõ nhãn phương ngữ: *Miền Bắc: Lợn · Miền Nam: Heo*.
- **FR-03.3:** Phân loại kết quả thành 5 trạng thái tường minh:
  1. `extant_animal` — Động vật hiện tồn.
  2. `extinct_animal` — Động vật đã tuyệt chủng.
  3. `mythical_creature` — Sinh vật thần thoại / văn hóa dân gian.
  4. `generic_group` — Nhóm loài chung chung (trả kèm 4–6 loài cụ thể để chọn nhanh).
  5. `non_animal` — Không phải loài vật (trả thông báo thân thiện + gợi ý loài vật).
- **FR-03.4:** Pipeline tìm ảnh thật theo thứ tự ưu tiên:
  1. Wikimedia Commons / Wikipedia PageImages (chính xác cao theo tên khoa học *scientific name*).
  2. iNaturalist Taxa Photos (ảnh thực địa động vật hoang dã cực chuẩn theo phân loại sinh học).
  3. Unsplash / Pexels (bổ sung ảnh đẹp độ phân giải cao cho các loài phổ biến).
- **FR-03.5:** Mỗi hình ảnh bắt buộc đi kèm metadata bản quyền (`author`, `license`, `source_name`, `source_page_url`) để hiển thị ghi nguồn lịch sự và tuân thủ giấy phép CC/mở.
- **FR-03.6:** Kết quả tra cứu mới từ LLM + Media API được lưu vào PostgreSQL và cache trong Redis để mọi lượt tra sau từ bất kỳ người dùng nào đạt tốc độ tức thì.

### FR-04: Hiển thị kết quả & Gallery hình ảnh
- **FR-04.1:** Ảnh chính hiển thị với tỉ lệ khung hình ổn định (`16:10` hoặc `4:3`), `object-cover` kết hợp chế độ bấm phóng to (Lightbox) xem nguyên tỉ lệ `object-contain` tránh cắt mất đầu/đuôi con vật.
- **FR-04.2:** Dải 2–4 ảnh phụ (thumbnails) bên dưới/cạnh ảnh chính cho phép chuyển ảnh nhanh chỉ bằng 1 chạm hoặc phím mũi tên.
- **FR-04.3:** Nếu ảnh chính lỗi tải (dead link hoặc timeout), tự động fallback sang ảnh phụ kế tiếp hoặc ảnh placeholder phong cách Giấy Dó kèm cơ chế đánh dấu ảnh hỏng ở backend.
- **FR-04.4:** Hiển thị cấu trúc thông tin theo thứ bậc:
  - Tên chuẩn Tiếng Việt (nổi bật) + Nhãn trạng thái đặc biệt nếu có (*Đặc hữu Việt Nam*, *Sách Đỏ*, *Đã tuyệt chủng*, *Sinh vật thần thoại*).
  - Tên vùng miền (Bắc / Trung / Nam) + Tên Tiếng Anh + *Tên khoa học (in nghiêng)*.
  - Mô tả ngắn 2–3 câu (tối đa ~65 từ) bằng Tiếng Việt trong sáng, gần gũi.
  - Bộ 4 badge tóm tắt: **Nhóm loài**, **Môi trường sống**, **Thức ăn**, **Bảo tồn**.
  - Khung điểm nhấn **"Có thể bạn chưa biết"** (1 câu ngắn).
  - Nếu là `generic_group`: hiển thị hàng chip **"Khám phá loài cụ thể"** (VD với *"Cá"*: Cá chép, Cá lóc, Cá heo, Cá mập trắng, Cá hề).

### FR-05: Âm thanh đầu ra (TTS & Tiếng kêu loài vật)
- **FR-05.1:** Nút loa cạnh tên Tiếng Việt và cạnh tên Tiếng Anh để phát âm riêng từng ngôn ngữ bằng Web Speech Synthesis (`vi-VN`, `en-US`).
- **FR-05.2:** Nút **"Nghe mô tả"** để đọc toàn bộ đoạn mô tả ngắn bằng giọng Tiếng Việt; hỗ trợ bấm lần nữa để dừng.
- **FR-05.3:** Nếu loài vật có tệp âm thanh tiếng kêu hợp lệ từ Wikimedia Commons / Xeno-canto, hiển thị nút **"Nghe tiếng kêu"** với thanh sóng âm mini và nút phát/tạm dừng. Nếu không có nguồn âm thanh đáng tin cậy, ẩn nút này (không hiển thị nút bị vô hiệu hóa gây cụt hứng).

### FR-06: Lịch sử, Yêu thích, Khám phá & Chia sẻ
- **FR-06.1 (Lịch sử):** Tự động lưu tối đa 50 lượt tra cứu hợp lệ gần nhất vào `localStorage` (gồm tên loài, slug, ảnh thumbnail, thời gian). Cho phép xem trong ngăn kéo trượt (Drawer), bấm tra lại nhanh, xóa từng mục hoặc xóa tất cả.
- **FR-06.2 (Yêu thích):** Nút ngôi sao (★) trên thẻ kết quả cho phép lưu/bỏ lưu loài vật yêu thích vào `localStorage` (tối đa 200 loài), có tab riêng trong Drawer giống Google Dịch.
- **FR-06.3 (Khám phá):**
  - Ở trạng thái trống (chưa nhập gì), hiển thị dải gợi ý **"Động vật Việt Nam"** (6–8 loài tiêu biểu) và nút **"Ngẫu nhiên một loài"** (Random).
  - Nút **"Khám phá ngẫu nhiên"** luôn có mặt trên thanh công cụ để người dùng (đặc biệt trẻ nhỏ) bấm xem liên tục.
- **FR-06.4 (Chia sẻ):**
  - Mỗi loài vật có URL thân thiện `/animal/[slug]` (VD: `/animal/sao-la`) có sẵn Open Graph metadata (tiêu đề, mô tả, ảnh) khi dán lên Facebook/Zalo.
  - Nút **Sao chép liên kết**, **Sao chép mô tả** và **Tải thẻ ảnh chia sẻ** (tạo ảnh PNG gọn đẹp kiểu bưu thiếp `hn` ngay trên client hoặc endpoint OG image).

---

## 6. Yêu cầu phi chức năng (Non-Functional Requirements)

| Hạng mục | Chỉ tiêu mục tiêu |
|---|---|
| **Hiệu năng (Latency)** | Autocomplete: `< 150ms` (p95). Tra cứu trúng Cache/DB: `< 300ms` (p95). Tra cứu mới (Cold lookup qua LLM + Media API): `< 3.5s` (p95) với skeleton loading mượt mà. |
| **Độ chính xác & An toàn nội dung** | 100% hình ảnh qua bộ lọc an toàn (SafeSearch/nguồn học thuật), không chứa ảnh bạo lực/máu me/món ăn chế biến từ động vật; prompt LLM đặt guardrail chống nội dung độc hại, phù hợp cho trẻ em. |
| **Bản quyền & Ghi nguồn** | Mọi hình ảnh/âm thanh từ bên thứ 3 đều lưu và hiển thị rõ nguồn & giấy phép (CC-BY, CC-BY-SA, Public Domain, Unsplash License). |
| **Khả năng tiếp cận (Accessibility)** | Đạt chuẩn WCAG 2.1 AA về tương phản màu cho cả 2 theme (*Giấy Dó* & *Sơn Mài Đêm*); điều hướng hoàn toàn bằng bàn phím (`Tab`, `Enter`, `Esc`, phím mũi tên); đầy đủ `aria-label` tiếng Việt và `alt` mô tả ảnh. |
| **Giới hạn & Bảo vệ chi phí (Rate Limiting)** | Rate limit theo IP qua Redis (VD: 60 req/phút cho suggest, 20 req/phút cho lookup, 10 req/phút cho backend STT) để tránh lạm dụng quota Gemini API. |
| **Độ tin cậy (Reliability)** | Graceful degradation: nếu một nguồn ảnh bị lỗi/timeout, tự động chuyển nguồn ảnh kế tiếp; nếu LLM tạm gián đoạn, vẫn phục vụ đầy đủ toàn bộ loài vật đã có trong DB/Cache. |
| **SEO & Khả năng chia sẻ** | Trang `/animal/[slug]` render SSR/ISR metadata đầy đủ (`title`, `description`, `og:image`, JSON-LD) để hiển thị đẹp trên Zalo, Facebook và Google Search. |

---

## 7. Chỉ số thành công (Success Metrics / KPIs)

1. **Tỷ lệ tìm thấy kết quả hợp lệ (Lookup Success Rate):** `≥ 95%` cho các truy vấn động vật bằng Tiếng Việt (gồm phương ngữ) và Tiếng Anh.
2. **Tỷ lệ trúng Cache/DB (Cache Hit Ratio):** Đạt `≥ 70%` sau 2 tuần sử dụng thực tế nhờ kho seed data và cơ chế lưu DB tự động.
3. **Tỷ lệ nhận diện giọng nói chính xác (Voice Recognition Accuracy):** `≥ 90%` cho tên loài vật phổ biến đọc bằng giọng Bắc, Trung, Nam.
4. **Thời gian phản hồi trung bình (Median Time-to-Image):** `< 600ms` (tính trung bình giữa hit cache và cold lookup).
5. **Mức độ tương tác khám phá:** Trung bình mỗi phiên truy cập người dùng xem `≥ 3` loài vật (thông qua tìm kiếm, chip gợi ý hoặc nút ngẫu nhiên).

---

## 8. Giả định, Phụ thuộc & Rủi ro (Assumptions, Dependencies & Risks)

| Rủi ro / Phụ thuộc | Mức độ | Phương án giảm thiểu |
|---|---|---|
| **Hạn mức / Chi phí API Google Gemini** | Cao | Cache 2 tầng (Redis + PostgreSQL vĩnh viễn cho loài đã chuẩn hóa); autocomplete chạy 100% trên PostgreSQL không gọi LLM; rate-limiting theo IP; thiết kế `AIProvider` adapter dễ chuyển sang OpenAI/Groq. |
| **Ảnh nguồn mở trả về ảnh sai (VD: tên trùng với đồ vật/địa danh)** | Cao | Luôn dùng **tên khoa học (scientific name)** từ LLM để query Wikimedia & iNaturalist trước, sau đó mới fallback bằng tên Tiếng Anh kèm từ khóa `"animal"` / `"wildlife"`; lọc bỏ ảnh SVG/icon/bản đồ phân bố khi chọn ảnh chính. |
| **Khác biệt phương ngữ Việt Nam gây nhầm lẫn** | Trung bình | Xây dựng bảng `animal_aliases` gắn nhãn vùng miền rõ ràng trong seed DB + hướng dẫn chi tiết trong system prompt của Gemini về từ điển động vật Bắc–Trung–Nam. |
| **Trình duyệt chặn Web Speech API hoặc Micro** | Trung bình | Áp dụng chiến lược Hybrid STT (tự động fallback sang ghi âm gửi FastAPI) + UI thông báo quyền micro trực quan. |
| **Giọng đọc TTS Tiếng Việt khác nhau giữa các hệ điều hành** | Thấp | Ưu tiên chọn giọng `vi-VN` chất lượng tốt có sẵn trên thiết bị; ẩn hoặc báo nhẹ nếu trình duyệt hoàn toàn không có gói giọng nói phù hợp. |

---

## 9. Tài liệu liên quan

- Kiến trúc hệ thống, DB Schema & API Contract: [`architecture.md`](./architecture.md)
- Hệ thống thiết kế *Đương đại Việt Nam* & Đặc tả UI/UX: [`design.md`](./design.md)
- Kế hoạch triển khai 6 Phase & Danh sách Task chi tiết: [`plan.md`](./plan.md)
