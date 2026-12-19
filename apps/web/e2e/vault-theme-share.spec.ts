import { expect, test } from "@playwright/test";

test.describe("Vault, Dual Theme, Chia sẻ /animal/[slug], Bưu thiếp PNG & Accessibility", () => {
  test("lưu Lịch sử & Yêu thích qua reload, đổi theme, Lightbox, tải PNG, kiểm tra SSR /animal/sao-la & WCAG/CLS", async ({
    page,
  }) => {
    const consoleErrors: string[] = [];
    page.on("console", (msg) => {
      if (msg.type() === "error") consoleErrors.push(msg.text());
    });

    await page.goto("/", { waitUntil: "domcontentloaded" });
    await expect(page.locator('main[data-hydrated="true"]')).toBeVisible();

    // Cài PerformanceObserver đo CLS toàn phiên
    await page.evaluate(() => {
      (window as unknown as { __hnCls: number }).__hnCls = 0;
      const obs = new PerformanceObserver((list) => {
        for (const entry of list.getEntries()) {
          const shift = entry as PerformanceEntry & { value: number; hadRecentInput: boolean };
          if (!shift.hadRecentInput) {
            (window as unknown as { __hnCls: number }).__hnCls += shift.value;
          }
        }
      });
      obs.observe({ type: "layout-shift", buffered: true });
    });

    // Kiểm tra Theme Giấy Dó, font tiếng Việt & không tràn ngang
    const lightStats = await page.evaluate(async () => {
      await document.fonts.ready;
      return {
        bg: getComputedStyle(document.body).backgroundColor,
        font: getComputedStyle(document.body).fontFamily.toLowerCase(),
        noOverflow: document.documentElement.scrollWidth <= document.documentElement.clientWidth,
      };
    });
    expect(lightStats.bg).toBe("rgb(250, 246, 238)");
    expect(lightStats.font).toContain("vietnam");
    expect(lightStats.noOverflow).toBe(true);

    // Tra 3 loài & đánh dấu sao (★) 2 loài (Sao la, Lợn nhà)
    const textarea = page.locator("#hn-animal-input");

    await page
      .locator('[aria-label="Gợi ý động vật Việt Nam nổi bật"]')
      .getByRole("button", { name: "Sao la" })
      .click();
    await expect(page.getByRole("heading", { name: "Sao la" })).toBeVisible();
    await page.getByRole("button", { name: "Lưu loài vật yêu thích" }).click();

    await textarea.fill("cá lóc");
    await textarea.press("Enter");
    await expect(page.getByRole("heading", { name: "Cá lóc" })).toBeVisible();

    await textarea.fill("con heo");
    await textarea.press("Enter");
    await expect(page.getByRole("heading", { name: "Lợn nhà" })).toBeVisible();
    await page.getByRole("button", { name: "Lưu loài vật yêu thích" }).click();

    // Đổi sang theme Sơn Mài Đêm & kiểm tra nền tối
    await page.getByRole("button", { name: /Sơn Mài Đêm/i }).click();
    await expect(page.locator("html")).toHaveClass(/dark/);
    await expect
      .poll(() => page.evaluate(() => getComputedStyle(document.body).backgroundColor))
      .toBe("rgb(20, 18, 16)");
    await page.getByRole("button", { name: /Giấy Dó/i }).click();

    // Reload trang (hiện tại URL đã đồng bộ tới /animal/lon-nha) và xác nhận Lịch sử & Đã lưu còn nguyên
    await page.reload({ waitUntil: "domcontentloaded" });
    await expect(page.locator('main[data-hydrated="true"]')).toBeVisible();
    await expect(page.getByRole("heading", { name: "Lợn nhà" })).toBeVisible();

    await page.getByRole("button", { name: "Lịch sử tra cứu" }).click();
    const drawer = page.getByRole("dialog", { name: "Lịch sử tra cứu và loài vật đã lưu" });
    await expect(drawer).toBeVisible();
    await expect(drawer.getByRole("tab", { name: /Lịch sử \(3\)/ })).toBeVisible();
    await expect(drawer.getByRole("tab", { name: /Đã lưu \(2\)/ })).toBeVisible();

    await drawer.getByRole("tab", { name: /Đã lưu \(2\)/ }).click();
    await expect(drawer.getByText("Sao la")).toBeVisible();
    await expect(drawer.getByText("Lợn nhà")).toBeVisible();

    // Bấm Sao la trong Đã lưu -> tải lại Sao la và đóng ngăn kéo
    await drawer.getByText("Sao la").click();
    await expect(drawer).toBeHidden();
    await expect(page.getByRole("heading", { name: "Sao la" })).toBeVisible();

    // Mở Lightbox & đóng bằng Escape
    await page.getByRole("button", { name: "Phóng to ảnh của Sao la" }).click();
    await expect(page.getByRole("dialog", { name: /Xem ảnh phóng to/i })).toBeVisible();
    await page.keyboard.press("Escape");

    // Mở hộp thoại Chia sẻ -> tải Bưu thiếp PNG
    await page.getByRole("button", { name: "Chia sẻ loài vật" }).click();
    const shareDialog = page.getByRole("dialog", { name: "Chia sẻ Sao la" });
    await expect(shareDialog).toBeVisible();

    const downloadPromise = page.waitForEvent("download");
    await shareDialog.getByRole("button", { name: "Tải Bưu thiếp PNG" }).click();
    const download = await downloadPromise;
    expect(download.suggestedFilename()).toBe("hn-sao-la.png");

    await page.keyboard.press("Escape");
    await expect(shareDialog).toBeHidden();

    const clsBeforeNav = await page.evaluate(() => {
      let total = 0;
      const entries = performance.getEntriesByType("layout-shift") as Array<
        PerformanceEntry & { value: number; hadRecentInput: boolean }
      >;
      for (const e of entries) {
        if (!e.hadRecentInput) total += e.value;
      }
      return total;
    });
    expect(clsBeforeNav).toBeLessThan(0.05);

    // Truy cập trực tiếp SSR /animal/sao-la & kiểm tra thẻ og:image + JSON-LD + 404 thân thiện
    await page.goto("/animal/sao-la", { waitUntil: "domcontentloaded" });
    await expect(page.locator('main[data-hydrated="true"]')).toBeVisible();
    await expect(page.getByRole("heading", { name: "Sao la" })).toBeVisible();
    const seoMeta = await page.evaluate(() => {
      let ssrCls = 0;
      const entries = performance.getEntriesByType("layout-shift") as Array<
        PerformanceEntry & { value: number; hadRecentInput: boolean }
      >;
      for (const e of entries) {
        if (!e.hadRecentInput) ssrCls += e.value;
      }
      return {
        title: document.title,
        ogImage: document.querySelector('meta[property="og:image"]')?.getAttribute("content"),
        jsonLd: document.querySelector('script[type="application/ld+json"]')?.textContent,
        noOverflow: document.documentElement.scrollWidth <= document.documentElement.clientWidth,
        imgsWithoutAlt: Array.from(document.querySelectorAll("img")).filter(
          (img) => !img.getAttribute("alt")?.trim()
        ).length,
        buttonsWithoutLabel: Array.from(document.querySelectorAll("button")).filter((btn) => {
          const hasText = Boolean(btn.textContent?.trim());
          const hasAria = Boolean(btn.getAttribute("aria-label")?.trim());
          return !hasText && !hasAria;
        }).length,
        ssrCls,
      };
    });
    expect(seoMeta.title).toContain("Sao la");
    expect(seoMeta.ogImage).toBeTruthy();
    expect(seoMeta.jsonLd).toContain("Pseudoryx nghetinhensis");
    expect(seoMeta.noOverflow).toBe(true);
    expect(seoMeta.imgsWithoutAlt).toBe(0);
    expect(seoMeta.buttonsWithoutLabel).toBe(0);
    expect(seoMeta.ssrCls).toBeLessThan(0.05);

    expect(consoleErrors).toEqual([]);

    // Trang 404 thân thiện khi sai slug (HTTP 404 + UI tiếng Việt)
    const notFoundResp = await page.goto("/animal/loai-khong-ton-tai-xyz", {
      waitUntil: "domcontentloaded",
    });
    expect(notFoundResp?.status()).toBe(404);
    await expect(page.getByRole("heading", { name: "Không tìm thấy loài vật này" })).toBeVisible();
  });
});
