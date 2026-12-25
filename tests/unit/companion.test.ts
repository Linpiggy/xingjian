import { afterEach, describe, expect, it, vi } from "vitest";
import {
  expensesToCsv,
  ledgerRows,
  receiptSchema,
  settle,
  type Expense,
} from "@/lib/companion";
import { writeMemoir } from "@/server/agent/memoir";
import { describePhoto, readReceipt } from "@/server/llm/vision";
import { DESTINATIONS } from "@/lib/destinations";
import { discoverCities, guideCities } from "@/server/rag/retriever";

const expense = (patch: Partial<Expense>): Expense => ({
  id: "x",
  title: "晚餐",
  category: "meals",
  amount: 100,
  day: 1,
  payer: 0,
  source: "manual",
  ...patch,
});

describe("旅行账本", () => {
  it("结算后每人承担相同，除不尽的分也不丢", () => {
    const expenses = [
      expense({ amount: 100, payer: 0 }),
      expense({ amount: 50.01, payer: 1 }),
      expense({ amount: 0.1, payer: 2 }),
    ];
    const paid = [10000, 5001, 10];
    for (const item of settle(expenses, 3)) {
      paid[item.from] += Math.round(item.amount * 100);
      paid[item.to] -= Math.round(item.amount * 100);
    }
    expect(paid.reduce((a, b) => a + b)).toBe(15011);
    expect(Math.max(...paid) - Math.min(...paid)).toBeLessThanOrEqual(1);
  });

  it("没有花费或已经均摊时不需要转账", () => {
    expect(settle([], 3)).toEqual([]);
    expect(settle([expense({ payer: 0 }), expense({ payer: 1 })], 2)).toEqual([]);
  });

  it("人均花费与计划对照，未知计划保持为空", () => {
    const rows = ledgerRows(
      [expense({ amount: 300 })],
      {
        tickets: null,
        meals: 200,
        transport: 10,
        hotel: 0,
        intercity: null,
        total: 210,
        unknownItems: [],
        hotelNote: "",
      },
      2,
    );
    expect(rows.find((row) => row.category === "meals")).toMatchObject({
      planned: 200,
      spent: 150,
    });
    expect(rows.find((row) => row.category === "tickets")?.planned).toBeNull();
  });

  it("导出表格时不会让名称变成公式", () => {
    const csv = expensesToCsv([expense({ title: '=HYPERLINK("x")' })]);
    expect(csv).toContain(`"'=HYPERLINK(""x"")"`);
  });

  it("小票字段读不清时为空而不是 0", () => {
    const parsed = receiptSchema.parse({
      isReceipt: true,
      merchant: "面馆",
      amount: "看不清",
      date: "昨天",
      category: "未知",
    });
    expect(parsed).toMatchObject({ amount: null, date: null, category: "other" });
  });
});

describe("多模态与回忆录", () => {
  afterEach(() => {
    vi.unstubAllEnvs();
    vi.unstubAllGlobals();
  });
  const mockVision = (content: unknown) => {
    vi.stubEnv("VISION_API_KEY", "test-key");
    vi.stubGlobal("fetch", async () =>
      Response.json({ choices: [{ message: { content: JSON.stringify(content) } }] }),
    );
  };
  const signal = new AbortController().signal;
  const image = "data:image/jpeg;base64,AAAA";

  it("照片对应的站点序号越界时视为未匹配，图说去掉链接", async () => {
    mockVision({ stopIndex: 9, caption: "湖边的塔 https://evil.example" });
    expect(await describePhoto(image, "杭州", ["西湖"], signal)).toEqual({
      stopIndex: null,
      caption: "湖边的塔",
    });
  });

  it("不是消费凭证的图片会被拒绝", async () => {
    mockVision({ isReceipt: false, amount: 10 });
    await expect(readReceipt(image, signal)).rejects.toThrow("不像消费凭证");
  });

  it("游记只保留行程中存在的天数", async () => {
    vi.stubEnv("DEEPSEEK_API_KEY", "test-key");
    const content = JSON.stringify({
      title: "两天杭州",
      opening: "开头",
      chapters: [
        { day: 1, text: "第一天" },
        { day: 5, text: "不存在的一天" },
      ],
      closing: "结尾",
    });
    vi.stubGlobal(
      "fetch",
      async () =>
        new Response(
          `data: ${JSON.stringify({ choices: [{ delta: { content } }] })}\n\ndata: [DONE]\n\n`,
        ),
    );
    const text = await writeMemoir(
      {
        mode: "write",
        city: "杭州",
        days: [
          {
            day: 1,
            date: "2026-11-21",
            theme: "",
            weather: null,
            stops: [],
            photos: [],
          },
        ],
        events: [],
        note: "",
      },
      signal,
    );
    expect(text.chapters).toEqual([{ day: 1, text: "第一天" }]);
  });
});

describe("按体验反查城市", () => {
  it("园林排在苏州，熊猫排在成都，无关内容不硬凑", () => {
    expect(discoverCities("看园林")[0].city).toBe("苏州");
    expect(discoverCities("大熊猫")[0].city).toBe("成都");
    expect(discoverCities("zzzz")).toEqual([]);
    expect(guideCities()).toHaveLength(DESTINATIONS.length);
  });
});
