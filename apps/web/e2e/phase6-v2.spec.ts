import { expect, test } from "@playwright/test";

const MOCK_SAO_LA = {
  id: "sao-la-id",
  slug: "sao-la",
  canonical_name_vi: "Sao la",
  english_name: "Saola",
  scientific_name: "Pseudoryx nghetinhensis",
  entity_type: "extant_animal",
  regional_aliases: [{ text: "Kỳ lân châu Á", region: "standard" }],
  short_description_vi: "Loài thú móng guốc đặc hữu quý hiếm ở dãy Trường Sơn.",
  fun_fact_vi: "Được mệnh danh là Kỳ lân châu Á.",
  badges: {
    taxonomy_class_vi: "Thú (Mammalia)",
    habitat_vi: "Rừng rậm Trường Sơn",
    diet_vi: "Ăn lá và thảo mộc",
    conservation_status: "CR",
    conservation_label_vi: "Cực kỳ nguy cấp (CR)",
    is_vietnam_endemic: true,
  },
  images: [],
  audio_clips: [],
  disambiguation_chips: [],
};

test.describe("Phase 6 v2.0: PWA, Auth/Sync, Báo lỗi, Admin CMS & Offline", () => {
  test("kiểm tra manifest PWA + sw.js, luồng Auth -> Sync -> Report -> Admin -> Offline Yêu thích", async ({
    page,
    context,
    request,
  }) => {
    // 1. Kiểm tra Manifest & Service Worker routes của Next.js
    const manifestResp = await request.get("/manifest.webmanifest");
    expect(manifestResp.status()).toBe(200);
    const manifestJson = await manifestResp.json();
    expect(manifestJson.short_name).toBe("hn");
    expect(manifestJson.icons.some((i: { sizes: string }) => i.sizes === "192x192")).toBe(true);

    const swResp = await request.get("/sw.js");
    expect(swResp.status()).toBe(200);

    // 2. Mock API v1 endpoints để kiểm thử luồng Phase 6 độc lập
    let openReportStatus: "open" | "resolved" = "open";
    let editedDescription = MOCK_SAO_LA.short_description_vi;
    let vaultSyncedCount = 0;

    await page.route("**/api/v1/**", async (route) => {
      const req = route.request();
      const url = req.url();
      const method = req.method();

      if (url.includes("/api/v1/animals/featured")) {
        return route.fulfill({
          status: 200,
          contentType: "application/json",
          body: JSON.stringify({
            items: [
              {
                slug: "sao-la",
                canonical_name_vi: "Sao la",
                english_name: "Saola",
                is_vietnam_endemic: true,
                thumbnail_url: null,
              },
            ],
          }),
        });
      }

      if (url.includes("/api/v1/animals/lookup") && method === "POST") {
        return route.fulfill({
          status: 200,
          contentType: "application/json",
          body: JSON.stringify({
            result_type: "extant_animal",
            query: "sao la",
            detected_lang: "vi",
            cache_hit: true,
            animal: { ...MOCK_SAO_LA, short_description_vi: editedDescription },
          }),
        });
      }

      if (url.endsWith("/api/v1/animals/sao-la/report") && method === "POST") {
        return route.fulfill({
          status: 200,
          contentType: "application/json",
          body: JSON.stringify({
            id: "rep-e2e-1",
            slug: "sao-la",
            status: "open",
            message_vi: "Cảm ơn bạn đã báo lỗi!",
          }),
        });
      }

      if (url.endsWith("/api/v1/auth/magic-link") && method === "POST") {
        return route.fulfill({
          status: 200,
          contentType: "application/json",
          body: JSON.stringify({
            sent: true,
            message_vi: "Đã tạo liên kết đăng nhập.",
            expires_in_seconds: 900,
            dev_magic_token: "e2e-magic-token-123456",
            dev_login_url: "/auth/verify?token=e2e-magic-token-123456",
          }),
        });
      }

      if (url.endsWith("/api/v1/auth/verify") && method === "POST") {
        return route.fulfill({
          status: 200,
          contentType: "application/json",
          body: JSON.stringify({
            access_token: "e2e-admin-jwt",
            token_type: "bearer",
            expires_in_seconds: 3600,
            user: {
              id: "admin-e2e",
              email: "admin@hn.app",
              display_name: "Admin",
              avatar_url: null,
              role: "admin",
              auth_provider: "magic_link",
            },
          }),
        });
      }

      if (url.endsWith("/api/v1/auth/me")) {
        return route.fulfill({
          status: 200,
          contentType: "application/json",
          body: JSON.stringify({
            id: "admin-e2e",
            email: "admin@hn.app",
            display_name: "Admin",
            avatar_url: null,
            role: "admin",
            auth_provider: "magic_link",
          }),
        });
      }

      if (url.endsWith("/api/v1/vault/sync") && method === "POST") {
        vaultSyncedCount += 1;
        return route.fulfill({
          status: 200,
          contentType: "application/json",
          body: JSON.stringify({
            history: [
              {
                slug: "sao-la",
                canonical_name_vi: "Sao la",
                english_name: "Saola",
                scientific_name: "Pseudoryx nghetinhensis",
                thumbnail_url: null,
                entity_type: "extant_animal",
                saved_at: Date.now(),
              },
            ],
            favorites: [
              {
                slug: "sao-la",
                canonical_name_vi: "Sao la",
                english_name: "Saola",
                scientific_name: "Pseudoryx nghetinhensis",
                thumbnail_url: null,
                entity_type: "extant_animal",
                saved_at: Date.now(),
              },
            ],
          }),
        });
      }

      if (url.includes("/api/v1/vault/")) {
        return route.fulfill({
          status: 200,
          contentType: "application/json",
          body: JSON.stringify({ ok: true, message_vi: "OK", invalidated_keys: 0 }),
        });
      }

      if (url.includes("/api/v1/admin/reports") && method === "GET") {
        return route.fulfill({
          status: 200,
          contentType: "application/json",
          body: JSON.stringify({
            items:
              openReportStatus === "open"
                ? [
                    {
                      id: "rep-e2e-1",
                      animal_slug: "sao-la",
                      animal_name_vi: "Sao la",
                      reason: "wrong_image",
                      note: "Ảnh cần chỉnh",
                      status: "open",
                      reporter_email: null,
                      created_at: new Date().toISOString(),
                      resolved_at: null,
                    },
                  ]
                : [],
            total: openReportStatus === "open" ? 1 : 0,
          }),
        });
      }

      if (url.endsWith("/api/v1/admin/reports/rep-e2e-1") && method === "PATCH") {
        openReportStatus = "resolved";
        return route.fulfill({
          status: 200,
          contentType: "application/json",
          body: JSON.stringify({ ok: true, message_vi: "Đã xử lý báo lỗi.", invalidated_keys: 0 }),
        });
      }

      if (url.endsWith("/api/v1/admin/animals/sao-la") && method === "GET") {
        return route.fulfill({
          status: 200,
          contentType: "application/json",
          body: JSON.stringify({
            ...MOCK_SAO_LA,
            is_vietnam_endemic: true,
            is_curated: true,
            conservation_status: "CR",
            taxonomy_class_vi: "Thú (Mammalia)",
            habitat_vi: "Rừng rậm Trường Sơn",
            diet_vi: "Ăn lá",
            primary_image_url: null,
            media: [],
          }),
        });
      }

      if (url.endsWith("/api/v1/admin/animals/sao-la") && method === "PATCH") {
        const body = req.postDataJSON() as { short_description_vi?: string };
        editedDescription = body.short_description_vi || editedDescription;
        return route.fulfill({
          status: 200,
          contentType: "application/json",
          body: JSON.stringify({
            ...MOCK_SAO_LA,
            short_description_vi: editedDescription,
            is_vietnam_endemic: true,
            is_curated: true,
            conservation_status: "CR",
            taxonomy_class_vi: "Thú (Mammalia)",
            habitat_vi: "Rừng rậm Trường Sơn",
            diet_vi: "Ăn lá",
            primary_image_url: null,
            media: [],
          }),
        });
      }

      if (url.includes("/api/v1/admin/animals") && method === "GET") {
        return route.fulfill({
          status: 200,
          contentType: "application/json",
          body: JSON.stringify({ items: [], total: 0 }),
        });
      }

      return route.fulfill({ status: 200, contentType: "application/json", body: "{}" });
    });

    // 3. Tra cứu "sao la", lưu Yêu thích (vào Offline IndexedDB) & gửi Báo lỗi
    await page.goto("/", { waitUntil: "domcontentloaded" });
    await expect(page.locator('main[data-hydrated="true"]')).toBeVisible();

    const textarea = page.locator("#hn-animal-input");
    await textarea.fill("sao la");
    await textarea.press("Enter");
    await expect(page.getByRole("heading", { name: "Sao la" })).toBeVisible();

    await page.getByRole("button", { name: "Lưu loài vật yêu thích" }).click();

    await page.getByRole("button", { name: /Báo lỗi ảnh \/ thông tin/i }).click();
    const reportDialog = page.getByRole("dialog", { name: /Báo lỗi dữ liệu/i });
    await reportDialog.getByLabel(/Ghi chú thêm/i).fill("Ảnh cần chỉnh");
    await reportDialog.getByRole("button", { name: "Gửi báo lỗi" }).click();
    await expect(reportDialog.getByText("Cảm ơn bạn đã báo lỗi!")).toBeVisible();
    await reportDialog.getByRole("button", { name: "Đóng", exact: true }).click();

    // 4. Đăng nhập Admin qua Magic Link -> đồng bộ Vault -> mở /admin CMS
    await page.getByRole("button", { name: "Đăng nhập để đồng bộ" }).click();
    const authDialog = page.getByRole("dialog", { name: /Đồng bộ kho loài vật/i });
    await authDialog.getByLabel(/Địa chỉ Email/i).fill("admin@hn.app");
    await authDialog.getByRole("button", { name: /Gửi liên kết đăng nhập/i }).click();
    await authDialog.getByRole("button", { name: /Đăng nhập ngay/i }).click();

    await expect(page.getByRole("link", { name: /Mở trang quản trị Admin CMS/i })).toBeVisible();
    expect(vaultSyncedCount).toBeGreaterThanOrEqual(1);

    await page.getByRole("link", { name: /Mở trang quản trị Admin CMS/i }).click();
    await expect(page.getByText("Ảnh cần chỉnh")).toBeVisible();
    await page.getByRole("button", { name: "Sửa loài" }).click();
    await page
      .getByLabel(/Mô tả ngắn \(Tiếng Việt\)/i)
      .fill("Mô tả Sao la vừa cập nhật từ Admin CMS.");
    await page.getByRole("button", { name: /Lưu thay đổi/i }).click();
    await expect(page.getByText(/Đã lưu thay đổi/i)).toBeVisible();

    // 5. Chuyển chế độ ngoại tuyến (Offline) -> tra cứu bằng alias chưa từng query ("Kỳ lân châu Á") để xác thực IndexedDB thật
    await page.getByRole("link", { name: /Trang tra cứu/i }).click();
    await expect(page.locator('main[data-hydrated="true"]')).toBeVisible();
    await context.setOffline(true);

    const offlineTextarea = page.locator("#hn-animal-input");
    await offlineTextarea.fill("Kỳ lân châu Á");
    await offlineTextarea.press("Enter");
    await expect(page.getByRole("heading", { name: "Sao la" })).toBeVisible();
    await expect(
      page.getByLabel("Khung kết quả hình ảnh và mô tả").getByText("Ngoại tuyến", { exact: true })
    ).toBeVisible();

    await context.setOffline(false);
  });
});
