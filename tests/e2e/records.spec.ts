import { readFileSync } from "node:fs";
import { expect, test } from "@playwright/test";
import { openTrip } from "./helpers";

test.describe("行程的修改与删除", () => {
  test("规划失败后修改需求，之前填写的内容都在，且不留下失败的行程", async ({ page }) => {
    let calls = 0;
    await page.route("**/api/agent", async (route) => {
      calls += 1;
      await route.fulfill({ status: 503, json: { message: "测试：服务暂时不可用" } });
    });
    await page.goto("/new?city=大理");
    await page.locator("#field-notes").fill("想拍日出");
    await page.locator("#field-origin").fill("昆明");
    await page.locator("#field-budgetPerPerson").fill("2000");
    await page.getByRole("button", { name: "生成旅行手册" }).click();
    await expect(page.getByText("测试：服务暂时不可用")).toBeVisible();

    await page.getByRole("link", { name: "修改需求" }).click();
    await expect(page.locator("#field-city")).toHaveValue("大理");
    await expect(page.locator("#field-notes")).toHaveValue("想拍日出");
    await expect(page.locator("#field-origin")).toHaveValue("昆明");
    await expect(page.locator("#field-budgetPerPerson")).toHaveValue("2000");
    await page.getByRole("button", { name: "生成旅行手册" }).click();
    await expect(page.getByText("测试：服务暂时不可用")).toBeVisible();
    expect(calls).toBe(2);

    await page.goto("/trips");
    await expect(page.getByRole("button", { name: /^删除/ })).toHaveCount(1);
  });

  test("删除行程需要确认", async ({ page }) => {
    await openTrip(page);
    await page.goto("/trips");
    await page.getByRole("button", { name: /^删除/ }).click();
    const confirm = page.getByRole("alertdialog");
    await confirm.getByRole("button", { name: "保留" }).click();
    await expect(confirm).toBeHidden();
    await page.getByRole("button", { name: /^删除/ }).click();
    await confirm.getByRole("button", { name: "删除" }).click();
    await expect(page.getByText("还没有行程。")).toBeVisible();
    await page.reload();
    await expect(page.getByText("还没有行程。")).toBeVisible();
  });

  test("演示里的回忆录照片，切换页面后仍在", async ({ page }) => {
    await page.route("**/api/memoir", (route) =>
      route.fulfill({ json: { note: { stopIndex: 1, caption: "测试图说" } } }),
    );
    await page.goto("/demo/hangzhou/memoir");
    await page.getByLabel("添加旅行照片").setInputFiles({
      name: "photo.jpg",
      mimeType: "image/jpeg",
      buffer: readFileSync("public/images/destinations/hangzhou.jpg"),
    });
    // 演示自带照片，新添加的排在最后
    await expect(page.getByLabel(/照片 \d+ 的图说/).last()).toHaveValue("测试图说");
    const nav = page.getByRole("navigation", { name: "行程视图" });
    await nav.getByRole("link", { name: "账本" }).click();
    await expect(page.getByTestId("spent")).toBeVisible();
    await nav.getByRole("link", { name: "回忆" }).click();
    // 同一张照片在缩略图和正文里各出现一次
    await expect(page.getByRole("img", { name: "测试图说" }).first()).toBeVisible();
    await expect(page.getByText("照片已丢失")).toHaveCount(0);
  });

  test("尚未出发的行程显示倒计时，不混入模拟时钟", async ({ page }) => {
    const url = await openTrip(page);
    await page.evaluate(() => {
      const saved = JSON.parse(localStorage.getItem("xingjian-trips")!);
      saved.state.records.mine.trip.days.forEach((day: { date: string }, i: number) => {
        day.date = `2099-01-0${i + 1}`;
      });
      localStorage.setItem("xingjian-trips", JSON.stringify(saved));
    });
    await page.goto(`${url}/live`);
    await expect(page.getByRole("heading", { level: 1 })).toContainText("还有");
    await expect(page.getByLabel("拨动模拟时钟")).toHaveCount(0);
    await page.goto(`${url}/lab`);
    await expect(page.getByText("这份行程没有留下规划记录。")).toBeVisible();
  });
});
