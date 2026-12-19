import AxeBuilder from "@axe-core/playwright";
import { expect, type Page, test } from "@playwright/test";

async function runAxeAndAssertClean(page: Page, label: string) {
  const results = await new AxeBuilder({ page })
    .withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"])
    .analyze();

  if (results.violations.length > 0) {
    const formatted = results.violations.map((v) => ({
      id: v.id,
      impact: v.impact,
      description: v.description,
      nodes: v.nodes.map((n) => ({
        target: n.target,
        failureSummary: n.failureSummary,
      })),
    }));
    console.error(`[axe-core violation @ ${label}]`, JSON.stringify(formatted, null, 2));
  }

  expect(results.violations, `WCAG violations on ${label}`).toEqual([]);
}

test.describe("WCAG 2.1 AA Accessibility Audit (axe-core)", () => {
  test("không có vi phạm WCAG 2.1 AA trên cả theme Giấy Dó & Sơn Mài Đêm, Kết quả, Drawer & ShareModal", async ({
    page,
  }) => {
    await page.goto("/", { waitUntil: "domcontentloaded" });
    await expect(page.locator('main[data-hydrated="true"]')).toBeVisible();
    await page.evaluate(() => document.fonts.ready);

    // 1. Empty state - Theme Giấy Dó (Light)
    await runAxeAndAssertClean(page, "Home Empty (Giấy Dó)");

    // 2. Tra cứu loài (Sao la) - hiển thị Gallery, Badge, Audio bar, Box Fun Fact
    await page
      .locator('[aria-label="Gợi ý động vật Việt Nam nổi bật"]')
      .getByRole("button", { name: "Sao la" })
      .click();
    await expect(page.getByRole("heading", { name: "Sao la" })).toBeVisible();
    await page.waitForTimeout(300);
    await runAxeAndAssertClean(page, "Animal Result (Giấy Dó)");

    // 3. Mở ShareModal (Giấy Dó)
    await page.getByRole("button", { name: "Chia sẻ loài vật" }).click();
    await expect(page.getByRole("dialog", { name: "Chia sẻ Sao la" })).toBeVisible();
    await runAxeAndAssertClean(page, "ShareModal (Giấy Dó)");
    await page.keyboard.press("Escape");

    // 4. Mở VaultDrawer (Giấy Dó)
    await page.getByRole("button", { name: "Lịch sử tra cứu" }).click();
    await expect(
      page.getByRole("dialog", { name: "Lịch sử tra cứu và loài vật đã lưu" })
    ).toBeVisible();
    await runAxeAndAssertClean(page, "VaultDrawer (Giấy Dó)");
    await page.keyboard.press("Escape");

    // 5. Đổi sang theme Sơn Mài Đêm (Dark) và đợi CSS transition hoàn tất
    await page.getByRole("button", { name: /Sơn Mài Đêm/i }).click();
    await expect(page.locator("html")).toHaveClass(/dark/);
    await expect
      .poll(() => page.evaluate(() => getComputedStyle(document.body).backgroundColor))
      .toBe("rgb(20, 18, 16)");
    await page.waitForTimeout(300);
    await runAxeAndAssertClean(page, "Animal Result (Sơn Mài Đêm)");

    // 6. Kiểm tra VaultDrawer trong Sơn Mài Đêm
    await page.getByRole("button", { name: "Lịch sử tra cứu" }).click();
    await expect(
      page.getByRole("dialog", { name: "Lịch sử tra cứu và loài vật đã lưu" })
    ).toBeVisible();
    await page.waitForTimeout(300);
    await runAxeAndAssertClean(page, "VaultDrawer (Sơn Mài Đêm)");
    await page.keyboard.press("Escape");

    // Khôi phục Giấy Dó
    await page.getByRole("button", { name: /Giấy Dó/i }).click();

    // 7. Trang SSR /animal/sao-la
    await page.goto("/animal/sao-la", { waitUntil: "domcontentloaded" });
    await expect(page.locator('main[data-hydrated="true"]')).toBeVisible();
    await page.waitForTimeout(250);
    await runAxeAndAssertClean(page, "SSR /animal/sao-la");
  });
});
