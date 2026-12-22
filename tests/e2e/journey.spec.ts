import { expect, test, type Page } from "@playwright/test";
import type { RescheduleInput } from "@/lib/schema";
import { settleAt } from "./helpers";

async function openSample(page: Page): Promise<string> {
  await settleAt(page, "/", "#samples");
  await page.getByRole("button", { name: /两天，灵隐听钟/ }).click();
  await expect(page.locator("#overview")).toBeVisible();
  return page.url();
}

/** 模拟服务端重排：直接采用提交的站点 */
async function mockReschedule(page: Page, seen: RescheduleInput[]) {
  await page.route("**/api/reschedule", async (route) => {
    const input = route.request().postDataJSON() as RescheduleInput;
    seen.push(input);
    const { trip } = input;
    const days = trip.days.map((day) =>
      day.day === input.day
        ? {
            ...day,
            stops: input.stops,
            legs: day.legs.slice(0, input.stops.length - 1),
          }
        : day,
    );
    await route.fulfill({
      json: { trip: { ...trip, days, changeSummary: input.label } },
    });
  });
}

test.describe("预演、旅途与观测台", () => {
  test("预演：发现风险、一键加固并可撤销", async ({ page }) => {
    const seen: RescheduleInput[] = [];
    await mockReschedule(page, seen);
    await openSample(page);
    await page.getByRole("link", { name: "预演" }).click();
    const rate = page.getByTestId("success-rate");
    await expect(rate).toBeVisible();
    const before = parseInt((await rate.textContent()) ?? "0");
    expect(before).toBeLessThan(90);
    await page.getByRole("button", { name: "一键加固" }).click();
    await expect(page.getByLabel("加固结果")).toBeVisible();
    expect(parseInt((await rate.textContent()) ?? "0")).toBeGreaterThan(before);
    expect(seen.length).toBeGreaterThan(0);
    await page.getByRole("button", { name: "撤销加固" }).click();
    await expect(rate).toHaveText(`${before}%`);
  });

  test("旅途：到站、离站、突发重排与撤销，刷新后进度仍在", async ({ page }) => {
    const seen: RescheduleInput[] = [];
    await mockReschedule(page, seen);
    await openSample(page);
    await page.getByRole("link", { name: "旅途" }).click();
    const current = page.getByLabel("当前站点");
    await page.getByRole("button", { name: "我到了" }).click();
    await page.getByRole("button", { name: "玩好了，去下一站" }).click();
    await expect(current.getByRole("heading")).toHaveText("灵隐寺");

    await page.getByRole("button", { name: "耽误了时间" }).click();
    await page.getByRole("button", { name: "60 分钟" }).click();
    await page.getByRole("button", { name: /就这么办：放弃/ }).click();
    await expect(page.getByLabel("改动对比")).toBeVisible();
    expect(seen[0].resume?.doneCount).toBe(1);

    await page.reload();
    await expect(current.getByRole("heading")).toHaveText("灵隐寺");
  });

  test("观测台：录制的调用链可展开，检索试验返回词项得分", async ({ page }) => {
    await page.goto("/lab");
    await page.waitForLoadState("networkidle");
    const row = page.getByRole("button", { name: /第 1 轮推理/ });
    await row.click();
    await expect(row).toHaveAttribute("aria-expanded", "true");
    await expect(page.getByText(/缓存命中/).first()).toBeVisible();
    await page.getByRole("button", { name: "检索", exact: true }).click();
    await expect(page.getByText("灵隐寺与飞来峰游览要点")).toBeVisible();
  });

  test("预演与旅途页在窄屏不横向溢出", async ({ page }) => {
    const url = await openSample(page);
    for (const path of [`${url}/preview`, `${url}/live`, "/lab"]) {
      await page.goto(path);
      await page.waitForLoadState("networkidle");
      const overflow = await page.evaluate(
        () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
      );
      expect(overflow, path).toBeLessThanOrEqual(0);
    }
  });
});
