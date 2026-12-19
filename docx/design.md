# Hệ thống Thiết kế UI/UX — Ứng dụng `hn`

> **Tài liệu liên quan:** [`prd.md`](./prd.md) · [`architecture.md`](./architecture.md) · [`plan.md`](./plan.md)
> **Phong cách chủ đạo:** *Đương đại Việt Nam (Modern Heritage Minimalism)* — Tiện dụng, tức thì như Google Dịch, mang bản sắc màu sắc & chất liệu thủ công Việt Nam tinh tế.
> **Công nghệ giao diện:** Tailwind CSS · CSS Custom Properties (`next-themes`) · `Be Vietnam Pro` & `Lora`

---

## 1. Triết lý Thiết kế & Bản sắc Thương hiệu

### 1.1. Ba nguyên tắc cốt lõi
1. **Quen thuộc tức thì (Zero Learning Curve):** Giữ nguyên mô hình không gian 2 khung trực diện của Google Dịch (*bên trái nhập — bên phải ra kết quả*). Bất kỳ ai — từ em bé 6 tuổi đến ông bà lớn tuổi — mở lên đều hiểu ngay chỗ gõ chữ, chỗ bấm micro và chỗ xem ảnh.
2. **Chất Việt tinh giản, không rườm rà (Subtle Heritage):** Bản sắc Việt Nam thể hiện qua **chất liệu màu sắc** (Giấy Dó, Đỏ Son, Xanh Lá Tre, Sơn Mài Đêm, Vàng Đồng), **kiểu chữ chuẩn dấu Tiếng Việt** và **họa tiết nét mảnh dưới 5% diện tích** ở trạng thái trống — tuyệt đối không trang trí lòe loẹt làm lu mờ hình ảnh loài vật.
3. **Hình ảnh là nhân vật chính (Photo-First Clarity):** Ảnh thật của loài vật luôn chiếm vị trí trang trọng nhất trong khung kết quả, không bị che chữ, có nguồn gốc rõ ràng và dễ dàng phóng to nguyên tỉ lệ.

### 1.2. Nhận diện thương hiệu `hn`
- **Tên thương hiệu:** `hn` (viết thường toàn bộ tạo cảm giác tối giản, thân thiện và hiện đại).
- **Khẩu hiệu (Tagline):** *Gọi tên, thấy muôn loài*
- **Biểu trưng (Logo Mark):**
  - Hình vuông bo góc mềm (`rounded-xl`, `32×32px` hoặc `36×36px`) mang cảm hứng **dấu triện đỏ son Việt Nam** (`#C83E2B`), viền trong mảnh màu giấy dó.
  - Bên trong là chữ **`hn`** cách điệu gọn gàng kết hợp 3 vạch sóng âm thanh siêu mảnh ở góc trên phải (gợi nhắc tính năng nhận diện giọng nói).
  - Trên Header Desktop: `[Triện hn]` + chữ **`hn`** đậm + dải phân cách mảnh + dòng phụ nhỏ *"Dịch tên ra muôn loài"*.

---

## 2. Hệ thống Màu sắc & Theme Tokens

`hn` hỗ trợ 2 chế độ hiển thị lấy cảm hứng từ hai chất liệu nghệ thuật truyền thống nổi tiếng của Việt Nam:
- **Chế độ Sáng — *Giấy Dó* (`light`, mặc định):** Nền giấy thủ công ấm áp, dịu mắt hơn nền trắng chói thông thường, làm nổi bật ảnh thiên nhiên.
- **Chế độ Tối — *Sơn Mài Đêm* (`dark`):** Nền sơn mài then sâu ấm (không phải đen lạnh tuyệt đối), kết hợp điểm nhấn đỏ son và ánh nhũ vàng đồng sang trọng.

### 2.1. Bảng mã màu chuẩn (CSS Variables)

| Token CSS | Giấy Dó (`light`) | Sơn Mài Đêm (`dark`) | Vai trò & Ứng dụng |
|---|---|---|---|
| `--bg-canvas` | `#FAF6EE` | `#141210` | Nền trang tổng thể |
| `--bg-surface` | `#FFFFFF` | `#1D1A17` | Nền 2 khung chính (Input & Output cards), Drawer, Modal |
| `--bg-subtle` | `#F2EBE0` | `#28231E` | Nền vùng phụ (box Fun Fact, chip mặc định, skeleton base) |
| `--bg-hover` | `#EAE0D0` | `#332C26` | Trạng thái hover cho nút phụ & item danh sách |
| `--border-default` | `#E4DAC9` | `#342E27` | Đường viền khung chính, đường kẻ phân cách |
| `--border-strong` | `#CFC1AA` | `#4A4137` | Viền khi hover hoặc tập trung nhẹ |
| `--text-primary` | `#1E1B18` | `#F4EFE6` | Tiêu đề, tên loài, văn bản nhập chính (tương phản > 13:1) |
| `--text-secondary` | `#5E564C` | `#B5AA99` | Tên tiếng Anh, mô tả phụ, nhãn vùng miền (tương phản > 5.5:1) |
| `--text-muted` | `#8A8072` | `#847A6C` | Ghi nguồn ảnh, đếm ký tự, placeholder (tương phản ≥ 4.5:1 với chữ nhỏ cần tăng lên `#6E655A` / `#9A8F80`) |
| `--accent-primary` | `#C83E2B` | `#E25845` | **Đỏ Son** — Nút Micro đang nghe, CTA chính, tab đang chọn, dấu triện `hn` |
| `--accent-primary-hover` | `#A93120` | `#EC6D5B` | Trạng thái hover của nút Đỏ Son |
| `--accent-primary-soft` | `#FCECE9` | `#3A1E1A` | Nền mềm cho trạng thái active nhẹ / pulse micro |
| `--accent-secondary` | `#1F6E5C` | `#38A38A` | **Xanh Lá Tre / Ngọc Bích** — Badge sinh thái, nút âm thanh tiếng kêu, trạng thái sẵn sàng |
| `--accent-secondary-soft` | `#E6F3EF` | `#16312B` | Nền mềm cho badge môi trường sống & loài đặc hữu VN |
| `--accent-gold` | `#B88224` | `#E0B052` | **Vàng Đồng** — Ngôi sao Yêu thích (★), box *"Có thể bạn chưa biết"*, nhãn tuyệt chủng |
| `--accent-gold-soft` | `#FBF3E1` | `#332917` | Nền mềm cho hộp *"Có thể bạn chưa biết"* |

### 2.2. Màu ngữ nghĩa cho Nhãn Phân loại (Entity & Conservation Badges)

| Loại nhãn | Màu Light (Nền / Chữ) | Màu Dark (Nền / Chữ) | Nội dung hiển thị |
|---|---|---|---|
| **Đặc hữu / Quý hiếm VN** | `#E6F3EF` / `#17594A` | `#16312B` / `#6AD0B8` | `Đặc hữu Việt Nam` |
| **Sách Đỏ (VU / EN / CR)** | `#FDECEB` / `#A8281D` | `#3D1A18` / `#F58B82` | `Nguy cấp (EN)` / `Cực kỳ nguy cấp (CR)` |
| **Đã tuyệt chủng** | `#F4ECDD` / `#7C5318` | `#332818` / `#E4BC74` | `Đã tuyệt chủng` |
| **Sinh vật thần thoại** | `#F3ECF8` / `#663487` | `#2D1E38` / `#D2A8F0` | `Sinh vật thần thoại · Văn hóa dân gian` |
| **Tên vùng miền** | `#F2EBE0` / `#4A4238` | `#2B251F` / `#D4C9B8` | `Bắc: Lợn` · `Nam: Heo` |

---

## 3. Typography (Hệ chữ tối ưu Tiếng Việt)

Tiếng Việt có hệ thống dấu chồng (VD: `ế`, `ử`, `ộ`, `ẫ`) rất dễ bị lệch hoặc dính trên các font Latin phổ thông. `hn` sử dụng bộ font thiết kế chuẩn dấu Tiếng Việt qua `next/font/google`:

- **Font chính (`--font-sans`):** **`Be Vietnam Pro`** (400, 500, 600, 700) — Rõ ràng, hiện đại, dấu Tiếng Việt cân đối tuyệt đối ở mọi cỡ chữ.
- **Font nhấn biên tập (`--font-serif`):** **`Lora`** (500, 600, 700, Italic) — Dùng cho tên chuẩn loài vật ở khung kết quả, tên khoa học in nghiêng (*Pseudoryx nghetinhensis*) và điểm nhấn văn hóa.
- **Font kỹ thuật (`--font-mono`):** **`JetBrains Mono`** (400, 500) — Dùng cho mã bảo tồn IUCN, đếm ký tự và thời lượng ghi âm.

### Thang cỡ chữ (Type Scale)

| Vai trò | Font | Desktop | Mobile | Line-height | Weight |
|---|---|---|---|---|---|
| **Tên loài (Result H1)** | `Lora` | `30px` (`1.875rem`) | `24px` (`1.5rem`) | `1.25` | `700` |
| **Văn bản trong ô nhập** | `Be Vietnam Pro` | `24px` (`1.5rem`) | `20px` (`1.25rem`) | `1.4` | `500` |
| **Tên khoa học (Italic)** | `Lora Italic` | `15px` (`0.9375rem`) | `14px` (`0.875rem`) | `1.4` | `500` |
| **Mô tả ngắn loài vật** | `Be Vietnam Pro` | `16px` (`1rem`) | `15px` (`0.9375rem`) | `1.65` | `400` |
| **Nội dung Fun Fact** | `Be Vietnam Pro` | `14px` (`0.875rem`) | `14px` (`0.875rem`) | `1.6` | `400` |
| **Badge / Chip / Tab** | `Be Vietnam Pro` | `13px` (`0.8125rem`) | `12px` (`0.75rem`) | `1.3` | `500–600` |
| **Ghi nguồn ảnh (Attribution)** | `Be Vietnam Pro` | `12px` (`0.75rem`) | `11px` (`0.6875rem`) | `1.4` | `400` |

---

## 4. Họa tiết & Chi tiết Bản sắc Việt Nam

1. **Vân Giấy Dó siêu mịn:** Nền `--bg-canvas` ở chế độ Sáng phủ một lớp SVG grain tinh tế (`opacity: 0.025`, `pointer-events: none`), tạo chiều sâu ấm áp mà không ảnh hưởng hiệu năng render.
2. **Đường nét Trống Đồng / Vân Mây ở Empty State:** Khi chưa tra cứu, khung kết quả hiển thị một minh họa nét đơn mảnh (stroke `1.25px`, màu `--border-strong`, `opacity: 0.45`) kết hợp vòng tròn đồng tâm cách điệu và hình bóng chim hạc/sao la tối giản.
3. **Sóng âm Đỏ Son khi nghe giọng nói:** Nút Micro khi hoạt động tỏa ra 2 vòng sóng đồng tâm mềm mượt màu Đỏ Son (`--accent-primary-soft`) kèm 4 thanh equalizer nhảy theo biên độ micro (hoặc animation đều nhẹ khi trình duyệt không cấp `AudioContext`).
4. **Dấu triện trên Bưu thiếp Chia sẻ:** Khi xuất ảnh chia sẻ loài vật, góc dưới phải đóng dấu triện vuông nhỏ `hn` như một bức tranh bưu thiếp thiên nhiên Việt Nam.

---

## 5. Bố cục & Wireframe Responsive

### 5.1. Bố cục Desktop (`≥ 1024px`) — Không gian 2 Khung tỷ lệ `42 : 58`

Khác với Google Dịch chia đều 50:50 cho văn bản, `hn` dùng tỷ lệ **42% (Trái - Nhập) : 58% (Phải - Ảnh & Mô tả)** trong khung `max-w-6xl` (`1152px`) để hình ảnh động vật có không gian hiển thị sắc nét và rộng rãi.

```text
+---------------------------------------------------------------------------------------------------+
| [Triện hn]  hn · Dịch tên ra muôn loài         [🎲 Ngẫu nhiên]  [🕘 Lịch sử]  [★ Đã lưu]  [◐ Theme] |
+---------------------------------------------------------------------------------------------------+
|                                                                                                   |
|  +-------------------------------------------+   +---------------------------------------------+  |
|  | [Phát hiện ngôn ngữ] [Tiếng Việt] [Anh]   | ⇄ | Hình ảnh & Mô tả (Tiếng Việt)    [★] [🔗]   |  |
|  +-------------------------------------------+   +---------------------------------------------+  |
|  |                                           |   | +-----------------------------------------+ |  |
|  |  Nhập tên loài vật...                 [×] |   | |                                         | |  |
|  |  con sao la                               |   | |         ẢNH CHÍNH (Tỷ lệ 16:10)         | |  |
|  |                                           |   | |         (Bấm để phóng to Lightbox)      | |  |
|  |  +-------------------------------------+  |   | |                                         | |  |
|  |  | [ảnh] Sao la · Pseudoryx...         |  |   | +-----------------------------------------+ |  |
|  |  | [ảnh] Sáo sậu · Sturnus...          |  |   |  [thumb1*] [thumb2] [thumb3] [thumb4]       |  |
|  |  +-------------------------------------+  |   |  Nguồn: Wikimedia Commons · CC BY-SA 4.0    |  |
|  |                                           |   |                                             |  |
|  |  [🎤 Nói tên loài vật]      10/100 [Tìm]  |   |  Sao la  [Đặc hữu Việt Nam] [Cực kỳ nguy cấp]|  |
|  +-------------------------------------------+   |  Saola · Pseudoryx nghetinhensis            |  |
|                                                  |  [🔊 VN]  [🔊 EN]  [🔊 Đọc mô tả]            |  |
|  Động vật Việt Nam nổi bật:                      |                                             |  |
|  [Sao la] [Voọc chà vá] [Cá lóc] [Trâu nước]     |  Sao la là loài thú móng guốc cực kỳ quý    |  |
|  [Rùa Hoàn Kiếm] [Chó Phú Quốc] [Sếu đầu đỏ]     |  hiếm, chỉ sinh sống tại dãy Trường Sơn...  |  |
|                                                  |                                             |  |
|                                                  |  [🐾 Động vật có vú] [🌿 Rừng Trường Sơn]   |  |
|                                                  |  [🍃 Ăn cỏ lá]       [🛡 Sách Đỏ CR]        |  |
|                                                  |                                             |  |
|                                                  |  +---------------------------------------+  |  |
|                                                  |  | 💡 Có thể bạn chưa biết               |  |  |
|                                                  |  | Sao la được ví là "Kỳ lân châu Á"...  |  |  |
|                                                  |  +---------------------------------------+  |  |
|                                                  +---------------------------------------------+  |
+---------------------------------------------------------------------------------------------------+
```

### 5.2. Bố cục Mobile (`< 768px`) — Xếp chồng tối ưu thao tác 1 tay
- **Header gọn (`56px`):** `[Triện hn] hn` bên trái; nút `[🎲]`, `[🕘/★ Drawer]`, `[◐ Theme]` bên phải.
- **Khung Nhập liệu gọn:** Chiều cao linh hoạt (`min-h-[116px]`), thanh tab ngôn ngữ dạng pill nhỏ phía trên; nút **Micro Đỏ Son kích thước tối thiểu `44×44px`** đặt ở góc dưới trái/phải dễ chạm bằng ngón cái.
- **Khung Kết quả:** Toàn chiều rộng màn hình (padding ngang `16px`), ảnh chính `4:3` (hoặc `16:10`) sắc nét, dải thumbnail cuộn ngang mượt (`overflow-x-auto snap-x`), các nút âm thanh & badge tự xuống dòng hợp lý.
- **Drawer Lịch sử & Yêu thích:** Mở dạng **Bottom Sheet** (chiếm `80vh`, bo góc trên `24px`, vuốt xuống để đóng) thay vì panel trượt ngang.

---

## 6. Đặc tả Trạng thái Tương tác của từng Component

### 6.1. Input Panel & Autocomplete
- **Mặc định (Idle):** Placeholder xoay vòng nhẹ nhàng hoặc gợi ý rõ ràng: *"Nhập hoặc nói tên loài vật (VD: Sao la, Cá lóc, Con heo, Tiger)..."*.
- **Đang gõ (Typing + Autocomplete):**
  - Dropdown xuất hiện ngay bên dưới ô nhập (không đẩy dịch chuyển layout phía dưới).
  - Mỗi dòng gợi ý hiển thị: ảnh thu nhỏ `36×36px` (`rounded-lg`), tên chuẩn Tiếng Việt (in đậm phần khớp), nhãn phương ngữ nếu khớp qua tên vùng miền (VD: *Khớp: Cá quả · Miền Bắc*) và tên Tiếng Anh nhỏ bên phải.
  - Hỗ trợ phím `↓` / `↑` di chuyển, `Enter` chọn, `Esc` đóng dropdown.
- **Đang nghe giọng nói — Web Speech (Primary):**
  - Nút Micro chuyển nền **Đỏ Son** (`--accent-primary`), tỏa vòng sóng pulse.
  - Văn bản tạm thời (*interim*) hiển thị ngay trong ô nhập với màu `--text-secondary` in nghiêng nhẹ; thanh trạng thái nhỏ báo *"Đang nghe... hãy nói tên loài vật"*.
- **Đang ghi âm — Backend STT Fallback:**
  - Hiển thị nút dừng vuông màu Đỏ Son + bộ đếm thời gian (`00:03 / 00:10`) + nút *"Xong"*.
  - Sau khi dừng: hiện trạng thái *"Đang nhận diện giọng nói..."* với spinner nhỏ rồi tự đổ chữ vào ô nhập và kích hoạt tra cứu.
- **Từ chối quyền Micro:** Banner thông báo gọn màu Vàng Đồng ngay trong khung nhập: *"Trình duyệt đang chặn Micro. Bạn hãy bấm biểu tượng ổ khóa trên thanh địa chỉ để cho phép, hoặc nhập chữ trực tiếp nhé."*

### 6.2. Result Panel — 7 Trạng thái Đầy đủ

| Trạng thái | Hành vi hiển thị chi tiết |
|---|---|
| **1. Trống (Empty State)** | Minh họa nét mảnh phong cách Giấy Dó + tiêu đề *"Muôn loài hiện ra ngay trước mắt"* + 1 dòng hướng dẫn ngắn + nút **"Khám phá một loài ngẫu nhiên"** nổi bật. |
| **2. Đang tải (Loading Skeleton)** | Khung ảnh shimmer đúng tỷ lệ `16:10` (đảm bảo `CLS = 0`), dòng tiêu đề shimmer, 3 dòng mô tả shimmer và 4 pill badge shimmer. Nếu cold lookup > 1.2s, hiện thêm dòng chữ nhẹ *"Đang tìm ảnh thực tế và tóm tắt thông tin..."*. |
| **3. Động vật hiện tồn (`extant_animal`)** | Đầy đủ Gallery ảnh + attribution + Tên chuẩn + Tên vùng miền (nếu có) + Tên Anh/Khoa học + Cụm nút Âm thanh (VN/EN/Mô tả/Tiếng kêu) + Mô tả ngắn + 4 Badge thông tin + Box *"Có thể bạn chưa biết"*. |
| **4. Động vật tuyệt chủng (`extinct_animal`)** | Giống trạng thái 3, gắn thêm badge màu Vàng Đồng **`Đã tuyệt chủng`** ngay cạnh tên chính; badge bảo tồn hiển thị mốc thời đại/tuyệt chủng ngắn gọn. |
| **5. Sinh vật thần thoại (`mythical_creature`)** | Giống trạng thái 3, hiển thị thêm một thanh nhấn tinh tế màu tím son **`Sinh vật thần thoại · Văn hóa dân gian`** phía trên mô tả để trẻ em và học sinh phân biệt rõ với động vật thật ngoài tự nhiên. |
| **6. Nhóm loài chung (`generic_group`)** | Hiển thị ảnh & mô tả đại diện của nhóm (VD: *Cá*, *Chim*), bên dưới có khu vực nổi bật **"Bạn muốn xem loài cụ thể nào?"** chứa 4–6 chip tròn có thể bấm để chuyển ngay sang loài chi tiết. |
| **7. Không phải loài vật (`non_animal`) & Lỗi** | Không dùng nền đỏ gay gắt cho `non_animal`: dùng biểu tượng nhẹ nhàng (chiếc lá/kính lúp) kèm lời giải thích lịch sự từ API và 4–5 chip loài vật gợi ý để bấm thử ngay. Với lỗi mạng hoặc Rate Limit, hiển thị thông báo rõ ràng + nút **"Thử lại"**. |

### 6.3. Cụm Âm thanh (TTS & Tiếng kêu Loài vật)
- Đặt thành một dải gọn gàng ngay dưới phần tên loài:
  - `[🔊 Nghe tên (VI)]` — Phát âm tên Tiếng Việt; khi đang đọc chuyển viền & icon sang Đỏ Son có hiệu ứng sóng nhỏ.
  - `[🔊 English]` — Phát âm tên Tiếng Anh.
  - `[🔊 Đọc mô tả]` — Đọc toàn bộ mô tả ngắn; bấm lần nữa để dừng (`■ Dừng đọc`).
  - `[🐾 Tiếng kêu]` *(chỉ hiện khi `audio_clips.length > 0`)* — Nền mềm **Xanh Lá Tre** (`--accent-secondary-soft`), hiển thị tiến độ phát mini + tooltip ghi nguồn âm thanh.
- **Quy tắc độc quyền âm thanh:** Khi người dùng bật 1 âm thanh mới (VD: đang đọc mô tả mà bấm nghe tiếng kêu), tự động dừng âm thanh đang phát trước đó để không bao giờ bị chồng tiếng.

### 6.4. Lightbox Phóng to Ảnh & Modal Chia sẻ Bưu thiếp
- **Image Lightbox:** Nền tối mờ (`bg-black/85 backdrop-blur-sm`), ảnh hiển thị nguyên tỉ lệ `object-contain` tối đa `85vh`, nút `←` / `→` chuyển giữa ảnh chính và các ảnh phụ, caption tiếng Việt + đường link nguồn bản quyền đầy đủ ở cạnh dưới, bấm nền hoặc `Esc` để đóng.
- **Share Modal (Chia sẻ):**
  - Xem trước **Bưu thiếp `hn`** (rendered qua HTML5 Canvas hoặc `/api/og` theo phong cách Giấy Dó: ảnh loài vật + tên chuẩn + tên khoa học + 1 câu mô tả + dấu triện `hn`).
  - 3 hành động tức thì: **Sao chép liên kết (`/animal/[slug]`)**, **Sao chép mô tả văn bản**, **Tải ảnh bưu thiếp (PNG)** (kèm toast xác nhận màu Xanh Lá Tre).

### 6.5. Ngăn kéo Lịch sử & Đã lưu (Vault Drawer)
- 2 tab rõ ràng ở đỉnh ngăn kéo: **`Lịch sử (n)`** và **`Đã lưu (n)`**.
- Ô lọc nhanh theo tên ngay trong ngăn kéo khi danh sách có từ 6 mục trở lên.
- Mỗi dòng hiển thị: ảnh thumbnail `48×48px`, tên chuẩn Tiếng Việt, tên Tiếng Anh, thời gian tương đối (*vừa xong*, *5 phút trước*), nút bỏ lưu/xóa nhanh.
- Chân ngăn kéo tab Lịch sử có nút *"Xóa toàn bộ lịch sử"* kèm bước xác nhận inline (*"Bấm lần nữa để xác nhận"*) tránh xóa nhầm.

---

## 7. Chuyển động (Motion), Phím tắt & Accessibility

### 7.1. Quy tắc chuyển động (Micro-interactions)
- **Đường cong chuẩn:** `cubic-bezier(0.22, 1, 0.36, 1)` (nhanh lúc khởi đầu, hạ cánh êm).
- **Thời lượng:** Hover/Focus `150ms`; chuyển ảnh thumbnail & fade-in thẻ kết quả `220ms`; mở/đóng Drawer & Lightbox `260ms`.
- **Tôn trọng người dùng:** Luôn bọc animation với `@media (prefers-reduced-motion: reduce)` để tắt hiệu ứng sóng pulse và dịch chuyển đối với người nhạy cảm chuyển động.

### 7.2. Phím tắt hỗ trợ (Keyboard Shortcuts)
- `/` (khi không đang gõ trong input): Focus ngay vào ô nhập tên loài vật.
- `Enter`: Tra cứu ngay lập tức (hoặc chọn mục đang highlight trong autocomplete).
- `Esc`: Đóng Lightbox / Share Modal / Drawer / Dropdown autocomplete.
- `←` / `→` (khi Lightbox đang mở): Chuyển qua lại giữa các ảnh của loài.

### 7.3. Tiêu chuẩn Accessibility (WCAG 2.1 AA)
- Toàn bộ cặp màu chữ/nền ở cả 2 theme (*Giấy Dó* & *Sơn Mài Đêm*) đạt tối thiểu tỷ lệ tương phản `4.5:1` cho văn bản thường và `3:1` cho văn bản lớn / biểu tượng tương tác.
- Kích thước vùng chạm tối thiểu `44×44px` trên mobile cho nút Micro, Loa, Yêu thích, Chia sẻ và đóng Modal.
- Sử dụng `aria-live="polite"` cho vùng thông báo kết quả tra cứu và trạng thái nhận diện giọng nói để trình đọc màn hình hoạt động chuẩn xác.
- Mọi ảnh loài vật đều có thuộc tính `alt` Tiếng Việt đầy đủ (VD: `alt="Hình ảnh thực tế của Sao la (Pseudoryx nghetinhensis)"`).
- Focus ring rõ ràng bằng màu Đỏ Son (`focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--accent-primary)]`).
