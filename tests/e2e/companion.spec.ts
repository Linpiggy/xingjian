import { readFileSync } from "node:fs";
import { expect, test, type Page } from "@playwright/test";
import { settleAt } from "./helpers";

const PHOTO = {
  name: "photo.jpg",
  mimeType: "image/jpeg",
  buffer: readFileSync("public/images/destinations/hangzhou.jpg"),
};

async function openSample(page: Page): Promise<string> {
  await settleAt(page, "/", "#samples");
  await page.getByRole("button", { name: /两天，灵隐听钟/ }).click();
  await expect(page.locator("#overview")).toBeVisible();
  return page.url();
}

test.describe("账本、回忆录与目的地", () => {
  test("账本：手动记账、小票识别、结算与删除", async ({ page }) => {
    await page.route("**/api/receipt", (route) =>
      route.fulfill({
        json: {
          receipt: {
            isReceipt: true,
            merchant: "测试面馆",
            amount: 80,
            date: "2026-11-22",
            category: "meals",
          },
        },
      }),
    );
    await openSample(page);
    await page.getByRole("link", { name: "账本" }).click();
    await page.getByLabel("金额（整单，元）").fill("120");
    await page.getByLabel("花在哪").fill("门票");
    await page.getByRole("button", { name: "记一笔" }).click();
    await expect(page.getByTestId("spent")).toHaveText("¥60");

    await page.getByLabel("上传小票").setInputFiles(PHOTO);
    await expect(page.getByLabel("花在哪")).toHaveValue("测试面馆");
    await expect(page.getByLabel("哪一天")).toHaveValue("2");
    await page.getByLabel("谁付的").selectOption("1");
    await page.getByRole("button", { name: "记一笔" }).click();
    await expect(page.getByTestId("spent")).toHaveText("¥100");
    await expect(page.getByLabel("结算", { exact: true })).toContainText("¥20");

    await page.reload();
    await page.getByRole("button", { name: "删除 测试面馆" }).click();
    await expect(page.getByTestId("spent")).toHaveText("¥60");
  });

  test("回忆录：照片匹配站点、写成游记，刷新后照片仍在", async ({ page }) => {
    let written: { days: { photos: unknown[] }[] } | null = null;
    await page.route("**/api/memoir", async (route) => {
      const input = route.request().postDataJSON();
      if (input.mode === "describe") {
        await route.fulfill({ json: { note: { stopIndex: 1, caption: "湖心小岛" } } });
        return;
      }
      written = input;
      await route.fulfill({
        json: {
          text: {
            title: "两天杭州",
            opening: "测试开头。",
            chapters: [{ day: 1, text: "测试第一天正文。" }],
            closing: "测试结尾。",
          },
        },
      });
    });
    await openSample(page);
    await page.getByRole("link", { name: "回忆" }).click();
    await page.getByLabel("添加旅行照片").setInputFiles(PHOTO);
    await expect(page.getByLabel("照片 1 的图说")).toHaveValue("湖心小岛");
    await expect(page.getByLabel("照片 1 的拍摄地点")).toHaveValue("1-1");
    await page.getByRole("button", { name: "写成游记" }).click();
    await expect(page.getByRole("heading", { name: "两天杭州" })).toBeVisible();
    expect(written!.days[0].photos).toHaveLength(1);

    const download = page.waitForEvent("download");
    await page.getByRole("button", { name: "导出长图" }).click();
    expect((await download).suggestedFilename()).toBe("两天杭州.jpg");

    await page.reload();
    await expect(page.getByRole("img", { name: "湖心小岛" }).first()).toBeVisible();
  });

  test("目的地：反查城市，并把兴趣带进规划表单", async ({ page }) => {
    await page.goto("/explore?q=看园林");
    await page.getByLabel("匹配结果").getByRole("link", { name: "苏州" }).click();
    await expect(page.getByRole("heading", { level: 1, name: "苏州" })).toBeVisible();
    await page.getByRole("button", { name: /苏州园林怎么看/ }).click();
    await page.getByRole("link", { name: "规划苏州" }).click();
    await expect(page.locator("#field-city")).toHaveValue("苏州");
    await expect(page.getByRole("button", { name: "摄影出片" })).toHaveAttribute(
      "aria-pressed",
      "true",
    );
  });

  test("新页面在窄屏不横向溢出", async ({ page }) => {
    const url = await openSample(page);
    for (const path of [
      url,
      `${url}/ledger`,
      `${url}/memoir`,
      "/explore",
      "/explore/苏州",
    ]) {
      await page.goto(path);
      await page.waitForLoadState("networkidle");
      const overflow = await page.evaluate(
        () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
      );
      expect(overflow, path).toBeLessThanOrEqual(0);
    }
  });
});
