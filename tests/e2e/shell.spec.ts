import { expect, test } from "@playwright/test";
import { planEvents, toNdjson } from "../fixtures/trip";

test.describe("首页入口与行程切换栏", () => {
  test("首页功能区可操作，并能进入演示里的对应页面", async ({ page }) => {
    await page.goto("/");
    // 同一天的两个版本：第一版走不通，改过之后走得通
    const rehearsal = page.locator("#rehearsal");
    await rehearsal.scrollIntoViewIfNeeded();
    const rate = rehearsal.getByTestId("success-rate");
    const final = async () => parseInt((await rate.getAttribute("data-final")) ?? "0");
    await rehearsal.getByRole("radio", { name: "AI 的第一版" }).click();
    const before = await final();
    await rehearsal.getByRole("radio", { name: "改过之后" }).click();
    await expect.poll(final).toBeGreaterThan(before);
    // 没有底图时，示意图上同样画出预演的光点
    await expect
      .poll(() =>
        rehearsal.locator("canvas").evaluate((node: HTMLCanvasElement) => {
          const { width, height } = node;
          const pixels = node.getContext("2d")?.getImageData(0, 0, width, height).data;
          return pixels?.some((value, index) => index % 4 === 3 && value > 0) ?? false;
        }),
      )
      .toBe(true);

    const live = page.locator("article", { hasText: "计划赶不上变化时" });
    await live.getByRole("button", { name: "走不动了" }).click();
    await expect(live.getByRole("button", { name: "走不动了" })).toHaveAttribute(
      "aria-pressed",
      "true",
    );
    await live.getByRole("link", { name: "进入旅途模式" }).click();
    await page.waitForURL("/demo/hangzhou/live");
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
    await form.getByLabel("玩几天").click();
    await form.getByRole("option", { name: "2 天" }).click();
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
    const spot = dialog.getByText(/东经 .+北纬/);
    const first = (await spot.textContent()) ?? "";
    await dialog.getByRole("button", { name: "再扔一次" }).click();
    // 软件渲染很慢时，第二次飞行可能在两次检查之间就结束，所以比较落点而不是等结果消失
    await expect(spot).not.toHaveText(first, { timeout: 20_000 });
    await expect(city).toBeVisible();

    await page.keyboard.press("Escape");
    await expect(dialog).toBeHidden();
    await page.getByRole("button", { name: /扔个飞镖/ }).click();
    await dialog.getByRole("button", { name: /^去.+玩 3 天/ }).click({ timeout: 20_000 });
    await page.waitForURL(/\/plan\//);
  });

  test("切换各页面时，切换栏的位置和长度不变", async ({ page }) => {
    await page.goto("/");
    await page.getByRole("link", { name: "打开完整预演" }).click();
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

  test("分隔条可用鼠标与键盘调整宽度，刷新后保留，双击恢复", async ({
    page,
    isMobile,
  }) => {
    test.skip(isMobile, "窄屏没有分栏");
    await page.setViewportSize({ width: 1440, height: 810 });
    await page.goto("/demo/hangzhou");
    const divider = page.getByRole("separator", { name: /面板与地图/ });
    const width = async () => Number(await divider.getAttribute("aria-valuenow"));
    await expect(divider).toBeVisible();
    const initial = await width();
    const box = (await divider.boundingBox())!;
    await page.mouse.move(box.x + box.width / 2, 400);
    await page.mouse.down();
    await page.mouse.move(box.x + box.width / 2 - 90, 400, { steps: 4 });
    await page.mouse.up();
    expect(await width()).toBe(initial - 90);
    await divider.press("ArrowRight");
    expect(await width()).toBe(initial - 66);
    const stage = (await page.getByTestId("stage").boundingBox())!;
    expect(Math.round(stage.x)).toBe(88 + initial - 66);
    await page.reload();
    await expect(divider).toHaveAttribute("aria-valuenow", String(initial - 66));
    await divider.dblclick();
    expect(await width()).toBe(initial);
  });
});
