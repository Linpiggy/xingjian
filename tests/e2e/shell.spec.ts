import { expect, test } from "@playwright/test";
import { planEvents, toNdjson } from "../fixtures/trip";

test.describe("首页入口与行程切换栏", () => {
  test("首页功能区可操作，并能用示例行程进入对应页面", async ({ page }) => {
    await page.goto("/");
    const preview = page.locator("article", { hasText: "堵车、排队、晚出门" });
    const rate = preview.locator("[aria-live] p").first();
    const before = parseInt((await rate.textContent()) ?? "0");
    await preview.getByRole("button", { name: "加固这一天" }).click();
    await expect(preview.getByRole("button", { name: "看加固前" })).toBeVisible();
    expect(parseInt((await rate.textContent()) ?? "0")).toBeGreaterThan(before);

    const live = page.locator("article", { hasText: "计划赶不上变化时" });
    await live.getByRole("button", { name: "走不动了" }).click();
    await expect(live.getByRole("button", { name: "走不动了" })).toHaveAttribute(
      "aria-pressed",
      "true",
    );
    await live.getByRole("button", { name: "进入旅途模式" }).click();
    await page.waitForURL(/\/plan\/.+\/live$/);

    // 再次打开同一份示例时复用已有行程
    const first = page.url().split("/")[4];
    await page.goto("/");
    await page.getByRole("button", { name: "打开账本" }).click();
    await page.waitForURL(/\/ledger$/);
    expect(page.url().split("/")[4]).toBe(first);
  });

  test("首屏快速规划：缺城市时提示，填写后直接生成", async ({ page }) => {
    let days = 0;
    await page.route("**/api/agent", async (route) => {
      days = route.request().postDataJSON().request.days;
      await route.fulfill({
        headers: { "Content-Type": "application/x-ndjson" },
        body: toNdjson(planEvents()),
      });
    });
    await page.goto("/");
    const form = page.getByRole("form", { name: "快速规划" });
    await form.getByRole("button", { name: "直接生成" }).click();
    await expect(page.locator("#hero-error")).toBeVisible();
    await form.getByLabel("去哪座城市").fill("杭州");
    await form.getByLabel("玩几天").selectOption("2");
    await form.getByRole("button", { name: "直接生成" }).click();
    await expect(page.getByRole("heading", { name: "测试两日·湖与城" })).toBeVisible();
    expect(days).toBe(2);
  });

  test("照片墙与飞镖都能选出目的地，并直接开始规划", async ({ page }) => {
    await page.route("**/api/agent", (route) =>
      route.fulfill({
        headers: { "Content-Type": "application/x-ndjson" },
        body: toNdjson(planEvents()),
      }),
    );
    await page.goto("/");
    await page.waitForLoadState("networkidle");
    // 照片墙持续转动，直接派发点击
    await page.getByRole("button", { name: "桂林", exact: true }).dispatchEvent("click");
    await expect(page.getByLabel("去哪座城市")).toHaveValue("桂林");

    await page.getByRole("button", { name: /扔个飞镖/ }).click();
    const dialog = page.getByRole("dialog", { name: "扔飞镖选目的地" });
    const city = dialog.getByTestId("picked-city");
    await expect(city).toBeVisible({ timeout: 20_000 });
    const first = (await city.textContent()) ?? "";
    await dialog.getByRole("button", { name: "看海" }).click();
    await dialog.getByRole("button", { name: "再扔一次" }).click();
    await expect(city).toHaveText(/厦门|青岛|三亚|泉州|威海/, { timeout: 20_000 });
    await expect(city).not.toHaveText(first);

    await page.keyboard.press("Escape");
    await expect(dialog).toBeHidden();
    await page.getByRole("button", { name: /扔个飞镖/ }).click();
    await dialog.getByRole("button", { name: /就去这里/ }).click({ timeout: 20_000 });
    await page.waitForURL(/\/plan\//);
  });

  test("切换各页面时，切换栏的位置和长度不变", async ({ page }) => {
    await page.goto("/");
    await page.getByRole("button", { name: "打开完整预演" }).click();
    const nav = page.getByRole("navigation", { name: "行程视图" });
    await expect(nav).toBeVisible();
    const box = await nav.boundingBox();
    for (const label of ["手册", "旅途", "账本", "回忆", "观测台", "预演"]) {
      const link = nav.getByRole("link", { name: label });
      await link.click();
      await expect(link).toHaveAttribute("aria-current", "page");
      await page.evaluate(() => scrollTo(0, 0));
      await expect.poll(() => nav.boundingBox(), { message: label }).toEqual(box);
    }
  });
});
