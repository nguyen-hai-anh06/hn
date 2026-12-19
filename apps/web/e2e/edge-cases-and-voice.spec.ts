import { expect, test } from "@playwright/test";

function buildWavBase64(): string {
  const sampleRate = 16000;
  const numSamples = 8000;
  const dataSize = numSamples * 2;
  const buffer = new ArrayBuffer(44 + dataSize);
  const view = new DataView(buffer);
  const writeStr = (offset: number, s: string) => {
    for (let i = 0; i < s.length; i += 1) view.setUint8(offset + i, s.charCodeAt(i));
  };
  writeStr(0, "RIFF");
  view.setUint32(4, 36 + dataSize, true);
  writeStr(8, "WAVE");
  writeStr(12, "fmt ");
  view.setUint32(16, 16, true);
  view.setUint16(20, 1, true);
  view.setUint16(22, 1, true);
  view.setUint32(24, sampleRate, true);
  view.setUint32(28, sampleRate * 2, true);
  view.setUint16(32, 2, true);
  view.setUint16(34, 16, true);
  writeStr(36, "data");
  view.setUint32(40, dataSize, true);
  for (let i = 0; i < numSamples; i += 1) {
    view.setInt16(
      44 + i * 2,
      Math.round(Math.sin((2 * Math.PI * 440 * i) / sampleRate) * 4000),
      true
    );
  }
  return Buffer.from(buffer).toString("base64");
}

test.describe("Edge cases, Audio TTS & Hybrid Voice STT", () => {
  test("xử lý 7 trạng thái ResultPanel (extinct, mythical, generic_group, non_animal, loading + 429 retry)", async ({
    page,
  }) => {
    await page.goto("/", { waitUntil: "domcontentloaded" });
    await expect(page.locator('main[data-hydrated="true"]')).toBeVisible();
    await expect(page.locator("#hn-animal-input")).toBeVisible();
    const textarea = page.locator("#hn-animal-input");

    // 1. Tuyệt chủng
    await textarea.fill("khủng long bạo chúa");
    await textarea.press("Enter");
    await expect(page.getByRole("heading", { name: /Khủng long bạo chúa/i })).toBeVisible();
    await expect(page.getByText("Đã tuyệt chủng", { exact: true })).toBeVisible();

    // 2. Thần thoại
    await textarea.fill("con rồng");
    await textarea.press("Enter");
    await expect(page.getByRole("heading", { name: /Con rồng/i })).toBeVisible();
    await expect(page.getByText(/Sinh vật thần thoại · Văn hóa dân gian/i)).toBeVisible();

    // 3. Nhóm loài chung -> bấm chip loài cụ thể
    await textarea.fill("cá");
    await textarea.press("Enter");
    await expect(page.getByText("Bạn muốn xem loài cụ thể nào?")).toBeVisible();
    await page
      .locator("section[aria-label='Khung kết quả hình ảnh và mô tả']")
      .getByRole("button", { name: "Cá lóc" })
      .click();
    await expect(page.getByRole("heading", { name: "Cá lóc" })).toBeVisible();

    // 4. Không phải loài vật
    await textarea.fill("cái bàn");
    await textarea.press("Enter");
    await expect(page.getByRole("heading", { name: "Chưa phải tên một loài vật" })).toBeVisible();

    // 5. Loading Skeleton + lỗi 429 -> Thử lại thành công
    let failOnce = true;
    await page.route("**/api/v1/animals/lookup", async (route) => {
      if (failOnce) {
        failOnce = false;
        await new Promise((r) => setTimeout(r, 350));
        await route.fulfill({
          status: 429,
          contentType: "application/json",
          body: JSON.stringify({
            error: {
              code: "RATE_LIMIT_EXCEEDED",
              message_vi: "Bạn tra cứu quá nhanh, vui lòng thử lại.",
              details: { retry_after_seconds: 5 },
            },
          }),
        });
        return;
      }
      await route.continue();
    });

    await textarea.fill("voi ma mút");
    await textarea.press("Enter");
    await expect(page.locator(".hn-skeleton").first()).toBeVisible();
    await expect(page.getByText("Bạn tra cứu quá nhanh, vui lòng thử lại.")).toBeVisible();
    await page.getByRole("button", { name: "Thử lại" }).click();
    await expect(page.getByRole("heading", { name: /Voi ma mút/i })).toBeVisible();
  });

  test("phát âm thanh TTS/Tiếng kêu độc quyền và Voice fallback gửi /api/v1/stt/transcribe", async ({
    page,
  }) => {
    const wavB64 = buildWavBase64();

    await page.addInitScript((b64: string) => {
      const log: string[] = [];
      (window as unknown as { __audioLog: string[] }).__audioLog = log;

      class MockUtterance {
        text: string;
        lang = "";
        rate = 1;
        voice = null;
        onend = null;
        onerror = null;
        constructor(text: string) {
          this.text = text;
        }
      }
      (window as unknown as { SpeechSynthesisUtterance: unknown }).SpeechSynthesisUtterance =
        MockUtterance;
      Object.defineProperty(window, "speechSynthesis", {
        configurable: true,
        value: {
          speak: (u: { text: string; lang: string }) => log.push(`speak:${u.lang}:${u.text}`),
          cancel: () => log.push("tts:cancel"),
          getVoices: () => [{ lang: "vi-VN", name: "VN" }],
          addEventListener: () => {},
          removeEventListener: () => {},
        },
      });
      class MockAudio {
        url: string;
        duration = 3;
        currentTime = 0;
        ontimeupdate = null;
        onended = null;
        onerror = null;
        constructor(url: string) {
          this.url = url;
        }
        play() {
          log.push(`audio:play:${this.url}`);
          return Promise.resolve();
        }
        pause() {
          log.push("audio:pause");
        }
      }
      (window as unknown as { Audio: unknown }).Audio = MockAudio;

      delete (window as unknown as { SpeechRecognition?: unknown }).SpeechRecognition;
      delete (window as unknown as { webkitSpeechRecognition?: unknown }).webkitSpeechRecognition;

      (window as unknown as { __denyMic?: boolean }).__denyMic = false;
      Object.defineProperty(navigator, "mediaDevices", {
        configurable: true,
        value: {
          getUserMedia: async () => {
            if ((window as unknown as { __denyMic?: boolean }).__denyMic) {
              throw new DOMException("Permission denied", "NotAllowedError");
            }
            return { getTracks: () => [{ stop: () => {} }] };
          },
        },
      });
      class MockMediaRecorder {
        static isTypeSupported = () => true;
        state = "inactive";
        mimeType = "audio/wav";
        ondataavailable: ((e: { data: Blob }) => void) | null = null;
        onstop: (() => void) | null = null;
        start() {
          this.state = "recording";
        }
        stop() {
          this.state = "inactive";
          const raw = atob(b64);
          const bytes = new Uint8Array(raw.length);
          for (let i = 0; i < raw.length; i += 1) bytes[i] = raw.charCodeAt(i);
          this.ondataavailable?.({ data: new Blob([bytes], { type: "audio/wav" }) });
          void this.onstop?.();
        }
      }
      (window as unknown as { MediaRecorder: unknown }).MediaRecorder = MockMediaRecorder;
    }, wavB64);

    await page.goto("/", { waitUntil: "domcontentloaded" });
    await expect(page.locator('main[data-hydrated="true"]')).toBeVisible();
    await expect(page.locator("#hn-animal-input")).toBeVisible();

    // Kiểm tra độc quyền âm thanh với clip giả lập trên loài Sao la
    await page.route("**/api/v1/animals/lookup", async (route) => {
      const resp = await route.fetch();
      const json = (await resp.json()) as {
        animal?: { audio_clips?: Array<Record<string, unknown>> } | null;
      };
      if (json.animal) {
        json.animal.audio_clips = [
          {
            url: "https://upload.wikimedia.org/fake.ogg",
            caption_vi: "Tiếng kêu",
            author: "Tester",
            license: "CC BY 4.0",
            source_name: "wikimedia",
            source_page_url: null,
          },
        ];
      }
      await route.fulfill({ response: resp, json });
    });

    await page
      .locator('[aria-label="Gợi ý động vật Việt Nam nổi bật"]')
      .getByRole("button", { name: "Sao la" })
      .click();
    await expect(page.getByRole("heading", { name: "Sao la" })).toBeVisible();

    await page.getByRole("button", { name: /Đọc mô tả/i }).click();
    await page.getByRole("button", { name: /tiếng kêu/i }).click();
    await page.getByRole("button", { name: /Nghe tên .* Tiếng Việt/i }).click();

    const log = await page.evaluate(
      () => (window as unknown as { __audioLog: string[] }).__audioLog
    );
    const playIdx = log.findIndex((x) => x.startsWith("audio:play:"));
    const pauseIdx = log.findIndex((x, i) => i > playIdx && x === "audio:pause");
    expect(playIdx).toBeGreaterThan(0);
    expect(log.slice(0, playIdx)).toContain("tts:cancel");
    expect(pauseIdx).toBeGreaterThan(playIdx);

    // Kiểm tra fallback ghi âm gọi /api/v1/stt/transcribe và kích hoạt lookup Cá lóc
    await page.route("**/api/v1/stt/transcribe", async (route) => {
      await route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify({
          text: "cá lóc",
          detected_lang: "vi",
          confidence: 0.96,
          provider: "gemini",
        }),
      });
    });

    await page.getByRole("button", { name: "Nhập tên loài vật bằng giọng nói" }).click();
    await page.getByRole("button", { name: "Dừng ghi âm và nhận diện" }).click();
    await expect(page.getByRole("heading", { name: "Cá lóc" })).toBeVisible();

    // Từ chối quyền Micro -> hiện hướng dẫn tiếng Việt
    await page.evaluate(() => {
      (window as unknown as { __denyMic?: boolean }).__denyMic = true;
    });
    await page.getByRole("button", { name: "Nhập tên loài vật bằng giọng nói" }).click();
    await expect(
      page
        .locator('section[aria-label="Khung nhập tên loài vật"]')
        .getByText(/Trình duyệt đang chặn Micro/i)
    ).toBeVisible();
  });
});
