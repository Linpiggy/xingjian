import type { Expense } from "@/lib/companion";

/** 演示行程：由 Agent 实际生成后保存下来的两份数据 */
export const DEMOS = [
  {
    key: "hangzhou",
    city: "杭州",
    title: "两天，灵隐听钟，西湖望塔",
    meta: "2 天，情侣，上海出发，含往返高铁",
  },
  {
    key: "chengdu",
    city: "成都",
    title: "三天，熊猫、三国与变脸",
    meta: "3 天，亲子，孩子不吃辣，轻松节奏",
  },
] as const;
export type DemoKey = (typeof DEMOS)[number]["key"];

export const demoFor = (key: string) => DEMOS.find((item) => item.key === key);

const spend = (
  id: string,
  title: string,
  category: Expense["category"],
  amount: number,
  day: number | null,
  payer: number,
): Expense => ({
  id: `demo-${id}`,
  title,
  category,
  amount,
  day,
  payer,
  source: "manual",
});

/** 预置几笔花费，打开账本就能看到对照与结算的样子 */
export const DEMO_EXPENSES: Record<DemoKey, Expense[]> = {
  hangzhou: [
    spend("1", "往返高铁", "intercity", 328, null, 0),
    spend("2", "祺悦宋胤酒店一晚", "hotel", 480, 1, 0),
    spend("3", "飞来峰与灵隐寺门票", "tickets", 150, 1, 0),
    spend("4", "茶人村晚餐", "meals", 262, 1, 1),
    spend("5", "雷峰塔门票", "tickets", 80, 2, 1),
    spend("6", "印湖饭店午餐", "meals", 146, 2, 1),
  ],
  chengdu: [
    spend("1", "恒峰酒店两晚", "hotel", 1520, 1, 0),
    spend("2", "蓉城小馆午餐", "meals", 142, 1, 1),
    spend("3", "熊猫基地门票", "tickets", 165, 2, 0),
    spend("4", "武侯祠门票", "tickets", 150, 2, 1),
    spend("5", "川剧变脸三张票", "tickets", 303, 3, 1),
    spend("6", "地铁与打车", "transport", 96, null, 0),
  ],
};
