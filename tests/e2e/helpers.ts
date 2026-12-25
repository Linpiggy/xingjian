import { readFileSync } from "node:fs";
import { expect, type Page } from "@playwright/test";
import { addDays, todayInShanghai } from "@/lib/time";

/**
 * 首页很长且中文字体按需分片加载：先滚到目标区域，等网络与字体稳定后再操作，
 * 避免字体替换引起的重排让点击落到其他元素上。
 */
export async function settleAt(page: Page, path: string, selector: string) {
  await page.goto(path);
  await page
    .locator(selector)
    .evaluate((node) => node.scrollIntoView({ block: "start" }));
  await page.waitForLoadState("networkidle");
  await page.evaluate(() => document.fonts.ready);
}

/** 放入一份自己的行程（今天出发）并打开手册，返回它的地址 */
export async function openTrip(page: Page): Promise<string> {
  const { request, trip } = JSON.parse(
    readFileSync("src/data/samples/hangzhou.json", "utf8"),
  );
  const today = todayInShanghai();
  request.startDate = today;
  trip.days.forEach((day: { date: string }, index: number) => {
    day.date = addDays(today, index);
  });
  const record = {
    id: "mine",
    createdAt: new Date().toISOString(),
    request,
    trip,
    liveDays: [],
    livePlaces: [],
    trace: [],
    run: "idle",
    error: null,
    versions: [],
  };
  await page.goto("/trips");
  await page.evaluate(
    (value) => localStorage.setItem("xingjian-trips", value),
    JSON.stringify({ state: { order: ["mine"], records: { mine: record } }, version: 5 }),
  );
  await page.goto("/plan/mine");
  await expect(page.locator("#overview")).toBeVisible();
  return page.url();
}
