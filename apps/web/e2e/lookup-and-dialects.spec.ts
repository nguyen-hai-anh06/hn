import { expect, test } from "@playwright/test";

test.describe("Lookup, Phương ngữ, Tiếng Anh & Autocomplete", () => {
  test("tra cứu tiếng Việt, không dấu, phương ngữ, tiếng Anh, debounce 1 request và phím tắt Autocomplete", async ({
    page,
  }) => {
    await page.goto("/", { waitUntil: "domcontentloaded" });
    await expect(page.locator('main[data-hydrated="true"]')).toBeVisible();
    await expect(page.locator("#hn-animal-input")).toBeVisible();

    // 1. Phím tắt '/' focus ô nhập liệu
    await page.locator("main").click({ position: { x: 10, y: 10 } });
    await page.keyboard.press("/");
    const textarea = page.locator("#hn-animal-input");
    await expect(textarea).toBeFocused();

    // 2. Gõ nhanh "con heo" -> debounce 500ms chỉ gửi đúng 1 lookup, hiển thị Lợn nhà + ảnh trực tiếp
    const lookupQueries: string[] = [];
    page.on("request", (req) => {
      if (req.url().includes("/api/v1/animals/lookup") && req.method() === "POST") {
        const body = req.postDataJSON() as { query?: string } | null;
        if (body?.query) lookupQueries.push(body.query);
      }
    });

    await textarea.click();
    await textarea.pressSequentially("con heo", { delay: 35 });

    await expect(page.getByRole("heading", { name: "Lợn nhà" })).toBeVisible();
    await page.waitForTimeout(650);
    expect(lookupQueries).toEqual(["con heo"]);

    const mainImg = page.locator('button[aria-label="Phóng to ảnh của Lợn nhà"] img');
    await expect(mainImg).toBeVisible();
    await expect
      .poll(async () =>
        mainImg.evaluate((el: HTMLImageElement) => ({
          complete: el.complete,
          naturalWidth: el.naturalWidth,
          src: el.currentSrc || el.src,
        }))
      )
      .toMatchObject({ complete: true });
    const imgData = await mainImg.evaluate((el: HTMLImageElement) => ({
      naturalWidth: el.naturalWidth,
      src: el.currentSrc || el.src,
    }));
    expect(imgData.naturalWidth).toBeGreaterThan(0);
    expect(imgData.src).not.toContain("/_next/image");

    // 3. Tiếng Việt không dấu ("ca qua" -> Cá lóc)
    await textarea.fill("ca qua");
    await textarea.press("Enter");
    await expect(page.getByRole("heading", { name: "Cá lóc" })).toBeVisible();

    // 4. Tiếng Anh ("tiger" -> Hổ / Panthera tigris)
    await textarea.fill("tiger");
    await textarea.press("Enter");
    await expect(page.getByText(/Panthera tigris/i)).toBeVisible();

    // 5. Real-time Autocomplete "ca qu" + điều hướng bàn phím chọn Cá lóc
    await textarea.fill("ca qu");
    const listbox = page.getByRole("listbox", { name: "Gợi ý loài vật khi đang gõ" });
    await expect(listbox).toBeVisible();
    await expect(listbox.getByText("Cá lóc")).toBeVisible();
    await expect(listbox.getByText(/Cá quả/)).toBeVisible();

    await textarea.press("ArrowDown");
    await expect(listbox.locator('[aria-selected="true"]')).toContainText("Cá lóc");
    await textarea.press("Enter");

    await expect(listbox).toBeHidden();
    await expect(page.getByRole("heading", { name: "Cá lóc" })).toBeVisible();
  });
});
